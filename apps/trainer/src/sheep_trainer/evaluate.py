"""Reports how good one or two models are in game terms, per bot or source."""

import argparse
from collections import defaultdict

import numpy as np
import torch
from sheep_ml.adapt import MatchAdapter
from sheep_ml.data import Episode, collate, load
from sheep_ml.features import features
from sheep_ml.game import simulate_game
from sheep_ml.model import Guesser, scores
from sheep_ml.model import load as load_model
from sheep_protocol import TICK_HZ

from .common import pick_device, repo_path
from .heuristics import heuristic_correct

REPORT_S = (5, 10, 20)
LEAK_SOURCE = "boid"


def model_logits(model: Guesser, episodes: list[Episode], device: torch.device, batch_size: int = 16) -> list[torch.Tensor]:
    out = []
    with torch.no_grad():
        for i in range(0, len(episodes), batch_size):
            batch = episodes[i : i + batch_size]
            states, _, _ = collate(batch)
            logits = model(features(states.to(device))).cpu()
            out += [logits[j, : len(e.states)] for j, e in enumerate(batch)]
    return out


def accuracy_at(correct: list[np.ndarray], seconds: float) -> float | None:
    """Share of rounds whose top guess was the human at this time. Rounds that ended earlier are left out."""
    tick = int(seconds * TICK_HZ) - 1
    hits = [c[tick] for c in correct if len(c) > tick]
    return float(np.mean(hits)) if hits else None


def win_rate(logits: list[torch.Tensor], episodes: list[Episode], every_ticks: int, max_guesses: int) -> float:
    wins = [simulate_game(lg, e.label, every_ticks, len(e.states), max_guesses)[0] for lg, e in zip(logits, episodes)]
    return float(np.mean(wins))


def curve(correct: list[np.ndarray]) -> np.ndarray:
    ticks = max(len(c) for c in correct)
    total = np.zeros(ticks)
    count = np.zeros(ticks)
    for c in correct:
        total[: len(c)] += c
        count[: len(c)] += 1
    return total / count


def fmt(values: list[float | None]) -> str:
    return "  ".join("  -  " if v is None else f"{v:.3f}" for v in values)


def report(
    names: list[str], logits: dict[str, list[torch.Tensor]], episodes: list[Episode], every_ticks: int, max_guesses: int
) -> dict:
    """Prints the table and returns the accuracy curves per source for the plot."""
    n_sheep = episodes[0].states.shape[1]
    print(f"accuracy at {', '.join(f'{s} s' for s in REPORT_S)}, offline win rate with {max_guesses} guesses, one every {every_ticks} ticks")
    print(f"chance is {1 / n_sheep:.3f}\n")

    curves: dict[str, dict[str, np.ndarray]] = {}
    for source in sorted({e.source for e in episodes}):
        rows = [i for i, e in enumerate(episodes) if e.source == source]
        group = [episodes[i] for i in rows]
        print(f"{source} ({len(rows)} rounds)")
        curves[source] = {}
        for name in names:
            group_logits = [logits[name][i] for i in rows]
            correct = [lg.argmax(-1).numpy() == e.label for lg, e in zip(group_logits, group)]
            acc = [accuracy_at(correct, s) for s in REPORT_S]
            print(f"  {name:<28} {fmt(acc)}   win {win_rate(group_logits, group, every_ticks, max_guesses):.3f}")
            curves[source][name] = curve(correct)
            last = next((a for a in reversed(acc) if a is not None), None)
            if source == LEAK_SOURCE and last is not None and last > 2 / n_sheep:
                print(f"  warning: {name} finds {LEAK_SOURCE} above 2/N, the data leaks the label")

        candidates = heuristic_correct(group)
        best = max(candidates, key=lambda k: accuracy_at(candidates[k], REPORT_S[-1]) or 0.0)
        print(f"  {'heuristic ' + best:<28} {fmt([accuracy_at(candidates[best], s) for s in REPORT_S])}\n")
        curves[source][f"heuristic {best}"] = curve(candidates[best])
    return curves


def dynamic_report(
    names: list[str], models: dict[str, Guesser], episodes: list[Episode], every_ticks: int, max_guesses: int
) -> None:
    """Plays each match round by round with the per match adapter, then compares it to the plain model."""
    matches: dict[str, list[Episode]] = defaultdict(list)
    for e in episodes:
        if e.source != LEAK_SOURCE:
            matches[e.match_id].append(e)

    for name in names:
        model = models[name].cpu()
        results: dict[int, dict[str, list]] = defaultdict(lambda: defaultdict(list))
        for rounds in matches.values():
            adapter = MatchAdapter(model.head)
            for k, e in enumerate(sorted(rounds, key=lambda r: r.round_no)):
                with torch.no_grad():
                    emb = model.encode(features(torch.from_numpy(e.states[None].copy())))[0][0]
                    for mode, head in (("pretrained", model.head), ("dynamic", adapter.head)):
                        logits = scores(head, emb)
                        results[k][f"{mode} correct"].append(logits.argmax(-1).numpy() == e.label)
                        results[k][f"{mode} win"].append(simulate_game(logits, e.label, every_ticks, len(e.states), max_guesses)[0])
                adapter.end_round(emb, e.label)

        print(f"dynamic vs pretrained for {name}, accuracy at {REPORT_S[1]} s and win rate per round number")
        for k in sorted(results):
            r = results[k]
            acc = [accuracy_at(r[f"{m} correct"], REPORT_S[1]) for m in ("pretrained", "dynamic")]
            wins = [float(np.mean(r[f"{m} win"])) for m in ("pretrained", "dynamic")]
            print(f"  round {k} ({len(r['dynamic win'])} matches)  acc {fmt(acc)}   win {fmt(wins)}")
        print()


def plot(curves: dict[str, dict[str, np.ndarray]], n_sheep: int, path: str) -> None:
    import matplotlib.pyplot as plt

    fig, axes = plt.subplots(1, len(curves), figsize=(4.4 * len(curves), 3.2), sharey=True, squeeze=False)
    for ax, (source, lines) in zip(axes[0], curves.items()):
        for name, values in lines.items():
            style = "k--" if name.startswith("heuristic") else "-"
            ax.plot(np.arange(1, len(values) + 1) / TICK_HZ, values, style, lw=1, label=name)
        ax.axhline(1 / n_sheep, color="0.4", ls=":", label="chance")
        ax.set(title=source, xlabel="seconds", ylim=(0, 1))
        ax.legend(fontsize=7)
    axes[0][0].set_ylabel("accuracy")
    fig.tight_layout()
    fig.savefig(repo_path(path))
    print(f"saved {repo_path(path)}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", action="append", required=True, help="model folder, give twice to compare")
    parser.add_argument("--data", nargs="+", required=True, help="dataset folders")
    parser.add_argument("--plot", help="write accuracy curves to this image")
    parser.add_argument("--dynamic", action="store_true", help="also run the per match adapter round by round")
    parser.add_argument("--guess-every-s", type=float, default=15.0, help="same as AI_GUESS_S on the server")
    parser.add_argument("--max-guesses", type=int, default=3, help="same as AI_MAX_GUESSES on the server")
    args = parser.parse_args()

    device = pick_device()
    models: dict[str, Guesser] = {}
    seen: set[str] = set()
    for folder in args.model:
        model, meta = load_model(repo_path(folder), str(device))
        models[folder] = model
        seen |= set(meta["train_matches"])

    episodes = [e for e in load([repo_path(d) for d in args.data]) if e.match_id not in seen]
    if not episodes:
        raise SystemExit("no rounds left that the models did not train on")
    every_ticks = max(1, round(args.guess_every_s * TICK_HZ))
    names = list(models)

    logits = {name: model_logits(models[name], episodes, device) for name in names}
    curves = report(names, logits, episodes, every_ticks, args.max_guesses)
    if args.dynamic:
        dynamic_report(names, models, episodes, every_ticks, args.max_guesses)
    if args.plot:
        plot(curves, episodes[0].states.shape[1], args.plot)


if __name__ == "__main__":
    main()
