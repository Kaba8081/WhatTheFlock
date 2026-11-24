import { INPUT_STRIDE } from "@sheep/protocol";
import type { Intent } from "@sheep/sim";

/** Ticks per `inputs` frame. */
export const INPUT_BATCH = 10;

export interface Sink {
  sendState(tick: number, sheep: Float32Array): void;
  sendInputs(startTick: number, moves: Float32Array): void;
}

/**
 * Feeds the server once per sim tick: a `state` frame every tick, an `inputs` frame every `batch` ticks.
 * The server rejects out-of-order ticks, so `push` must be called for ticks 0, 1, 2, ... exactly once each.
 */
export class RoundStream {
  private readonly buf: Float32Array;
  private readonly sink: Sink;
  private readonly maxTicks: number;
  private readonly batch: number;
  private startTick = 0;
  private filled = 0;

  constructor(
    sink: Sink,
    maxTicks: number,
    batch = INPUT_BATCH,
  ) {
    this.sink = sink;
    this.maxTicks = maxTicks;
    this.batch = batch;
    this.buf = new Float32Array(batch * INPUT_STRIDE);
  }

  push(tick: number, state: Float32Array, intent: Intent): void {
    this.buf[this.filled * INPUT_STRIDE] = intent.mx;
    this.buf[this.filled * INPUT_STRIDE + 1] = intent.my;
    this.filled++;

    // Flush before the state: the server wants all inputs in by the time the last state arrives.
    if (this.filled === this.batch || tick + 1 === this.maxTicks) this.flush();
    this.sink.sendState(tick, state);
  }

  private flush(): void {
    this.sink.sendInputs(this.startTick, this.buf.slice(0, this.filled * INPUT_STRIDE));
    this.startTick += this.filled;
    this.filled = 0;
  }
}