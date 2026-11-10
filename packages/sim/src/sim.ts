import { type Rng, createRng } from "./rng";
import { type Intent, step } from "./step";
import { type World, createWorld } from "./world";

/**
 * One round: the world plus its RNG. The same `seed`, `n`, `humanIdx` and intent sequence
 * always give the same states. Use this from the browser and from datagen; both get the same rules.
 */
export class Sim {
  private world: World;
  private readonly rng: Rng;

  constructor(seed: number, n: number, humanIdx: number) {
    this.rng = createRng(seed);
    this.world = createWorld(n, humanIdx, this.rng);
  }

  get tick(): number {
    return this.world.tick;
  }

  get n(): number {
    return this.world.n;
  }

  /** Float32 [n, 4] = [x, y, vx, vy] per sheep. Replaced on every step, never mutated. */
  get state(): Float32Array {
    return this.world.sheep;
  }

  /** Advance one fixed tick. Returns the new state. */
  step(intent: Intent): Float32Array {
    this.world = step(this.world, intent, this.rng);
    return this.world.sheep;
  }
}
