# WhatTheFlock-trainer

Offline ML for the AI guesser, with PyTorch. The model, features and guess rule live in [`packages/ml`](../../packages/ml/README.md), so the server plays exactly what was trained and evaluated here.

```
src/sheep_trainer/train.py         trainer:train, writes a model folder
src/sheep_trainer/evaluate.py      trainer:evaluate, reports a model in game terms
src/sheep_trainer/heuristics.py    hand-made guessers a model has to beat
notebooks/01_data_baseline.ipynb   load a dataset, check equal control, hand-made heuristics, leak check
notebooks/02_model.ipynb           GRU + attention guesser. Tests on seen bots and on an unseen bot
```

## Install

Pick one torch build. From the repo root:

```sh
uv sync --all-packages --all-groups --extra cuda          # RTX 20-series and newer (CUDA 13.0)
uv sync --all-packages --all-groups --extra legacy-cuda   # GTX 10-series / Pascal (CUDA 12.6)
uv sync --all-packages --all-groups --extra cpu           # no NVIDIA GPU, or macOS
```

Always give the same `--extra`. A plain `uv sync` uninstalls torch, because torch is in no default set. To use other CUDA versions, change the index URLs in `packages/ml/pyproject.toml` and run `uv lock`.

Check the install:

```sh
uv run --inexact python -c "import torch; print(torch.__version__, torch.cuda.is_available())"
```

## Train

```sh
moon run trainer:train -- --data data/datasets/run1 [--out models/latest --epochs 8 --bs 16 --lr 2e-3 --hidden 64 --seed 0]
```

Paths are relative to the repo root. It trains on CUDA, then Apple MPS, then CPU. 20 % of the matches are held out, and `boid` rounds are never trained on. The model folder holds `model.pt` and `meta.json`, which lists the sim version and every match the model trained on.

- `--init models/<v>` starts from an existing model, with a lower default learning rate (5e-4).
- `--live-weight K` samples live rounds K times more often, for a few hundred live rounds against thousands of synthetic ones.

## Evaluate

```sh
moon run trainer:evaluate -- --model models/A [--model models/B] --data <dirs> [--plot out.png] [--dynamic]
```

Only rounds from matches that none of the models trained on are used. For each bot or source it prints:

- top-1 accuracy at 5, 10 and 20 s,
- the offline win rate: the server's rule played with the model, `--max-guesses` (3) guesses, one every `--guess-every-s` (15 s), like `AI_MAX_GUESSES` and `AI_GUESS_S`,
- the best hand-made heuristic. The model must beat it,
- a warning if `boid` is found above 2/N, which means the data leaks the label.

`--dynamic` plays every match round by round with the same per match adapter as the server's dynamic guesser, and compares it to the plain model per round number.

## Notebooks

```sh
moon run datagen:generate
moon run trainer:lab
```

The notebooks read `data/datasets/run1/`. To use another dataset, change `DATASET` in the first code cell.
