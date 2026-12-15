import json

import pytest

from renderer.render import render_file, verify_video
from renderer.contract import CONTRACT


@pytest.mark.parametrize("algorithm", CONTRACT["algorithms"])
def test_real_video(tmp_path, algorithm):
    request = tmp_path / "input.json"
    request.write_text(json.dumps({"algorithm": algorithm, "values": [999, 0, 500, 500, 2, 1, 4, 83]}))
    output = render_file(request, "hd")
    assert output.name == "artifact.mp4"
    assert verify_video(output, CONTRACT["profiles"]["hd"])["bytes"] > 1000
    assert not (tmp_path / "manim.mp4").exists()
