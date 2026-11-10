# WhatTheFlock

Monorepo managed with [moon](https://moonrepo.dev/).

| Project             | Language    | Description                                      | Docs                                  |
| ------------------- | ----------- | ------------------------------------------------ | ------------------------------------- |
| `apps/server`       | Python      | FastAPI game server                              | [README](apps/server/README.md)       |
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
uv sync
bun install
```

## Run

Start the game server:

```sh
moon run server:dev
```

It listens on `http://localhost:8000` (the uvicorn default).

## Test

```sh
moon run server:test
moon run protocol:test-ts protocol:test-py protocol:typecheck
moon run client:test client:typecheck
moon run sim:test sim:typecheck
```

## Change the protocol

Edit the schema in `packages/protocol/schema/`, then regenerate the TypeScript and Python code:

```sh
moon run protocol:codegen
```

Never edit the generated files by hand. See the [protocol README](packages/protocol/README.md) for the full steps.
