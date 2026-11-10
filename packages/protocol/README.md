# WhatTheFlock-protocol

Shared wire protocol between the browser (TypeScript) and the game server (Python). Messages are msgpack maps; float arrays travel as packed little-endian float32 `bin` fields. Managed with [bun](https://bun.sh/), [uv](https://docs.astral.sh/uv/) and [moon](https://moonrepo.dev/).

The schema in `schema/` is the only place messages are defined. The TypeScript types and the Pydantic models are generated from it. Never edit the generated files by hand.

```
schema/      protocol.schema.json, constants.json
ts/          @sheep/protocol (codec + generated types)
py/          sheep-protocol (codec + generated Pydantic models)
fixtures/    samples.json, generated .msgpack files
```

## Installation

1. Install [bun](https://bun.sh/docs/installation), [uv](https://docs.astral.sh/uv/getting-started/installation/) and [moon](https://moonrepo.dev/docs/install).
2. Install the Python dependencies from the repo root:

   ```sh
   uv sync
   ```

3. Install the TypeScript dependencies:

   ```sh
   cd packages/protocol
   bun install
   ```

## Change the protocol

1. Edit `schema/protocol.schema.json` or `schema/constants.json`. Increase `PROTOCOL_VERSION` in `constants.json` for any schema change.
2. Add or update a sample in `fixtures/samples.json`.
3. From the repo root, regenerate the code:

   ```sh
   moon run protocol:codegen
   ```

This writes `ts/src/generated/` and `py/src/sheep_protocol/generated/`.

## Fixtures

Each language encodes `fixtures/samples.json` to `fixtures/<lang>/*.msgpack`. Each test suite then decodes the files from the other language, so a mismatch fails the tests.

```sh
moon run protocol:fixtures
```

## Test

From the repo root:

```sh
moon run protocol:test-ts protocol:test-py
```

Other checks:

```sh
moon run protocol:typecheck    # tsc --noEmit
moon run protocol:check-drift  # fails if the generated code is out of date
```

`check-drift` compares against git, so commit the generated code first.

## Use

TypeScript:

```ts
import { decodeServer, encode, makeState, stateArray } from "@sheep/protocol";

ws.binaryType = "arraybuffer";
ws.send(encode(makeState(tick, sheepF32)));
ws.onmessage = (e) => {
  const msg = decodeServer(e.data);
  if (msg.type === "state") render(stateArray(msg));
};
```

Python:

```python
from sheep_protocol import State, decode_client, encode, make_ai_guess, state_array

msg = decode_client(frame)
match msg:
    case State():
        arr = state_array(msg)  # numpy array [n_sheep, 4]
await ws.send_bytes(encode(make_ai_guess(tick, probs)))
```
