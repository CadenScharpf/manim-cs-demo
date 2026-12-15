import argparse
import json
import os
from pathlib import Path
import shutil
import signal
import subprocess
import sys
from threading import Event
from time import monotonic

import psycopg

from .settings import Settings
from .store import Store

stop = Event()


def log(event, **fields):
    print(json.dumps({"event": event, **fields}, default=str), flush=True)


def scratch_bytes(path):
    total = 0
    for item in path.rglob("*"):
        try:
            total += item.lstat().st_size
        except FileNotFoundError:
            continue
    return total


def terminate_child(child):
    try:
        os.killpg(child.pid, signal.SIGTERM)
    except ProcessLookupError:
        return
    try:
        child.wait(timeout=2)
    except subprocess.TimeoutExpired:
        pass
    try:
        # A descendant can remain in the child group after the leader exits.
        os.killpg(child.pid, signal.SIGKILL)
    except ProcessLookupError:
        pass
    child.wait(timeout=3)


def run_claim(store, job):
    settings = store.settings
    work = settings.root / "jobs" / str(job["claim_token"])
    work.mkdir(mode=0o700)
    started = monotonic()
    child = None
    log("render_started", job=job["id"], profile=job["profile"], queue_seconds=job["wait_seconds"])
    try:
        if shutil.disk_usage(work).free < settings.job_bytes:
            store.finish(job, "failed", "storage")
            log("render_finished", job=job["id"], outcome="storage")
            return
        request = work / "input.json"
        request.write_text(json.dumps(job["input"]))
        argv = [sys.executable, "-m", "renderer.render", str(request), job["profile"]]
        if settings.mock:
            argv.append("--mock")
        env = {
            "PATH": os.environ["PATH"],
            "PYTHONPATH": str(Path(__file__).resolve().parents[1]),
            "PYTHONUNBUFFERED": "1",
            "PYTHONDONTWRITEBYTECODE": "1",
            "HOME": str(work),
            "XDG_CACHE_HOME": str(work / "cache"),
            "RENDER_CONTRACT": os.environ.get("RENDER_CONTRACT", "/app/contract.json"),
            "OPENBLAS_NUM_THREADS": "1",
            "OMP_NUM_THREADS": "1",
        }
        with (work / "render.log").open("wb") as output:
            child = subprocess.Popen(argv, cwd=work, env=env, stdout=output, stderr=subprocess.STDOUT, start_new_session=True)
            while child.poll() is None:
                store.heartbeat()
                if not store.renew(job):
                    terminate_child(child)
                    outcome = store.finish(job, "cancelled")
                    break
                if stop.is_set() or monotonic() - started > settings.timeout:
                    terminate_child(child)
                    outcome = store.finish(job, "failed", "interrupted") if stop.is_set() else store.finish(job, "timed_out")
                    break
                if scratch_bytes(work) > settings.job_bytes:
                    terminate_child(child)
                    outcome = store.finish(job, "failed", "storage")
                    break
                stop.wait(1)
            else:
                if child.returncode == 0:
                    outcome = store.publish(job, work / "artifact.mp4")
                else:
                    with (work / "render.log").open("rb") as details:
                        details.seek(max(0, (work / "render.log").stat().st_size - 2500))
                        log("render_child_failed", job=job["id"], details=details.read().decode(errors="replace"))
                    outcome = store.finish(job, "failed", "failed")
        measured = work / "metrics.json"
        metrics = json.loads(measured.read_text()) if measured.exists() else {}
        log("render_finished", job=job["id"], outcome=outcome, seconds_wall=round(monotonic() - started, 2), **metrics)
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        store.finish(job, "failed", "failed")
        log("render_worker_error", job=job["id"], category=type(error).__name__)
    finally:
        if child is not None:
            terminate_child(child)
        shutil.rmtree(work, ignore_errors=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=("run", "status", "cleanup"), default="run", nargs="?")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    settings = Settings.from_env()
    if args.mode != "run":
        store = Store(settings)
        try:
            if args.mode == "cleanup":
                log("cleanup", **store.cleanup(dry_run=args.dry_run))
            else:
                counts = store.conn.execute("select state, count(*) from render_jobs group by state").fetchall()
                usage = store.conn.execute("select coalesce(sum(byte_count), 0) as bytes from render_assets").fetchone()
                heartbeats = store.conn.execute("select revision, extract(epoch from now()-max(last_seen)) as age_seconds from worker_heartbeats group by revision").fetchall()
                log("status", jobs=counts, storage=usage, heartbeats=heartbeats)
        finally:
            store.close()
        return

    for sig in (signal.SIGTERM, signal.SIGINT):
        signal.signal(sig, lambda *_: stop.set())
    (settings.root / "jobs").mkdir(exist_ok=True)
    (settings.root / "published").mkdir(exist_ok=True)
    while not stop.is_set():
        store = None
        try:
            store = Store(settings)
            last_cleanup = 0
            while not stop.is_set():
                store.heartbeat()
                if monotonic() - last_cleanup >= 30:
                    log("cleanup", **store.cleanup())
                    last_cleanup = monotonic()
                job = store.claim()
                if job:
                    run_claim(store, job)
                else:
                    stop.wait(1)
        except psycopg.Error as error:
            log("worker_database_error", category=type(error).__name__)
            stop.wait(2)
        finally:
            if store is not None:
                store.close()


if __name__ == "__main__":
    main()
