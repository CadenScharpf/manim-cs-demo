from dataclasses import dataclass
import json
import os
from pathlib import Path


def positive_int(name: str, default: int):
    value = int(os.environ.get(name, default))
    if value < 1:
        raise ValueError(f"{name} must be positive")
    return value


@dataclass(frozen=True)
class Settings:
    database: str
    root: Path
    revision: str
    slots: int
    timeout: int
    retention_hours: int
    storage_bytes: int
    job_bytes: int
    mock: bool
    heartbeat_seconds: int

    @classmethod
    def from_env(cls):
        mock = os.environ.get("MOCK_RENDERER", "0") == "1"
        if mock and os.environ.get("APP_ENV") != "development":
            raise ValueError("Mock rendering is only available in development")
        revision = os.environ.get("RENDERER_REVISION") or json.loads(Path("/app/renderer-revision.json").read_text())["revision"]
        return cls(
            database=os.environ["DATABASE_URL"],
            root=Path(os.environ.get("MEDIA_ROOT", "/media")),
            revision=revision + ("-mock" if mock else ""),
            slots=positive_int("RENDER_CONCURRENCY", 1),
            timeout=positive_int("RENDER_TIMEOUT_SECONDS", 180),
            retention_hours=positive_int("VIDEO_TTL_HOURS", 24),
            storage_bytes=positive_int("VIDEO_STORAGE_BYTES", 5_000_000_000),
            job_bytes=positive_int("JOB_RESERVE_BYTES", 256_000_000),
            mock=mock,
            heartbeat_seconds=positive_int("WORKER_HEARTBEAT_SECONDS", 15),
        )
