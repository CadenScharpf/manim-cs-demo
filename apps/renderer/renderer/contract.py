import json
import os
from pathlib import Path

CONTRACT = json.loads(Path(os.environ.get("RENDER_CONTRACT", "/app/contract.json")).read_text())


def validate_input(data):
    if not isinstance(data, dict) or set(data) != {"algorithm", "values"}:
        raise ValueError("Expected algorithm and values")
    algorithm = data["algorithm"]
    values = data["values"]
    if algorithm not in CONTRACT["algorithms"]:
        raise ValueError("Unsupported algorithm")
    if not isinstance(values, list) or not CONTRACT["minItems"] <= len(values) <= CONTRACT["maxItems"]:
        raise ValueError("Invalid input length")
    for value in values:
        if type(value) not in (int, float) or not CONTRACT["minValue"] <= value <= CONTRACT["maxValue"]:
            raise ValueError("Invalid input value")
        if int(value) != value:
            raise ValueError("Input values must be integers")
    return algorithm, [int(value) for value in values]
