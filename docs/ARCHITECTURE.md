# RelayFlow Architecture

A concise engineering overview of how RelayFlow works under the hood and the trade-offs behind its design.

## System Overview

```mermaid
flowchart LR
    UI["React SPA (Vite / Nginx)"] -->|REST /api/v1 & WebSocket| API["FastAPI Modular Monolith"]
    EXT["External Callers"] -->|POST /hooks/* & /publish/chat/*| API
    API -->|SQLAlchemy Async| DB[("PostgreSQL 16 / SQLite")]
    API -->|Enqueue Actor| REDIS[("Redis 7")]
    WORKER["Dramatiq Worker"] -->|Consume Workflows Queue| REDIS
    WORKER -->|Execute DAG & Persist Trace| DB
    API -->|Broadcast Run Events| UI
    API -.->|Optional Local LLM| OLLAMA["Ollama"]
```

---

## 1. Why a Modular Monolith (Not Microservices)

RelayFlow runs as a single FastAPI codebase organized into strict internal boundaries (`api/`, `core/`, `db/`, `engine/`, `models/`, `nodes/`, `schemas/`, `services/`, `worker/`), paired with a separate Dramatiq worker process built from the same image.

- **Single transaction boundary:** Creating an execution record, updating node results, decrypting credentials, and writing audit logs share one database session and schema without distributed sagas.
- **Fast local iteration:** One `docker compose up` (or SQLite + Uvicorn locally) runs the entire system with zero inter-service RPC overhead or schema drift.
- **Clear extraction seams:** Because the node SDK (`app/nodes/sdk.py`), DAG engine (`app/engine/`), and worker actor (`app/worker/tasks.py`) communicate via plain JSON dicts and database IDs, the worker pool or RAG pipeline can be split out later without rewriting core logic.

---

## 2. DAG Execution Engine

Implemented in [`backend/app/engine/graph.py`](../backend/app/engine/graph.py) and [`backend/app/engine/executor.py`](../backend/app/engine/executor.py).

- **Graph validation & topological sort:** `ExecutionGraph` validates unique node IDs and edge endpoints, then computes execution order with **Kahn's algorithm** (`in_degree` map + `collections.deque`). If `len(order) != len(nodes)`, it rejects the workflow with `GraphValidationError("Workflow graph contains a cycle.")`.
- **Entry points & branching:** `find_triggers()` locates `trigger.*` nodes (falling back to zero-indegree roots). Only nodes in the `activated` set execute. Conditional nodes (`IF`, `Switch`) emit outputs keyed by source handle so only matching downstream edges activate their target nodes.
- **Data passing:** Each node receives `incoming_items: list[dict[str, Any]]` from `pending_inputs[node_id]`. After execution, outputs are routed along outgoing edges and recorded in `ExecutionNodeResult` (`input_data`, `output_data`, `duration_ms`, `attempt`, `status`). Secrets are masked with `mask_secrets()` before persistence.
- **Retries & error handling:** Per-node `retry` config supports `maxAttempts` (capped at `10`), `backoffMs` (capped at `10_000 ms`), and `strategy` (`fixed` or `exponential`, sleep capped at `5.0 s`). Nodes honor `onError` (`stop` fails the run and halts downstream execution).
- **Credentials in-memory only:** If a node sets `credentialRef`, `executor.py` fetches the row scoped by `workspace_id`, decrypts it via Fernet (`decrypt_payload()`), passes it on `ctx.credential` for the duration of that node call, and clears it before moving to the next node.

---

## 3. Safe Expression Evaluation

Implemented in [`backend/app/engine/expressions.py`](../backend/app/engine/expressions.py).

Workflows support Jinja-like templates such as `{{ $json.customer.email }}`, `{{ $node["Webhook Trigger"].json.email }}`, `{{ $vars.API_BASE }}`, and `{{ $execution.id }}`.

- **No `eval()` or `exec()`:** Templates are extracted with regex, `$ident` tokens are rewritten to `__rf_ident`, parsed with Python's `ast.parse(..., mode="eval")`, and evaluated by an explicit recursive AST walker (`_eval_node`).
- **Allow-list only:** Only constants, dict/list/tuple literals, safe binary/unary/boolean/comparison operators, ternary expressions, subscripting on `(dict, list, tuple, str)`, and an explicit `_SAFE_FUNCS` map (`len`, `str`, `int`, `float`, `bool`, `abs`, `min`, `max`, `sum`, `round`, `upper`, `lower`, `strip`, `now`) are permitted.
- **Blocked attacks:**
  - Private/dunder attribute access (`attr.startswith("_")`) raises `ExpressionError`.
  - Attribute access is restricted to `dict` / internal `_AttrDict` wrappers (no arbitrary object introspection).
  - Arbitrary method calls, lambdas, imports, and comprehensions are rejected.

---

## 4. Async Workers & Real-Time Updates

Implemented in [`backend/app/worker/tasks.py`](../backend/app/worker/tasks.py) and [`backend/app/api/ws.py`](../backend/app/api/ws.py).

1. **API ingress:** A webhook (`POST /hooks/{path}`), schedule, or manual run receives a request and validates workspace ownership/auth.
2. **Queueing:** Background jobs are enqueued via the Dramatiq `RedisBroker` (`execute_workflow_task` on queue `workflows`, configured with `max_retries=3`, `min_backoff=1000 ms`, `max_backoff=30_000 ms`).
3. **Worker execution:** Dramatiq workers (`dramatiq app.worker.tasks --processes 2 --threads 4` in Docker Compose) pull the job from Redis, open an async SQLAlchemy session, load the workflow, and call `execute_workflow()`.
4. **Live updates:** `event_bus` emits execution events to connected WebSocket clients at `/api/v1/ws/executions/{workspace_id}`. The frontend Execution Monitor streams live when connected and automatically falls back to **5-second polling** if the WebSocket disconnects.

---

## 5. RAG (Retrieval-Augmented Generation) Pipeline

Implemented in [`backend/app/services/agent_studio/embeddings.py`](../backend/app/services/agent_studio/embeddings.py).

- **Document extraction:** Supports `.pdf` (`pypdf`), `.docx` (`python-docx`), and UTF-8 text files (`.txt`, `.md`, `.csv`, `.json`).
- **Chunking:** Recursive boundary-aware splitter with defaults `chunk_size = 600` characters and `overlap = 100` characters. It prefers splitting on `\n\n`, `\n`, `. `, then whitespace in the second half of the window so chunks avoid breaking mid-sentence.
- **Embeddings:** Deterministic **128-dimensional** (`EMBEDDING_DIM=128`) normalized hashing vectors built with `blake2b` over lowercase alphanumeric tokens plus weighted character 3-grams (`+0.25`). This gives offline, reproducible semantic/lexical matching with zero external API keys required.
- **Storage:** Chunks and their float vectors are stored as JSON columns on `document_chunks` in PostgreSQL/SQLite.
- **Hybrid retrieval ranking:** Queries are scored across selected `source_id`s using a weighted hybrid score:
  ```text
  score = 0.65 * cosine_similarity(query_vec, chunk_vec)
        + 0.35 * keyword_overlap(query_tokens, chunk_tokens)
  ```
  Results are sorted descending and truncated to `top_k` (default `4`, clamped to `1..20`).

---

## 6. Security Foundations

- **Auth & RBAC:** `bcrypt` password hashing, short-lived JWT access tokens + refresh tokens, strict `workspace_id` scoping on every query, and role checks (`owner`, `admin`, `editor`, `viewer`).
- **Credentials vault:** Secrets are encrypted at rest with Fernet (`cryptography`), never echoed back in API responses, and masked in execution logs.
- **SSRF protection:** Outbound HTTP requests pass through `app/core/ssrf.py` to block loopback and private IP ranges (overridable only in tests via `allow_private_urls=True`).

---

## 7. Trade-offs & What Would Change at Scale

| Current Choice | Why It Works Today | What to Change at Scale |
|---|---|---|
| JSON vector column + in-Python cosine similarity | Zero extra DB extensions; works identically on SQLite and Postgres | Move embeddings to **`pgvector`** (HNSW index) or a dedicated vector store, and swap `blake2b` hashing for a neural embedding model (e.g., `text-embedding-3-small` or local `nomic-embed-text`). |
| Sequential topological loop inside one async task | Simple, deterministic traces and easy debugging | Execute independent topological levels concurrently with `asyncio.gather()` or distribute per-node tasks across workers. |
| In-process WebSocket `event_bus` | Zero extra infrastructure in a single API instance | Back the event bus with **Redis Pub/Sub** so multiple API replicas can broadcast worker events to any connected browser. |
| AST expression evaluator (no arbitrary code node) | Strong default security with zero container overhead | Add an isolated sandbox (e.g., **Firecracker microVM / gVisor / WASM**) before supporting user-written Python/JS code nodes. |
| No distributed rate limiting or execution quotas | Keeps setup lightweight for local/self-hosted learning | Add Redis-backed per-workspace rate limiting, concurrency caps, and per-node execution timeouts. |
