from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

# Load local .env if present (never overrides existing environment variables).
# Must run before database.py / cache.py are imported because database.py reads
# os.environ["DATABASE_URL"] at import time.
_REPO_ROOT = Path(__file__).resolve().parents[3]
_BACKEND_ROOT = Path(__file__).resolve().parents[2]
for _env_path in (_BACKEND_ROOT / ".env", _REPO_ROOT / ".env"):
    if _env_path.is_file():
        load_dotenv(_env_path, override=False)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(extra="ignore", case_sensitive=False)

    database_url: str = Field(..., alias="DATABASE_URL")
    redis_url: str = Field("redis://localhost:6379/0", alias="REDIS_URL")

    jwt_secret: str = Field(..., alias="JWT_SECRET", min_length=16)
    jwt_algorithm: str = Field("HS256", alias="JWT_ALGORITHM")
    jwt_expire_minutes: int = Field(60, alias="JWT_EXPIRE_MINUTES", ge=1, le=10080)

    cors_origins_raw: str = Field("http://localhost:3000", alias="CORS_ORIGINS")

    smtp_enabled: bool = Field(False, alias="SMTP_ENABLED")
    smtp_host: str = Field("", alias="SMTP_HOST")
    smtp_port: int = Field(587, alias="SMTP_PORT")
    smtp_username: str = Field("", alias="SMTP_USERNAME")
    smtp_password: str = Field("", alias="SMTP_PASSWORD")
    smtp_from_email: str = Field("noreply@example.com", alias="SMTP_FROM_EMAIL")
    smtp_use_tls: bool = Field(True, alias="SMTP_USE_TLS")

    login_rate_limit: int = Field(5, alias="LOGIN_RATE_LIMIT", ge=1)
    login_rate_window_seconds: int = Field(60, alias="LOGIN_RATE_WINDOW_SECONDS", ge=1)

    seed_admin_email: str = Field("", alias="SEED_ADMIN_EMAIL")
    seed_admin_password: str = Field("", alias="SEED_ADMIN_PASSWORD")
    seed_admin_name: str = Field("Team Lead Admin", alias="SEED_ADMIN_NAME")
    seed_admin_title: str = Field("Engineering Manager", alias="SEED_ADMIN_TITLE")

    upload_dir: str = Field("/app/uploads", alias="UPLOAD_DIR")
    upload_max_bytes: int = Field(10 * 1024 * 1024, alias="UPLOAD_MAX_BYTES", ge=1024)
    log_retention_days: int = Field(90, alias="LOG_RETENTION_DAYS", ge=1, le=3650)

    @property
    def cors_origins(self) -> list[str]:
        origins = [
            origin.strip().rstrip("/")
            for origin in self.cors_origins_raw.split(",")
            if origin.strip()
        ]
        # Never allow wildcard '*' when credentials are enabled.
        return [o for o in origins if o != "*"]


@lru_cache
def get_settings() -> Settings:
    return Settings()
