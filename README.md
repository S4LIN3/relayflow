# RelayFlow

Self-hostable visual workflow automation platform and AI Agent Studio built as a modular monolith with FastAPI, React, and PostgreSQL.

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Python](https://img.shields.io/badge/python-3.11%2B-3776AB.svg)
![React](https://img.shields.io/badge/react-18.3-61DAFB.svg)
![TypeScript](https://img.shields.io/badge/typescript-5.6-3178C6.svg)

---

## Overview

RelayFlow provides a visual, node-based environment for designing, executing, and monitoring automated workflows alongside an integrated Agent Studio for configuring AI agents, RAG knowledge bases, and multi-agent routing.

It addresses the common fragmentation between automation pipelines, encrypted credential management, background execution monitoring, and AI agent orchestration by consolidating them into a single self-hostable backend and React frontend.

> **Learning Project:** RelayFlow is built primarily for learning and experimentation — exploring how workflow automation engines (such as n8n) and agentic studios are architected end-to-end. It has not been audited or hardened for production workloads.

## Key Features

- **Authentication, Workspaces & RBAC:** JWT access/refresh authentication (`bcrypt` password hashing), multi-workspace isolation, role-based access control (`owner`, `admin`, `editor`, `viewer`), member management, and structured audit logging.
- **Visual Workflow Editor:** Interactive React Flow canvas with a searchable node library, multi-handle branching (`IF`, `Switch`, `Loop`), undo/redo, debounced auto-save, workflow folders, immutable version history with restore, JSON import/export, live test execution overlay, and a `Parameters | Output | Settings | JSON` inspector drawer.
- **DAG Execution Engine:** Extensible `BaseNode` SDK with a dynamic registry of **33 nodes**, topological DAG execution with cycle detection, AST-based expression evaluation (`{{ $json.* }}`, `{{ $node["Name"].json.* }}`, `{{ $vars.* }}`, `{{ $execution.* }}`), SSRF-protected HTTP requests, retry handling, and `onError` policies.
- **Registered Node Categories:**
  - *Core (17):* Manual/Webhook/Schedule triggers, HTTP Request, Set Fields, Filter, Sort, Merge, Split Out, IF, Switch, Loop, Wait/Delay, Stop & Error, No Operation, Expression, PostgreSQL.
  - *Integrations (7):* Slack, Discord, Telegram, GitHub, Notion, Google Sheets, Gmail.
  - *AI (6):* Prompt Template, OpenAI Chat, Google Gemini, Anthropic Claude, Structured Output Parser, Text Classifier.
  - *Agent Studio (3):* Knowledge Search (RAG), Run AI Agent, Multi-Agent Delegate.
- **Triggers, Workers & Real-Time Monitoring:** Public webhook ingress, cron schedule management, Dramatiq + Redis background workers, WebSocket execution streaming, cancel/retry endpoints, and an execution monitor UI.
- **Encrypted Credentials Vault & Variables:** Fernet-encrypted credentials at rest with API redaction and rotation support, OAuth provider authorization flow, and workspace-scoped variables.
- **Agent Studio (RAG & Multi-Agent):** Agent CRUD with versioning, instruction history, and topics; document upload and chunking (`pypdf`, `python-docx`, plain text) with vector similarity search; multi-agent routing; an interactive Playground with conversation history; and publishable chat endpoints.

### Architecture

```mermaid
flowchart LR
    UI["React Frontend (Vite / Nginx)"] -->|REST /api/v1 & WebSocket| API["FastAPI API"]
    EXT["External Callers"] -->|POST /hooks/* & /publish/chat/*| API
    API -->|SQLAlchemy Async| DB[("PostgreSQL 16 / SQLite")]
    API -->|Enqueue Tasks| REDIS[("Redis 7")]
    WORKER["Dramatiq Worker"] -->|Consume Jobs| REDIS
    WORKER -->|Read/Write State| DB
    API -.->|Optional Local LLM| OLLAMA["Ollama"]
```

## Technology Stack

| Category | Technologies |
|---|---|
| **Frontend** | React 18, TypeScript 5.6, Vite 5, Tailwind CSS 3, React Flow (`@xyflow/react`), Zustand 5, TanStack Query 5, React Router 6, Lucide React |
| **Backend** | Python 3.11+, FastAPI, Uvicorn, Pydantic v2, pydantic-settings, SQLAlchemy 2.0 (async), Alembic, Dramatiq, `httpx`, `pyjwt`, `bcrypt`, `cryptography` (Fernet) |
| **Database & Queue** | PostgreSQL 16 (`asyncpg`, `psycopg2-binary`), SQLite (`aiosqlite` for local dev), Redis 7 |
| **AI & Document Processing** | Ollama (optional local LLM endpoint), `numpy`, `pypdf`, `python-docx` |
| **Infrastructure** | Docker, Docker Compose, Nginx 1.27 |

## Project Structure

```text
relayflow/
├── backend/
│   ├── alembic/                    # Alembic migration environment and versions (0001–0006)
│   ├── app/
│   │   ├── api/                    # FastAPI routers (auth, workspaces, workflows, executions, nodes, triggers, credentials, oauth, ws, health)
│   │   │   └── agent_studio/       # Agent Studio routers (agents, knowledge, multi_agent, playground, publish)
│   │   ├── core/                   # Security, Fernet encryption, RBAC, logging, SSRF protection
│   │   ├── db/                     # Async SQLAlchemy engine, session factory, and declarative base
│   │   ├── engine/                 # DAG graph builder, executor, expression evaluator, events, errors
│   │   ├── models/                 # SQLAlchemy ORM models
│   │   ├── nodes/                  # BaseNode SDK, NodeRegistry, core/integration/AI/agent nodes
│   │   ├── schemas/                # Pydantic request/response schemas
│   │   ├── services/               # Audit logging and Agent Studio services (llm_client, embeddings, orchestration_engine, multi_agent_router, tool_executor)
│   │   ├── worker/                 # Dramatiq background task definitions
│   │   ├── config.py               # Environment-backed application settings
│   │   └── main.py                 # FastAPI app factory and router registration
│   ├── alembic.ini
│   ├── Dockerfile
│   └── pyproject.toml
├── frontend/
│   ├── src/
│   │   ├── api/                    # Typed REST API client
│   │   ├── components/
│   │   │   ├── agents/             # NewAgentModal
│   │   │   ├── editor/             # InspectorDrawer, NodeLibraryPanel, RelayNodeCard, nodeIcons
│   │   │   └── layout/             # AppShell navigation layout
│   │   ├── pages/                  # Overview, Workflows, Editor, Executions, Credentials, NodesCatalog, Agents, AgentWorkspace, Knowledge, MultiAgent, Playground, Publish, Settings, Auth
│   │   ├── store/                  # Zustand stores (authStore, editorStore)
│   │   ├── types/                  # Shared TypeScript interfaces
│   │   ├── App.tsx                 # Route definitions and auth gating
│   │   └── main.tsx                # Application entry point
│   ├── Dockerfile
│   ├── nginx.conf
│   ├── package.json
│   └── vite.config.ts
├── docker-compose.yml
├── .env.example
└── LICENSE
```

## Prerequisites

For **Docker Compose** (recommended):
- Docker and Docker Compose

For **local development**:
- Python `>=3.11` (`3.12` used in Docker) with `pip` / `venv`
- Node.js `>=20` and `npm`
- PostgreSQL 16 (optional for local dev; SQLite is supported by default in `config.py`)
- Redis 7 (required for Dramatiq background workers)
- Ollama (optional, for local LLM completions in Agent Studio)

## Installation and Setup

### 1. Clone the repository

```bash
git clone https://github.com/S4LIN3/relayflow.git
cd relayflow
```

### 2. Configure environment variables

```bash
cp .env.example .env
```

Update `.env` with your local values (at minimum `SECRET_KEY`, database URLs, and `REDIS_URL`).

### 3. Option A — Docker Compose (Recommended)

No manual dependency installation or migration commands are required. The `api` container runs `alembic upgrade head` automatically before starting Uvicorn.

```bash
docker compose up --build
```

### 4. Option B — Local Development Setup

**Backend:**

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -e ".[dev]"
.venv/bin/alembic upgrade head
```

*(If `DATABASE_URL` uses SQLite, `app/main.py` also runs `Base.metadata.create_all` on startup.)*

**Frontend:**

```bash
cd frontend
npm install
```

## Environment Variables

Refer to [`.env.example`](.env.example) for the complete template. All backend variables are read by [`backend/app/config.py`](backend/app/config.py).

| Variable | Description | Required |
|---|---|---|
| `APP_NAME` | Display name for the FastAPI application (default: `RelayFlow`) | No |
| `APP_ENV` | Runtime environment label (e.g., `development`) | No |
| `DEBUG` | Enables debug logging when `true` (default: `true`) | No |
| `SECRET_KEY` | JWT signing secret (minimum 16 characters; use 32+ random characters) | Yes |
| `CREDENTIAL_ENCRYPTION_KEY` | Fernet key used to encrypt stored credentials at rest | Recommended |
| `DATABASE_URL` | Async SQLAlchemy connection URL (`postgresql+asyncpg://...` or `sqlite+aiosqlite://...`) | Yes (PostgreSQL) |
| `SYNC_DATABASE_URL` | Sync SQLAlchemy URL used by Alembic migrations | Yes (PostgreSQL) |
| `REDIS_URL` | Redis broker URL for Dramatiq background jobs | Yes (workers) |
| `JWT_ALGORITHM` | JWT signing algorithm (default: `HS256`) | No |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Access token lifetime in minutes (default: `60`) | No |
| `REFRESH_TOKEN_EXPIRE_DAYS` | Refresh token lifetime in days (default: `7`) | No |
| `CORS_ORIGINS` | Comma-separated list of allowed frontend origins | No |
| `KNOWLEDGE_UPLOAD_DIR` | Directory for uploaded RAG knowledge base documents | No |
| `OLLAMA_BASE_URL` | Base URL for an optional local Ollama instance | No |
| `EMBEDDING_DIM` | Vector dimension size for RAG embeddings (default: `128`) | No |
| `VITE_API_URL` | Frontend base URL pointing to the backend `/api/v1` prefix | Yes (frontend) |

## Running the Application

### Docker Compose

```bash
docker compose up --build
```

Services started:
- **Frontend (Nginx):** `http://localhost:5173`
- **Backend API:** `http://localhost:8000` (OpenAPI docs at `http://localhost:8000/docs`)
- **PostgreSQL:** `localhost:5432`
- **Redis:** `localhost:6379`

### Local Development

Run each service in a separate terminal:

**Terminal 1 — Backend API:**
```bash
cd backend
.venv/bin/uvicorn app.main:app --reload --port 8000
```

**Terminal 2 — Background Worker (requires Redis):**
```bash
cd backend
.venv/bin/dramatiq app.worker.tasks --processes 2 --threads 4
```

**Terminal 3 — Frontend Dev Server:**
```bash
cd frontend
npm run dev
```

### Frontend Production Build

```bash
cd frontend
npm run build
npm run preview
```

## Usage & API Overview

Interactive OpenAPI documentation is served automatically at `http://localhost:8000/docs` when the backend is running.

All authenticated endpoints are mounted under `/api/v1` and accept a `Bearer <access_token>` header obtained from `/api/v1/auth/register` or `/api/v1/auth/login`.

### Core Endpoints

| Area | Method & Path | Purpose |
|---|---|---|
| **Health** | `GET /api/v1/health` | Service health check |
| **Auth** | `POST /api/v1/auth/register` | Register a user and return a session token pair |
| **Auth** | `POST /api/v1/auth/login` | Authenticate and return access/refresh tokens |
| **Auth** | `POST /api/v1/auth/refresh` | Refresh an access token |
| **Auth** | `GET /api/v1/auth/me`, `PATCH /api/v1/auth/me` | Read or update current user profile |
| **Workspaces** | `GET/POST /api/v1/workspaces` | List or create workspaces |
| **Workspaces** | `GET/PATCH /api/v1/workspaces/{workspace_id}` | Read or update workspace settings |
| **Members & Audit** | `GET/POST /api/v1/workspaces/{workspace_id}/members`, `GET .../audit-logs` | Manage workspace members/roles and inspect audit logs |
| **Nodes** | `GET /api/v1/nodes/catalog` | List all registered workflow node definitions |
| **Workflows** | `GET/POST /api/v1/workspaces/{workspace_id}/workflows` | List or create workflows |
| **Workflows** | `GET/PATCH/DELETE /api/v1/workspaces/{workspace_id}/workflows/{workflow_id}` | Read, update, or delete a workflow |
| **Versions & I/O** | `GET .../versions`, `GET .../export` | Inspect workflow version history or export JSON |
| **Executions** | `GET/POST /api/v1/workspaces/{workspace_id}/executions` | List or trigger workflow executions |
| **Executions** | `GET .../executions/{execution_id}`, `POST .../cancel` | Inspect execution details or cancel a running execution |
| **WebSocket** | `WS /api/v1/ws/executions/{workspace_id}` | Stream live execution updates |
| **Triggers** | `GET/POST/DELETE .../webhooks`, `GET/POST/DELETE .../schedules` | Manage webhook endpoints and cron schedules |
| **Credentials & Vars** | `GET/POST/PATCH/DELETE .../credentials`, `GET/POST/DELETE .../variables` | Manage encrypted credentials and workspace variables |
| **OAuth** | `GET /api/v1/oauth/providers`, `POST .../oauth/authorize` | Discover OAuth providers and start authorization |
| **Agent Studio** | `GET/POST/PATCH/DELETE .../agents`, `.../topics`, `.../tools` | Manage AI agents, topics, versions, and tools |
| **Knowledge (RAG)** | `GET/POST/DELETE .../knowledge`, `POST .../{source_id}/documents`, `POST .../{source_id}/search` | Manage knowledge sources, ingest documents, and run vector search |
| **Multi-Agent** | `POST .../multi-agent/route` | Route requests across multiple agents |
| **Playground** | `POST .../playground/chat`, `GET/DELETE .../playground/conversations/{conversation_id}` | Test agents interactively with conversation history |
| **Publish** | `GET/POST/DELETE .../agents/{agent_id}/deployments`, `POST /publish/chat/{agent_id}` | Manage deployments and invoke published agent chat endpoints |

### Example: Register and Fetch the Node Catalog

```bash
curl -s http://localhost:8000/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"dev@example.com","password":"strong-password","full_name":"Dev User"}'

curl -s http://localhost:8000/api/v1/nodes/catalog \
  -H "Authorization: Bearer <access_token>"
```

## Testing & Verification

The backend is configured with `pytest`, `pytest-asyncio`, and `ruff` in [`backend/pyproject.toml`](backend/pyproject.toml). The test directory (`backend/tests/`) is excluded from version control via `.gitignore`.

```bash
# Backend tests (when local test files are present)
cd backend && .venv/bin/python -m pytest -q

# Backend linting
cd backend && .venv/bin/ruff check app

# Frontend typecheck and production build
cd frontend && npm run typecheck && npm run build
```

## License

This project is licensed under the **MIT License** — see [`LICENSE`](LICENSE) for details.
