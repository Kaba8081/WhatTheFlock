# WhatTheFlock

Monorepo managed with [moon](https://moonrepo.dev/).

| Project             | Language    | Description                                      | Docs                                  |
| ------------------- | ----------- | ------------------------------------------------ | ------------------------------------- |
| `apps/server`       | Python      | FastAPI game server                              | [README](apps/server/README.md)       |
| `apps/datagen`      | TypeScript  | Synthetic rounds                                 | [README](apps/datagen/README.md)      |
| `apps/trainer`      | Python      | PyTorch guesser                                  | [README](apps/trainer/README.md)      |
| `packages/protocol` | TS + Python | Wire protocol schema, codecs and generated types | [README](packages/protocol/README.md) |
| `packages/client`   | TypeScript  | Client for the game server (WebSocket + HTTP)    | [README](packages/client/README.md)   |
| `packages/sim`      | TypeScript  | Deterministic flock simulation                   | [README](packages/sim/README.md)      |

## Prerequisites

- [moon](https://moonrepo.dev/docs/install)
- [uv](https://docs.astral.sh/uv/getting-started/installation/) (Python 3.13)
- [bun](https://bun.sh/docs/installation)

## Install

From the repo root:

```sh
uv sync --extra <cpu|cuda|legacy-cuda>
bun install
```

> The extra picks the PyTorch build for `apps/trainer`: `cuda` for RTX 20-series and newer, `legacy-cuda` for GTX 10-series, `cpu` otherwise. Always give the same one: a plain `uv sync` uninstalls torch. See the [trainer README](apps/trainer/README.md).

## Run

Start the game server:

```sh
moon run server:dev
```

It listens on `http://localhost:8000` (the uvicorn default).

Make a synthetic dataset and open the trainer notebooks:

```sh
moon run datagen:generate
moon run trainer:lab
```

## Test

```sh
moon run server:test
moon run protocol:test-ts protocol:test-py protocol:typecheck
moon run client:test client:typecheck
moon run sim:test sim:typecheck
moon run datagen:test datagen:typecheck
```

## Change the protocol

Edit the schema in `packages/protocol/schema/`, then regenerate the TypeScript and Python code:

```sh
moon run protocol:codegen
```

Never edit the generated files by hand. See the [protocol README](packages/protocol/README.md) for the full steps.
