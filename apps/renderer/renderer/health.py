import sys

from .settings import Settings
from .store import Store

settings = Settings.from_env()
store = Store(settings)
try:
    row = store.conn.execute(
        "select 1 from worker_heartbeats where id = %s and revision = %s and last_seen > now() - %s * interval '1 second'",
        (store.worker_id, settings.revision, settings.heartbeat_seconds),
    ).fetchone()
    sys.exit(0 if row and (settings.root / "published").is_dir() else 1)
finally:
    store.close()
