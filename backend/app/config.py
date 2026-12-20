from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "RelayFlow"
    app_env: str = "development"
    debug: bool = True
    secret_key: str = "dev-insecure-change-me-in-production-min-32-chars"
    credential_encryption_key: str = ""

    database_url: str = "sqlite+aiosqlite:///./relayflow_dev.db"
    sync_database_url: str = "sqlite:///./relayflow_dev.db"
    redis_url: str = "redis://localhost:6379/0"

    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60
    refresh_token_expire_days: int = 7

    cors_origins: str = "http://localhost:5173,http://localhost:3000"

    # Agent Studio
    knowledge_upload_dir: str = "./data/knowledge_uploads"
    ollama_base_url: str = "http://localhost:11434"
    embedding_dim: int = 128

    @field_validator("secret_key")
    @classmethod
    def warn_short_secret(cls, v: str) -> str:
        if len(v) < 16:
            raise ValueError("SECRET_KEY must be at least 16 characters")
        return v

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
