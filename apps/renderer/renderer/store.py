from contextlib import contextmanager
import os
from pathlib import Path
import shutil
from socket import gethostname
from uuid import NAMESPACE_DNS, uuid4, uuid5

import psycopg
from psycopg.rows import dict_row

from .settings import Settings


class Store:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.worker_id = uuid5(NAMESPACE_DNS, gethostname())
        self.conn = psycopg.connect(
            settings.database, autocommit=True, row_factory=dict_row, connect_timeout=5,
            options="-c statement_timeout=5000 -c lock_timeout=2500",
        )

    @contextmanager
    def transaction(self):
        with self.conn.transaction():
            self.conn.execute("select pg_advisory_xact_lock(219321663)")
            yield

    def heartbeat(self):
        self.conn.execute(
            """
            insert into worker_heartbeats (id, revision) values (%s, %s)
            on conflict (id) do update set last_seen = now()
            """,
            (self.worker_id, self.settings.revision),
        )

    def claim(self):
        with self.transaction():
            self.conn.execute(
                """
                update render_jobs set
                  state = case when cancel_requested then 'cancelled'::job_state
                    when attempts >= 2 then 'failed'::job_state else 'queued'::job_state end,
                  finished_at = case when cancel_requested or attempts >= 2 then now() else null end,
                  failure_code = 'interrupted', claim_token = null, lease_until = null
                where state = 'running' and lease_until < now()
                """,
            )
            self.conn.execute(
                """
                update render_jobs job set state = 'failed', finished_at = now(), failure_code = 'revision'
                where state = 'queued' and revision <> %s
                  and created_at < now() - %s * interval '1 second'
                  and not exists (
                    select 1 from worker_heartbeats where revision = job.revision
                      and last_seen > now() - %s * interval '1 second'
                  )
                """,
                (self.settings.revision, self.settings.heartbeat_seconds, self.settings.heartbeat_seconds),
            )
            active = self.conn.execute("select count(*) from render_jobs where state = 'running'").fetchone()["count"]
            if active >= self.settings.slots:
                return None
            return self.conn.execute(
                """
                update render_jobs job set state = 'running', claim_token = %s,
                  lease_until = now() + interval '20 seconds', started_at = now(),
                  attempts = attempts + 1, failure_code = null
                where id = (
                  select id from render_jobs where state = 'queued' and not cancel_requested and revision = %s
                  order by created_at, id limit 1 for update skip locked
                )
                returning id, claim_token, input, profile, extract(epoch from started_at - created_at) as wait_seconds
                """,
                (uuid4(), self.settings.revision),
            ).fetchone()

    def renew(self, job):
        result = self.conn.execute(
            """
            update render_jobs set lease_until = now() + interval '20 seconds'
            where id = %s and claim_token = %s and state = 'running' and lease_until > now()
            returning cancel_requested
            """,
            (job["id"], job["claim_token"]),
        ).fetchone()
        return result is not None and not result["cancel_requested"]

    def _advance(self, job, state, code=None):
        return self.conn.execute(
            """
            update render_jobs set state = case when cancel_requested then 'cancelled'::job_state else %s::job_state end,
              failure_code = %s, finished_at = now(), claim_token = null, lease_until = null
            where id = %s and claim_token = %s and state = 'running' and lease_until > now()
            returning state
            """,
            (state, code, job["id"], job["claim_token"]),
        ).fetchone()

    def finish(self, job, state, code=None):
        with self.transaction():
            row = self._advance(job, state, code)
        return row["state"] if row else "claim_lost"

    def publish(self, job, output):
        with self.transaction():
            size = output.stat().st_size
            used = self.conn.execute("select coalesce(sum(byte_count), 0) as used from render_assets").fetchone()["used"]
            if size > self.settings.job_bytes or used + size > self.settings.storage_bytes:
                self._advance(job, "failed", "storage")
                return "storage"
            row = self._advance(job, "ready")
            if not row or row["state"] != "ready":
                return row["state"] if row else "claim_lost"
            asset = uuid4()
            os.replace(output, self.settings.root / "published" / f"{asset}.mp4")
            self.conn.execute(
                """
                insert into render_assets (id, job_id, byte_count, expires_at)
                values (%s, %s, %s, now() + %s * interval '1 hour')
                """,
                (asset, job["id"], size, self.settings.retention_hours),
            )
        return "ready"

    def cleanup(self, dry_run=False):
        published = self.settings.root / "published"
        with self.transaction():
            entries = self.conn.execute("select id, job_id, expires_at <= now() as expired from render_assets").fetchall()
            retain = set()
            removed_assets = 0
            for entry in entries:
                path = published / f"{entry['id']}.mp4"
                if not entry["expired"] and path.is_file():
                    retain.add(path.name)
                    continue
                removed_assets += 1
                if dry_run:
                    retain.add(path.name)
                    continue
                path.unlink(missing_ok=True)
                self.conn.execute("update render_jobs set state = 'expired' where id = %s", (entry["job_id"],))
                self.conn.execute("delete from render_assets where id = %s", (entry["id"],))
            orphans = [path for path in published.glob("*.mp4") if path.name not in retain]
            active = {
                str(row["claim_token"]) for row in self.conn.execute(
                    "select claim_token from render_jobs where state = 'running' and lease_until > now()"
                )
            }
            scratch = [path for path in (self.settings.root / "jobs").iterdir() if path.name not in active]
            if not dry_run:
                for path in orphans:
                    path.unlink(missing_ok=True)
                for path in scratch:
                    if path.is_dir():
                        shutil.rmtree(path, ignore_errors=True)
                self.conn.execute("delete from quota_events where created_at < now() - interval '10 minutes'")
                self.conn.execute("delete from worker_heartbeats where last_seen < now() - interval '1 day'")
                self.conn.execute("delete from render_jobs where finished_at < now() - interval '2 days' and state <> 'ready'")
        return {"expired_or_missing": removed_assets, "orphan_media": len(orphans), "abandoned_scratch": len(scratch)}

    def close(self):
        self.conn.close()
