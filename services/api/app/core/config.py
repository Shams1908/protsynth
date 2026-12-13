"""Application configuration loaded strictly from environment variables."""

from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Environment-driven application settings."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "ProtSynth API"
    app_version: str = "0.1.0"
    protsynth_env: str = Field(default="development", alias="PROTSYNTH_ENV")
    log_level: str = Field(default="INFO", alias="LOG_LEVEL")

    # Database: PostgreSQL in production/Docker; SQLite supported for lightweight local tests
    database_url: str = Field(
        default="sqlite:///./protsynth_local.db",
        alias="DATABASE_URL",
    )

    # CORS
    cors_origins: str = Field(default="http://localhost:3000", alias="CORS_ORIGINS")

    # AI Provider (Agnes 3.0 Flash)
    ai_provider: str = Field(default="mock", alias="AI_PROVIDER")
    agnes_model: str = Field(default="agnes-3.0-flash", alias="AGNES_MODEL")
    agnes_api_base_url: str = Field(default="", alias="AGNES_API_BASE_URL")
    agnes_api_key: str = Field(default="", alias="AGNES_API_KEY")
    agnes_timeout_seconds: float = Field(default=30.0, alias="AGNES_TIMEOUT_SECONDS")

    # External scientific data integrations
    http_timeout_seconds: float = Field(default=15.0, alias="HTTP_TIMEOUT_SECONDS")
    fulltext_max_bytes: int = Field(default=15_728_640, alias="FULLTEXT_MAX_BYTES")
    ncbi_email: str = Field(default="", alias="NCBI_EMAIL")
    ncbi_api_key: str = Field(default="", alias="NCBI_API_KEY")

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
