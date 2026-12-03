import { STATE_STRIDE } from "@sheep/protocol";
import { ARENA_H, ARENA_W, createRng, type Intent, type Rng } from "@sheep/sim";
import type { IntentSource } from "./input";

export interface BotOptions {
  /** Shortest time a direction is held, in ticks. */
  minHold?: number;
  /** Longest time a direction is held, in ticks. */
  maxHold?: number;
  /** Chance that a new choice is "stand still". */
  stopChance?: number;
  /** Closer than this to a wall, the bot turns away from it. */
  wallMargin?: number;
}

const STOP: Intent = { mx: 0, my: 0 };
const MOVES: readonly Intent[] = [
  { mx: 1, my: 0 }, { mx: 1, my: 1 }, { mx: 0, my: 1 }, { mx: -1, my: 1 },
  { mx: -1, my: 0 }, { mx: -1, my: -1 }, { mx: 0, my: -1 }, { mx: 1, my: -1 },
];

/**
 * A scripted stand-in for the human: it holds a random direction (or stands still) for a while, then
 * picks again, and turns away from walls. It goes through the same `Intent` as the keyboard, so the sim
 * cannot tell them apart.
 *
 * Deterministic for a given seed. It has its own RNG, separate from the sim's, so switching between
 * bot and player never changes how the rest of the flock moves.
 */
export class Bot implements IntentSource {
  readonly name = "bot";
  private readonly rng: Rng;
  private readonly minHold: number;
  private readonly maxHold: number;
  private readonly stopChance: number;
  private readonly wallMargin: number;
  private current: Intent = STOP;
  private holdUntil = -1;

  constructor(seed: number, opts: BotOptions = {}) {
    this.rng = createRng(seed);
    this.minHold = opts.minHold ?? 20;
    this.maxHold = opts.maxHold ?? 80;
    this.stopChance = opts.stopChance ?? 0.15;
    this.wallMargin = opts.wallMargin ?? 60;
    if (this.minHold < 1 || this.maxHold < this.minHold) throw new RangeError("need 1 <= minHold <= maxHold");
  }

  intent(tick: number, state: Float32Array, idx: number): Intent {
    const x = state[idx * STATE_STRIDE];
    const y = state[idx * STATE_STRIDE + 1];
    const m = this.wallMargin;
    const awayX = x < m ? 1 : x > ARENA_W - m ? -1 : 0;
    const awayY = y < m ? 1 : y > ARENA_H - m ? -1 : 0;

    const { mx, my } = this.current;
    const intoWall = mx * awayX < 0 || my * awayY < 0;
    const idleAtWall = mx === 0 && my === 0 && (awayX !== 0 || awayY !== 0);

    // Heading into (or idling at) a nearby wall: keep the free axis, point the blocked one away.
    if (intoWall || idleAtWall) {
      this.current = { mx: awayX !== 0 ? awayX : mx, my: awayY !== 0 ? awayY : my };
      this.holdUntil = tick + this.minHold;
    } else if (tick >= this.holdUntil) {
      this.current = this.rng.next() < this.stopChance ? STOP : MOVES[Math.floor(this.rng.next() * MOVES.length)];
      this.holdUntil = tick + this.minHold + Math.floor(this.rng.next() * (this.maxHold - this.minHold + 1));
    }
    return this.current;
  }
}
