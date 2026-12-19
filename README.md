# RelayFlow

Self-hostable, modular-monolith workflow automation platform built from scratch with **FastAPI**, **SQLAlchemy 2.0**, **PostgreSQL 16**, **Redis 7**, **Dramatiq**, **React**, **TypeScript**, and **React Flow (`@xyflow/react`)**.

## Capabilities (Milestones 1–5 Complete)

- **Auth, Workspaces & RBAC:** JWT access/refresh auth, multi-workspace isolation, `owner / admin / editor / viewer` permissions, structured audit logging.
- **Visual Workflow Editor:** Dotted RelayFlow canvas, drag-and-drop searchable Node Library, multi-handle branching (`IF`, `Switch`, `Loop`), undo/redo, copy/paste, debounced auto-save, immutable version history/restore, JSON import/export, live `Test Workflow` execution overlay, and `Parameters | Output | Settings | JSON` Inspector drawer.
- **Execution Engine Core:** Extensible `BaseNode` SDK + dynamic registry (17 core nodes), DAG topological builder with cycle detection, safe AST expression evaluator (`{{ $json.* }}`, `{{ $node["Name"].json.* }}`, `{{ $vars.* }}`, `{{ $execution.* }}`), SSRF-protected `HTTP Request`, fixed/exponential retries, and `onError` (`stop | continue | branch`).
- **Triggers, Workers & Live Monitor:** Public webhook ingress (`/hooks/{path}` for `GET/POST/PUT/PATCH/DELETE` with bearer/header auth), schedule/cron CRUD, Dramatiq + Redis worker service, WebSocket live updates, cancel & retry API, and the master-detail Live Execution Monitor UI.
- **Encrypted Credentials Vault & Variables:** Fernet-encrypted credentials at rest (never exposed in API responses or stored in workflow JSON), rotation support, secret masking in logs/outputs, workspace variables injected directly into `{{ $vars.* }}`.

## Quick Start (Local Dev)

**Terminal 1 — Backend API (`http://localhost:8000`)**
```bash
cd backend && .venv/bin/uvicorn app.main:app --reload --port 8000
```

**Terminal 2 — Frontend UI (`http://localhost:5173`)**
```bash
cd frontend && npm run dev
```

## Quick Start (Docker Compose — Self-Hosted)

```bash
docker compose up --build
```
Services started: `postgres`, `redis`, `api` (runs Alembic migrations automatically), `worker` (Dramatiq), and `frontend` (Nginx).

## Running Tests

```bash
backend/.venv/bin/pytest backend/tests -v
npm --prefix frontend run build
```
