from contextlib import asynccontextmanager
from collections.abc import AsyncIterator
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.agent_studio.agents import router as agents_router
from app.api.agent_studio.knowledge import router as knowledge_router
from app.api.agent_studio.multi_agent import router as multi_agent_router
from app.api.agent_studio.playground import router as playground_router
from app.api.agent_studio.publish import public_publish_router
from app.api.agent_studio.publish import router as publish_router
from app.api.auth import router as auth_router
from app.api.credentials import router as credentials_router
from app.api.executions import router as executions_router
from app.api.health import router as health_router
from app.api.nodes import router as nodes_router
from app.api.oauth import router as oauth_router
from app.api.triggers import public_hooks_router
from app.api.triggers import router as triggers_router
from app.api.workflows import router as workflows_router
from app.api.workspaces import router as workspaces_router
from app.api.ws import router as ws_router
from app.config import get_settings
from app.core.logging import configure_logging
from app.db.base import Base
from app.db.session import get_engine
import app.models  # noqa: F401  Ensure ORM models are registered on Base.metadata


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    configure_logging("DEBUG" if settings.debug else "INFO")
    if settings.database_url.startswith("sqlite"):
        async with get_engine().begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=f"{settings.app_name} API",
        version="0.1.0",
        description="Self-hostable workflow automation platform API",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    api_prefix = "/api/v1"
    app.include_router(health_router, prefix=api_prefix)
    app.include_router(auth_router, prefix=api_prefix)
    app.include_router(workspaces_router, prefix=api_prefix)
    app.include_router(nodes_router, prefix=api_prefix)
    app.include_router(workflows_router, prefix=api_prefix)
    app.include_router(executions_router, prefix=api_prefix)
    app.include_router(credentials_router, prefix=api_prefix)
    app.include_router(oauth_router, prefix=api_prefix)
    app.include_router(triggers_router, prefix=api_prefix)
    app.include_router(ws_router, prefix=api_prefix)
    app.include_router(agents_router, prefix=api_prefix)
    app.include_router(knowledge_router, prefix=api_prefix)
    app.include_router(playground_router, prefix=api_prefix)
    app.include_router(multi_agent_router, prefix=api_prefix)
    app.include_router(publish_router, prefix=api_prefix)
    app.include_router(public_publish_router)
    app.include_router(public_hooks_router)

    return app


app = create_app()
