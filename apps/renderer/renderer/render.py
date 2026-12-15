"""Child process entry point. This process has no database credentials."""

import argparse
from fractions import Fraction
import json
from pathlib import Path
import resource
import subprocess
from time import monotonic

from .contract import CONTRACT, validate_input


def verify_video(path: Path, profile: dict):
    command = [
        "ffprobe", "-v", "error", "-select_streams", "v:0",
        "-show_entries", "stream=codec_name,pix_fmt,width,height,avg_frame_rate:format=duration,size",
        "-of", "json", str(path),
    ]
    info = json.loads(subprocess.check_output(command, timeout=10))
    stream = info["streams"][0]
    expected = {"codec_name": "h264", "pix_fmt": "yuv420p", "width": profile["width"], "height": profile["height"]}
    if any(stream.get(key) != value for key, value in expected.items()):
        raise ValueError("Unexpected video format")
    if abs(Fraction(stream["avg_frame_rate"]) - profile["fps"]) > 0.05:
        raise ValueError("Unexpected frame rate")
    duration = float(info["format"]["duration"])
    if duration <= 0:
        raise ValueError("Empty video")
    return {"duration": duration, "bytes": path.stat().st_size}


def render_file(input_path: Path, profile_name: str, mock=False):
    started = monotonic()
    algorithm, values = validate_input(json.loads(input_path.read_text()))
    profile = CONTRACT["profiles"][profile_name]
    work = input_path.parent
    raw = work / "manim.mp4"
    output = work / "artifact.mp4"
    if mock:
        from time import sleep

        sleep(4)
        frame = f"color=c=0x171513:s={profile['width']}x{profile['height']}:r={profile['fps']}:d=1"
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", frame, "-c:v", "libx264",
             "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(output)],
            check=True, timeout=20,
        )
    else:
        from manimcs import ManimCsEngine

        ManimCsEngine(algorithm, inputValues=values).render(raw, **profile)
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-i", str(raw), "-map", "0:v:0",
             "-c:v", "copy", "-movflags", "+faststart", str(output)],
            check=True, timeout=20,
        )
        raw.unlink()
    metrics = verify_video(output, profile)
    metrics["seconds"] = round(monotonic() - started, 3)
    metrics["peak_rss_kib"] = max(resource.getrusage(who).ru_maxrss for who in (resource.RUSAGE_SELF, resource.RUSAGE_CHILDREN))
    (work / "metrics.json").write_text(json.dumps(metrics))
    return output


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("profile", choices=CONTRACT["profiles"])
    parser.add_argument("--mock", action="store_true")
    args = parser.parse_args()
    render_file(args.input.resolve(), args.profile, args.mock)
