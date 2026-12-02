<p align="center">
  <img src=".github/assets/banner.svg" alt="WhatTheFlock: a flock of sheep with a target reticle on one" width="100%">
</p>

<p align="center">
  <b>Hide as a sheep in the flock. An AI tries to spot you, and learns from every round.</b>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Bun-000?logo=bun&logoColor=fff" alt="Bun">
  <img src="https://img.shields.io/badge/Python-3.13-3776AB?logo=python&logoColor=fff" alt="Python 3.13">
  <img src="https://img.shields.io/badge/PyTorch-EE4C2C?logo=pytorch&logoColor=fff" alt="PyTorch">
  <img src="https://img.shields.io/badge/moon-monorepo-6f53f3" alt="moon">
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#development">Development</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

---

## About

WhatTheFlock is a browser game about blending in. You are one sheep in a flock of 30, and every other sheep is controlled by the game. An AI watches the flock and tries to work out which sheep is you.

- Steer with **WASD**. The other sheep wander, graze and follow the flock, so move like they do.
- The AI's suspicion shows live: sheep are tinted by how suspicious they look, and a reticle marks the top suspect.
- The AI guesses **3 times** per round (at 15, 30 and 45 s). Survive all three guesses to win the round.
- In **Dynamic** mode the AI fine-tunes on you after every round, and the result screen shows how much more suspicious of you it became.

## Quick start

You need [moon](https://moonrepo.dev/docs/install), [uv](https://docs.astral.sh/uv/getting-started/installation/) and [bun](https://bun.sh/docs/installation).

```sh
uv sync --all-packages --all-groups --extra cpu   # or cuda / legacy-cuda, see below
bun install
```

Start the server and the game in two terminals:

```sh
moon run server:dev   # http://localhost:8000
moon run web:dev      # http://localhost:5173
```

Open <http://localhost:5173> and play. The **Pre-trained** and **Dynamic** AI need a model in `models/latest` ([train one](#train-the-ai)). Without a model the server guesses at random.

<details>
<summary>Which `--extra` do I pick?</summary>

| Extra         | Use for                                 |
| ------------- | --------------------------------------- |
| `cuda`        | NVIDIA RTX 20-series and newer          |
| `legacy-cuda` | NVIDIA GTX 10-series                    |
| `cpu`         | Everything else, including macOS        |

Always pass the same extra. A plain `uv sync` or `uv run` uninstalls torch and the dev tools.
</details>

## Development

### Project layout

| Project             | Language    | What it is                                    |
| ------------------- | ----------- | --------------------------------------------- |
| `apps/web`          | TypeScript  | Phaser game client                            |
| `apps/server`       | Python      | FastAPI game server ([docs](apps/server/README.md)) |
| `apps/datagen`      | TypeScript  | Synthetic rounds and a headless bot player ([docs](apps/datagen/README.md)) |
| `apps/trainer`      | Python      | Trains and evaluates the AI ([docs](apps/trainer/README.md)) |
| `packages/sim`      | TypeScript  | Deterministic flock simulation ([docs](packages/sim/README.md)) |
| `packages/ml`       | Python      | Model shared by the server and the trainer ([docs](packages/ml/README.md)) |
| `packages/protocol` | TS + Python | Wire protocol schema and generated types ([docs](packages/protocol/README.md)) |
| `packages/client`   | TypeScript  | Client for the game server ([docs](packages/client/README.md)) |

Game settings (guess times, number of guesses, model folder) are in `apps/server/config.yaml`.

### Train the AI

```sh
moon run datagen:generate # synthetic rounds -> data/datasets/run1
moon run datagen:generate -- --seed 2 --matches 40 --out ../../data/datasets/eval
moon run trainer:train -- --data data/datasets/run1 # -> models/latest
moon run trainer:evaluate -- --model models/latest --data data/datasets/eval --dynamic
```

Watch it play against a running server:

```sh
moon run datagen:play -- --bot flocker --rounds 20 --mode pretrained
```

Rounds real players finish are saved to `data/uploads/live`. To fine-tune on them, see the [trainer](apps/trainer/README.md) and [datagen](apps/datagen/README.md) READMEs.

### Test

```sh
moon run server:test
moon run protocol:test-ts protocol:test-py protocol:typecheck
moon run client:test client:typecheck
moon run sim:test sim:typecheck
moon run datagen:test datagen:typecheck
moon run web:test web:typecheck
moon run ml:test trainer:test
```

### Change the protocol

Edit the schema in `packages/protocol/schema/`, then regenerate the code. Never edit the generated files by hand.

```sh
moon run protocol:codegen
```

### Troubleshooting

- **`uv run` fails with `Failed to spawn`**: the `.venv` was copied from another folder. Delete it and run `uv sync` again.
- **torch is suddenly missing**: someone ran `uv sync` without `--extra`. Sync again with your extra.
- **The server rejects the model**: the sim changed (`SIM_VERSION`) since the model was trained. Retrain it.

## Contributing

Pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first.
