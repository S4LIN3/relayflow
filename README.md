# RelayFlow

Self-hostable visual workflow automation platform and AI Agent Studio built as a modular monolith with FastAPI, React, and PostgreSQL.

[![CI](https://github.com/S4LIN3/relayflow/actions/workflows/ci.yml/badge.svg)](https://github.com/S4LIN3/relayflow/actions/workflows/ci.yml)
![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Python](https://img.shields.io/badge/python-3.11%2B-3776AB.svg)
![React](https://img.shields.io/badge/react-18.3-61DAFB.svg)
![TypeScript](https://img.shields.io/badge/typescript-5.6-3178C6.svg)

---

## Demo

<video src="assets/demo.mp4" controls width="100%" muted playsinline></video>

*[Watch or download the demo video (`assets/demo.mp4`)](assets/demo.mp4)*

| Dashboard | Workflow Canvas |
|---|---|
| ![Dashboard](assets/screenshots/dashboard.png) | ![Workflow Canvas](assets/screenshots/canvas.png) |

| Execution Monitor | Agent Studio |
|---|---|
| ![Execution Monitor](assets/screenshots/executions.png) | ![Agent Studio](assets/screenshots/agent_studio.png) |

### Try It with Seeded Demo Data

Run the idempotent seed script after setup to populate a ready-to-explore workspace:

```bash
cd backend && .venv/bin/python -m app.seed
```

- **Demo login:** `demo@relayflow.app` / `demo1234`
- **Seeded workflows:**
  1. `Webhook → AI Summarize → Slack`
  2. `Cron → Fetch API → Filter → Save to DB`
  3. `RAG Agent Answer Pipeline` (answers from a seeded sample Product Guide)

---

## Overview

RelayFlow provides a visual, node-based environment for building, executing, and monitoring automated workflows alongside an integrated Agent Studio for AI agents, RAG knowledge bases, and multi-agent routing.

> **Architecture Deep Dive:** Read [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for:
> - Why modular monolith (not microservices)
> - DAG execution (Kahn's topological sort, branching, data passing, retries)
> - Safe AST expression evaluation (no `eval()` / `exec()`)
> - Async workers (`API → Redis → Dramatiq → WebSocket` updates)
> - Hybrid RAG pipeline (600/100 chunking, 128-dim `blake2b` embeddings, cosine + keyword ranking)
> - Security foundations & scaling trade-offs (`pgvector`, sandboxing, Redis Pub/Sub, rate limiting)

> **Learning Project:** RelayFlow is built primarily for learning and experimentation — exploring how workflow automation engines (such as n8n) and agentic studios are architected end-to-end. It has not been audited or hardened for production workloads.

## Key Features

- **Auth & Workspaces:** JWT authentication, multi-workspace isolation, role-based access control, and audit logs.
- **Visual Workflow Editor:** Interactive React Flow canvas with branching logic, undo/redo, auto-save, version history, and JSON import/export.
- **Execution Engine:** DAG-based workflow runner with 33 built-in nodes (core, integrations, AI, and agent nodes), safe AST expressions, retries, and error handling.
- **Triggers & Background Workers:** Webhook endpoints, cron schedules, Dramatiq + Redis workers, and live WebSocket execution updates.
- **Credentials & Variables:** Fernet-encrypted credentials storage and workspace-scoped variables.
- **Agent Studio:** AI agent configuration, RAG document search (`PDF`, `DOCX`, text), multi-agent routing, interactive playground, and publishable chat endpoints.

## Technology Stack

| Category | Technologies |
|---|---|
| **Frontend** | React 18, TypeScript 5.6, Vite 5, Tailwind CSS 3, React Flow (`@xyflow/react`), Zustand 5, TanStack Query 5, React Router 6, Lucide React |
| **Backend** | Python 3.11+, FastAPI, Uvicorn, Pydantic v2, pydantic-settings, SQLAlchemy 2.0 (async), Alembic, Dramatiq, `httpx`, `pyjwt`, `bcrypt`, `cryptography` (Fernet) |
| **Database & Queue** | PostgreSQL 16 (`asyncpg`, `psycopg2-binary`), SQLite (`aiosqlite` for local dev), Redis 7 |
| **AI & Document Processing** | Ollama (optional local LLM endpoint), `numpy`, `pypdf`, `python-docx` |
| **Infrastructure & CI** | Docker, Docker Compose, Nginx 1.27, GitHub Actions |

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

Update `.env` with your local values (refer to [`.env.example`](.env.example)).

### 3. Option A — Docker Compose (Recommended)

```bash
docker compose up --build
```

The `api` container runs `alembic upgrade head` automatically before starting Uvicorn.

To seed the demo account inside Docker:

```bash
docker compose exec api python -m app.seed
```

### 4. Option B — Local Development Setup

**Backend:**

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -e ".[dev]"
.venv/bin/alembic upgrade head
.venv/bin/python -m app.seed   # optional demo data
```

**Frontend:**

```bash
cd frontend
npm install
```

## Running the Application

### Docker Compose

- **Frontend (Nginx):** `http://localhost:5173`
- **Backend API:** `http://localhost:8000` (OpenAPI docs at `http://localhost:8000/docs`)
- **PostgreSQL:** `localhost:5432`
- **Redis:** `localhost:6379`

### Local Development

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

## Testing & CI

Tests live in `backend/tests/` and cover DAG execution order, branching, retries, safe AST expression evaluation, auth/workspace isolation, credential encryption, triggers, workflows, integrations, AI nodes, and Agent Studio.

GitHub Actions (`.github/workflows/ci.yml`) runs linting, tests, typecheck, and the frontend build on every push and pull request to `main`.

```bash
# Backend tests
cd backend && .venv/bin/python -m pytest -q

# Backend linting
cd backend && .venv/bin/ruff check app

# Frontend typecheck and production build
cd frontend && npm run typecheck && npm run build
```

## License

This project is licensed under the **MIT License** — see [`LICENSE`](LICENSE) for details.
