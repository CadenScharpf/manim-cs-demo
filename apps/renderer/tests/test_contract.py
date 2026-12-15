import json
import os
from pathlib import Path

import pytest

from renderer.contract import validate_input

fixtures = json.loads(Path(os.environ.get("RENDER_FIXTURES", "/app/fixtures.json")).read_text())


@pytest.mark.parametrize("request_body", fixtures["valid"])
def test_valid(request_body):
    assert validate_input(request_body) == (request_body["algorithm"], request_body["values"])


@pytest.mark.parametrize("request_body", fixtures["invalid"])
def test_invalid(request_body):
    with pytest.raises(ValueError):
        validate_input(request_body)


def test_json_integers_with_decimal_representation():
    assert validate_input({"algorithm": "bubble-sort", "values": [1.0, 3]}) == ("bubble-sort", [1, 3])
