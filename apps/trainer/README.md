# WhatTheFlock-trainer

Offline ML for the AI guesser, with PyTorch.

```
notebooks/01_data_baseline.ipynb   load a dataset, check equal control, hand-made heuristics, leak check
notebooks/02_model.ipynb           GRU + attention guesser. Tests on seen bots and on an unseen bot
```

## Install

Pick one torch build. From the repo root:

```sh
uv sync --extra cuda          # RTX 20-series and newer (CUDA 13.0)
uv sync --extra legacy-cuda   # GTX 10-series / Pascal (CUDA 12.6)
uv sync --extra cpu           # no NVIDIA GPU, or macOS
```

Always give the same `--extra`. A plain `uv sync` uninstalls torch, because torch is in no default set. To use other CUDA versions, change the index URLs in `pyproject.toml` and run `uv lock`.

Check the install:

```sh
uv run python -c "import torch; print(torch.__version__, torch.cuda.is_available())"
```

## Run

1. Make a dataset. The notebooks read `data/datasets/run1/`:

   ```sh
   moon run datagen:generate
   ```

2. Open the notebooks:

   ```sh
   moon run trainer:lab
   ```

To use another dataset, change `DATASET` in the first code cell.
