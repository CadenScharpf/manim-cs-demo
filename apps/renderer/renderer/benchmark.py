"""Generate example videos or benchmark isolated rendering processes."""

import argparse
import importlib.metadata
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from time import monotonic, sleep

from .contract import CONTRACT

CASES = {
    "minimum": [999, 0],
    "example": CONTRACT["example"],
    "reverse": [999, 881, 765, 654, 543, 432, 321, 210],
    "equal": [500] * 8,
    "duplicates": [999, 0, 789, 999, 0, 789, 1, 1],
}


def run(algorithm, values, profile, destination=None):
    with TemporaryDirectory() as scratch:
        directory = Path(scratch)
        request = directory / "input.json"
        request.write_text(json.dumps({"algorithm": algorithm, "values": values}))
        env = {**os.environ, "OPENBLAS_NUM_THREADS": "1", "OMP_NUM_THREADS": "1",
               "HOME": scratch, "XDG_CACHE_HOME": scratch + "/cache"}
        command = [sys.executable, "-m", "renderer.render", str(request), profile]
        started = monotonic()
        with (directory / "process.log").open("wb") as log:
            process = subprocess.Popen(command, env=env, stdout=log, stderr=subprocess.STDOUT)
            scratch_peak = 0
            while process.poll() is None:
                size = 0
                for file in directory.rglob("*"):
                    try:
                        size += file.lstat().st_size
                    except FileNotFoundError:
                        continue
                scratch_peak = max(scratch_peak, size)
                if monotonic() - started > 180:
                    process.kill()
                    process.wait()
                    raise TimeoutError("Rendering exceeded 180 seconds")
                sleep(0.1)
        if process.returncode:
            raise RuntimeError((directory / "process.log").read_text(errors="replace"))
        output = directory / "artifact.mp4"
        data = json.loads((directory / "metrics.json").read_text())
        data.update({"scratch_peak_bytes": max(scratch_peak, output.stat().st_size),
                     "wall_seconds": round(monotonic() - started, 3)})
        if destination is not None:
            shutil.copyfile(output, destination / (algorithm + ".mp4"))
            subprocess.run(
                ["ffmpeg", "-v", "error", "-y", "-i", str(output), "-frames:v", "1",
                 "-c:v", "libwebp", str(destination / (algorithm + ".webp"))],
                check=True, timeout=20,
            )
        return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("examples", "benchmark"))
    parser.add_argument("out", type=Path)
    opts = parser.parse_args()
    opts.out.mkdir(parents=True, exist_ok=True)

    if opts.mode == "examples":
        for algorithm in CONTRACT["algorithms"]:
            print(algorithm, run(algorithm, CONTRACT["example"], "hd", opts.out))
        return

    results = []
    for profile in CONTRACT["profiles"]:
        for algorithm in CONTRACT["algorithms"]:
            for case, values in CASES.items():
                for repeat in range(1, 3 if case == "reverse" else 2):
                    result = {"algorithm": algorithm, "profile": profile, "case": case,
                              "values": values, "run": repeat, **run(algorithm, values, profile)}
                    results.append(result)
                    print(json.dumps(result))
    report = {
        "python": platform.python_version(),
        "platform": platform.platform(),
        "manim": importlib.metadata.version("manim"),
        "manimcs": importlib.metadata.version("manimcs"),
        "ffmpeg": subprocess.check_output(["ffmpeg", "-version"], text=True).splitlines()[0],
        "runs": results,
    }
    (opts.out / "benchmarks.json").write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()
