# WhatTheFlock-datagen

Runs `@sheep/sim` headless and writes datasets of `.msgpack`files.

## Use

From `apps/datagen`:

```sh
bun run generate  # all bots -> <repo>/data/datasets/run1
bun run generate --matches 50 --out ../../data/datasets/flocker

# also copy saved live rounds
bun run generate --real ../../data/uploads/live
bun run generate --help
```

With moon: `moon run datagen:generate -- <options>`.

The defaults are 200 matches × 5 rounds, 30 sheep and 1200 ticks (60 s, the same as a server round). That is about 580 MB.

## Bots

<!-- TODO: Refactor / re-implement the bot types, those below are just for testing purposes. -->

| Bot       | Behaviour                                                                 |
| --------- | ------------------------------------------------------------------------- |
| `wander`  | Holds a random direction for 0.5–3 s, sometimes stops.                    |
| `seeker`  | Walks to random points in the arena.                                      |
| `flocker` | Tries to blend in: moves like its neighbours, pulled toward their centre. |
| `boid`    | The sim's own AI rule (`flockDir`), decided every tick.                   |

- The bots take turns, one bot per match. A match is one "player": its traits (reaction time, pause chance, flocker radius and cohesion) are drawn once and kept for all its rounds.
- `boid` cannot be told apart from the flock, by construction. Every guesser must score chance (`1 / n_sheep`) on it. Above chance means the label leaks. Never train on it.
- The same options always give the same files.

## Test

```sh
moon run datagen:test datagen:typecheck
```
