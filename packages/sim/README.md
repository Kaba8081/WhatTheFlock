# WhatTheFlock-sim

The flock simulation (`@sheep/sim`). The web app and `apps/datagen` both import it, so a live round and a synthetic round follow the same rules.

```
src/params.ts   SIM_VERSION (re-exported from @sheep/protocol), DT and every movement constant
src/rng.ts      seeded RNG (mulberry32)
src/world.ts    World type and createWorld
src/dir.ts      the 8 directions and helpers
src/step.ts     step(world, intent, rng): one fixed tick
src/sim.ts      Sim: a World plus its RNG, for one round
test/           determinism, limits and golden-hash tests
```

## Use

```ts
import { Sim, DT } from "@sheep/sim";

const sim = new Sim(seed, nSheep, humanIdx); // values from round_start
const state = sim.step({ mx: 1, my: 0 }); // WASD as -1, 0, 1. Float32Array [n, 4] = x, y, vx, vy
```

`state` is the wire layout. Pass it to `makeState(tick, state)` from `@sheep/protocol`. Call `step` once per tick at `TICK_HZ`, never with a frame delta. Interpolation for rendering belongs in the web app.

## Rules

<!-- TODO: Refactor this section or completely remove it from here (There should be a separate documentation for behaviour) -->

- Same `seed`, `n`, `humanIdx` and intent sequence give the same states.
- Only `+ - * /` and `Math.sqrt` are used. Do not add `sin`, `cos`, `atan2` or `pow`: their last bit can differ between engines.
- Human and AI sheep have the same control. Each tick every sheep picks a `Dir`: one of 8 directions (`src/dir.ts`), or `[0, 0]` for stop. Human input is WASD (`intentDir`). AI sheep snap their boid steering to the nearest direction, with a hysteresis so they do not flicker, and stop when the steering is weaker than `STOP_BELOW` (`flockDir`). Each AI sheep also has its own wander direction that turns now and then (`nextWander`) and sometimes stops to graze for 0.5 to 3 s (`nextRest`), so the flock does not move in lockstep. AI sheep rethink their direction only every `DECIDE_TICKS` ticks, staggered per sheep, like a reaction time.
- Every sheep then passes through `move`: a direction means `SPEED`, stop means 0, and speed changes by at most `MAX_ACCEL * DT` per tick. There is no other speed. Add any new limit there. The direction switches at once: there is no turn rate.
- `flockDir` is exported so `apps/datagen` can drive the human slot with the exact AI rule.
- Intents are rounded to float32 inside `step`, so a replay from a logged `input_log` is exact.
- Increase `SIM_VERSION` on any change to rules or constants. Edit it in `packages/protocol/schema/constants.json` and run `moon run protocol:codegen`. The golden-hash test fails until you do, and until you update its two values.

## Test

From the repo root:

```sh
moon run sim:test sim:typecheck
```
