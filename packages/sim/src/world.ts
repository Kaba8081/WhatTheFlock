import { STATE_STRIDE } from "@sheep/protocol";
import { ARENA_H, ARENA_W, MAX_SHEEP, MIN_SHEEP, SPAWN_H, SPAWN_W, SPEED } from "./params";
import type { Rng } from "./rng";
import { DIRS, unitDir } from "./dir";

export interface World {
  readonly tick: number;
  readonly n: number;
  readonly humanIdx: number;
  /** Float32 [n * STATE_STRIDE], row-major [sheep][x, y, vx, vy]. The exact wire layout. */
  readonly sheep: Float32Array;
}

export function createWorld(n: number, humanIdx: number, rng: Rng): World {
  if (!Number.isInteger(n) || n < MIN_SHEEP || n > MAX_SHEEP) throw new RangeError(`n out of range: ${n}`);
  if (!Number.isInteger(humanIdx) || humanIdx < 0 || humanIdx >= n) throw new RangeError(`humanIdx out of range: ${humanIdx}`);

  const sheep = new Float32Array(n * STATE_STRIDE);
  for (let i = 0; i < n; i++) {
    const o = i * STATE_STRIDE;
    sheep[o] = ARENA_W / 2 + (rng.next() - 0.5) * SPAWN_W;
    sheep[o + 1] = ARENA_H / 2 + (rng.next() - 0.5) * SPAWN_H;
    // Same start for every sheep: SPEED in a random one of the 8 directions.
    const [dx, dy] = unitDir(DIRS[Math.floor(rng.next() * DIRS.length)]);
    sheep[o + 2] = dx * SPEED;
    sheep[o + 3] = dy * SPEED;
  }
  return { tick: 0, n, humanIdx, sheep };
}
