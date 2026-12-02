# WhatTheFlock

Monorepo managed with [moon](https://moonrepo.dev/).

| Project             | Language    | Description                                      | Docs                                  |
| ------------------- | ----------- | ------------------------------------------------ | ------------------------------------- |
| `apps/server`       | Python      | FastAPI game server                              | [README](apps/server/README.md)       |
| `apps/datagen`      | TypeScript  | Synthetic rounds                                 | [README](apps/datagen/README.md)      |
| `apps/trainer`      | Python      | PyTorch guesser                                  | [README](apps/trainer/README.md)      |
| `apps/web`          | TypeScript  | Phaser game client                               |                                       |
| `packages/ml`       | Python      | Model, features and guess rule for server + trainer | [README](packages/ml/README.md)    |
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
uv sync --all-packages --all-groups --extra <cpu|cuda|legacy-cuda>
bun install
```

> The extra picks the PyTorch build: `cuda` for RTX 20-series and newer, `legacy-cuda` for GTX 10-series, `cpu` otherwise (also macOS). Always give the same one. A plain `uv sync` or `uv run` uninstalls torch and the dev tools, so the moon tasks use `uv run --inexact`. Without torch the server still runs, with the random guesser only.

> If `uv run` fails with `Failed to spawn`, the `.venv` was copied from another folder. Delete it and sync again.

## Run

Start the game server:

```sh
moon run server:dev
```

It listens on `http://localhost:8000` (the uvicorn default). In another terminal start the game at `http://localhost:5173`:

```sh
moon run web:dev
```

The "Pre-trained" and "Dynamic" guessers need a model in `models/latest` (`MODEL_DIR` in `apps/server/config.yaml`). Without one the server plays random.

## How a round works

- You are one of 30 sheep and steer with WASD. Every other sheep is an AI that wanders, grazes and follows the flock.
- Every `AI_PREVIEW_S` (0.5 s) the server sends what the AI believes. The game tints each sheep by how suspicious it looks and shows a reticle on the top suspect, so you can see when it is onto you.
- At `AI_GUESS_S` (15, 30 and 45 s) the AI guesses, `AI_MAX_GUESSES` (3) times per round. Survive all of them to win the round.
- With the Dynamic AI, after each round the server sends a `model_update`: the result screen shows how the adapter weights moved and how much more suspicious of you the AI became.

All of these are in `apps/server/config.yaml`. Change the sim (`packages/sim`) and the model must be retrained, the server refuses a model trained on another `SIM_VERSION`.

## Train the AI guesser

```sh
moon run datagen:generate                                         # synthetic rounds -> data/datasets/run1
moon run datagen:generate -- --seed 2 --matches 40 --out ../../data/datasets/eval
moon run trainer:train -- --data data/datasets/run1               # -> models/latest
moon run trainer:evaluate -- --model models/latest --data data/datasets/eval --dynamic   # same 3 guess rule as the server
```

Check it live against a running server:

```sh
moon run datagen:play -- --bot flocker --rounds 20 --mode pretrained
```

Train on real players: rounds people play are saved to `data/uploads/live`. Turn them into a dataset and fine tune:

```sh
moon run datagen:generate -- --matches 0 --real ../../data/uploads/live --out ../../data/datasets/live
moon run trainer:train -- --init models/latest --data data/datasets/run1 data/datasets/live --live-weight 10 --out models/live
moon run trainer:evaluate -- --model models/latest --model models/live --data data/datasets/live data/datasets/eval
```

Trainer paths are relative to the repo root; datagen paths are relative to `apps/datagen`. More in the [trainer](apps/trainer/README.md) and [datagen](apps/datagen/README.md) READMEs.

## Test

```sh
moon run server:test
moon run protocol:test-ts protocol:test-py protocol:typecheck
moon run client:test client:typecheck
moon run sim:test sim:typecheck
moon run datagen:test datagen:typecheck
moon run web:test web:typecheck
moon run ml:test trainer:test
```

## Change the protocol

Edit the schema in `packages/protocol/schema/`, then regenerate the TypeScript and Python code:

```sh
moon run protocol:codegen
```

Never edit the generated files by hand. See the [protocol README](packages/protocol/README.md) for the full steps.
