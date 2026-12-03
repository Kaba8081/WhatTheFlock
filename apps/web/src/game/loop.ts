/**
 * Fixed-timestep accumulator. The simulation only ever advances by exactly `stepMs`; real frame time
 * just decides how many steps run this frame. Rendering then blends the last two states with `alpha`.
 *
 * Never pass a frame delta to the sim itself (SPEC §6): the model would learn the player's refresh rate.
 */
export class FixedLoop {
  private acc = 0;
  readonly stepMs: number;
  /** Real time beyond this per frame is dropped (tab in background, debugger pause), not caught up. */
  readonly maxFrameMs: number;

  constructor(stepMs: number, maxFrameMs = 250) {
    if (!(stepMs > 0)) throw new RangeError(`stepMs must be > 0, got ${stepMs}`);
    this.stepMs = stepMs;
    this.maxFrameMs = maxFrameMs;
  }

  /** Feed the real time since the last frame. Calls `step` zero or more times. Returns alpha in [0, 1). */
  advance(frameMs: number, step: () => void): number {
    this.acc += frameMs > 0 ? Math.min(frameMs, this.maxFrameMs) : 0;
    while (this.acc >= this.stepMs) {
      step();
      this.acc -= this.stepMs;
    }
    return this.acc / this.stepMs;
  }

  reset(): void {
    this.acc = 0;
  }
}

/** Linear blend of two states for drawing: `out = prev + (curr - prev) * alpha`. Returns `out`. */
export function interpolate(prev: Float32Array, curr: Float32Array, alpha: number, out: Float32Array): Float32Array {
  for (let i = 0; i < curr.length; i++) out[i] = prev[i] + (curr[i] - prev[i]) * alpha;
  return out;
}
