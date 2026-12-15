from dataclasses import replace
import os
from urllib.parse import urlparse
from uuid import uuid4

import pytest

from renderer.settings import Settings
from renderer.store import Store


@pytest.fixture
def store(tmp_path):
    database = os.environ.get("TEST_DATABASE_URL")
    if not database:
        pytest.skip("Use a disposable PostgreSQL test database")
    if not urlparse(database).path.endswith("_test"):
        raise ValueError("Use a disposable *_test database")
    instance = Store(Settings(
        database=database, root=tmp_path, revision="store-tests", slots=1, timeout=180,
        retention_hours=24, storage_bytes=5_000_000_000, job_bytes=256_000_000,
        mock=False, heartbeat_seconds=15,
    ))
    (tmp_path / "jobs").mkdir()
    (tmp_path / "published").mkdir()
    instance.conn.execute("truncate render_jobs, render_assets, render_requests, worker_heartbeats, quota_events")
    yield instance
    instance.close()


def enqueue(store):
    return store.conn.execute(
        """
        insert into render_jobs (cache_key, input, profile, revision)
        values (%s, '{"algorithm":"bubble-sort","values":[3,1]}', 'hd', %s) returning id
        """,
        (str(uuid4()), store.settings.revision),
    ).fetchone()["id"]


def test_fifo_and_concurrency(store):
    first = enqueue(store)
    second = enqueue(store)
    one = store.claim()
    assert one["id"] == first
    assert store.claim() is None
    assert store.finish(one, "timed_out") == "timed_out"
    assert store.claim()["id"] == second


def test_expired_lease_reassigns_only_once(store):
    enqueue(store)
    first = store.claim()
    store.conn.execute("update render_jobs set lease_until = now() - interval '1 second'")
    assert not store.renew(first)
    second = store.claim()
    assert second["id"] == first["id"]
    assert second["claim_token"] != first["claim_token"]
    assert store.finish(first, "ready") == "claim_lost"
    store.conn.execute("update render_jobs set lease_until = now() - interval '1 second'")
    assert store.claim() is None
    assert store.conn.execute("select state, failure_code from render_jobs").fetchone() == {
        "state": "failed", "failure_code": "interrupted",
    }


def test_publication_cleanup_and_cancellation(store, tmp_path):
    enqueue(store)
    first = store.claim()
    output = tmp_path / "artifact.mp4"
    output.write_bytes(b"test video")
    assert store.publish(first, output) == "ready"
    paths = list((tmp_path / "published").glob("*.mp4"))
    assert len(paths) == 1 and paths[0].read_bytes() == b"test video"
    store.conn.execute("update render_assets set expires_at = now() - interval '1 second'")
    assert store.cleanup(dry_run=True)["expired_or_missing"] == 1
    assert paths[0].exists()
    store.cleanup()
    assert not paths[0].exists()
    assert store.conn.execute("select state from render_jobs").fetchone()["state"] == "expired"

    latest = enqueue(store)
    pending = store.claim()
    output.write_bytes(b"never published")
    store.conn.execute("update render_jobs set cancel_requested = true where id = %s", (latest,))
    assert not store.renew(pending)
    assert store.publish(pending, output) == "cancelled"
    assert not list((tmp_path / "published").glob("*.mp4"))


def test_storage_pressure_does_not_publish(store, tmp_path):
    enqueue(store)
    job = store.claim()
    output = tmp_path / "artifact.mp4"
    output.write_bytes(b"oversized video")
    store.settings = replace(store.settings, job_bytes=4)
    assert store.publish(job, output) == "storage"
    assert not list((tmp_path / "published").glob("*.mp4"))
