import json
from pathlib import Path

import numpy as np

from sheep_protocol import ALL_TYPES, f32_to_bin

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures"


def _materialize(v):
    if isinstance(v, list):
        return [_materialize(x) for x in v]
    if isinstance(v, dict):
        if "$f32" in v:
            return f32_to_bin(np.asarray(v["$f32"], dtype=np.float32))
        return {k: _materialize(x) for k, x in v.items()}
    return v


def load_samples():
    raw = json.loads((FIXTURES / "samples.json").read_text())
    raw.pop("$comment", None)
    return {
        name: ALL_TYPES[d["type"]].model_validate(_materialize(d), strict=True)
        for name, d in raw.items()
    }


def write_fixtures() -> None:
    from sheep_protocol import encode

    out = FIXTURES / "py"
    out.mkdir(exist_ok=True)
    samples = load_samples()
    for name, msg in samples.items():
        (out / f"{name}.msgpack").write_bytes(encode(msg))
    print(f"wrote {len(samples)} Python fixtures")


if __name__ == "__main__":
    write_fixtures()
