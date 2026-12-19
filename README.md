# RelayFlow

> **Note:** This project is built **for learning and experimentation purposes** — exploring how visual workflow automation engines (like n8n) and AI agent studios are architected end-to-end as a clean modular monolith.

**RelayFlow** is a self-hostable visual workflow automation platform and Agentic Workflow Studio built from scratch. It lets you design node-based workflows on an interactive canvas, execute them via a DAG engine with triggers and background workers, securely store credentials, and build/test AI agents with RAG knowledge bases.

## Key Capabilities

- **Auth, Workspaces & RBAC:** JWT access/refresh authentication, multi-workspace isolation, `owner / admin / editor / viewer` roles, and structured audit logs.
- **Visual Workflow Editor:** Interactive React Flow canvas with searchable node library, multi-handle branching (`IF`, `Switch`, `Loop`), undo/redo, auto-save, version history/restore, JSON import/export, live test overlay, and an inspector drawer.
- **Execution Engine Core:** Extensible `BaseNode` SDK with dynamic registry, DAG topological executor with cycle detection, safe AST expression evaluator (`{{ $json.* }}`, `{{ $node["Name"].json.* }}`, `{{ $vars.* }}`, `{{ $execution.* }}`), SSRF-protected HTTP requests, retries, and `onError` handling.
- **Triggers, Workers & Live Monitor:** Webhook ingress (`/hooks/{path}`), cron schedules, Dramatiq + Redis background workers, WebSocket live execution updates, cancel/retry controls, and execution logs UI.
- **Encrypted Credentials & Variables:** Fernet-encrypted credentials at rest with secret masking and rotation support, plus workspace variables.
- **Agent Studio (RAG & Multi-Agent):** Create and configure AI agents, upload/index documents (`PDF`, `DOCX`, text) into knowledge bases for semantic search, orchestrate multi-agent routing, test in the Playground, and publish endpoints.

## Tech Stack

| Layer | Technologies |
|---|---|
| **Backend** | Python 3.11+, FastAPI, Uvicorn, Pydantic v2, SQLAlchemy 2.0 (async), Alembic |
| **Queue & Real-Time** | Dramatiq, Redis 7, WebSockets |
| **Database** | PostgreSQL 16 (production/Docker), SQLite + `aiosqlite` (local dev/tests) |
| **Security & Auth** | PyJWT, bcrypt, Cryptography (Fernet), SSRF protection |
| **AI / RAG** | Ollama (optional local LLM), `httpx`, `numpy`, `pypdf`, `python-docx` |
| **Frontend** | React 18, TypeScript, Vite, Tailwind CSS, React Flow (`@xyflow/react`), Zustand, TanStack Query, React Router, Lucide Icons |
| **Infra & Containers** | Docker, Docker Compose, Nginx |

## Quick Start

### 1. Environment Setup

Copy the example environment file and fill in your values:

```bash
cp .env.example .env
```

### 2. Run with Docker Compose

```bash
docker compose up --build
```

Services started: `postgres`, `redis`, `api` (runs `alembic upgrade head` automatically on startup), `worker` (Dramatiq), and `frontend` (Nginx).

- **Frontend:** `http://localhost:5173`
- **API:** `http://localhost:8000` (docs at `http://localhost:8000/docs`)

### 3. Run Locally (Development)

**Terminal 1 — Backend API**
```bash
cd backend
python -m venv .venv && .venv/bin/pip install -e ".[dev]"
.venv/bin/uvicorn app.main:app --reload --port 8000
```

**Terminal 2 — Frontend UI**
```bash
cd frontend
npm install
npm run dev
```

## Project Structure

```text
relayflow/
├── backend/
│   ├── alembic/             # Database schema migrations
│   └── app/
│       ├── api/             # FastAPI routers (auth, workflows, executions, nodes, agent_studio/)
│       ├── core/            # Security, encryption, RBAC, logging, SSRF guard
│       ├── db/              # Async SQLAlchemy engine & base models
│       ├── engine/          # DAG graph builder, executor, expression evaluator
│       ├── models/          # SQLAlchemy ORM models
│       ├── nodes/           # Node SDK, registry, core/AI/agent/integration nodes
│       ├── schemas/         # Pydantic request/response schemas
│       ├── services/        # Audit service & Agent Studio (llm_client, embeddings, orchestration)
│       └── worker/          # Dramatiq background tasks
├── frontend/
│   └── src/
│       ├── api/             # Typed API client
│       ├── components/      # Canvas editor, layout shell, agent modals
│       ├── pages/           # App pages (Workflows, Editor, Executions, Agents, Knowledge, etc.)
│       └── store/           # Zustand stores (auth, editor)
├── docker-compose.yml
└── .env.example
```

## License

MIT — see [LICENSE](LICENSE). Built strictly for educational and learning purposes; not audited or hardened for production workloads.
