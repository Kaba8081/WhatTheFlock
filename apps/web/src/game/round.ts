import {
  type AiGuess, type GuessRecord, INPUT_STRIDE, PROTOCOL_VERSION, type RoundEnd, type RoundStart, type RoundUpload,
  SIM_VERSION, STATE_STRIDE, f32ToBin,
} from "@sheep/protocol";
import type { Intent } from "@sheep/sim";

/** `bot` value in the upload when the scripted Bot drove the human sheep for part or all of the round. */
export const BOT_ALL = "web-bot";
export const BOT_SOME = "web-bot-mixed";

/**
 * Records every tick of one server round into preallocated buffers, in the layout of `RoundUpload`.
 * No Phaser here, so it runs in tests.
 *
 * Convention shared with apps/datagen (its `playRound`): `states[t]` is the state AFTER `step(inputs[t])`.
 * The spawn state is not stored; it follows from the seed. Break this and datagen rejects the round.
 * The live `state` stream differs: there, tick t carries the state BEFORE that step.
 */
export class RoundRecorder {
  private readonly round: RoundStart;
  private readonly states: Float32Array;
  private readonly inputs: Float32Array;
  private readonly byBot: Uint8Array;
  private readonly guesses: GuessRecord[] = [];
  private count = 0;

  constructor(round: RoundStart) {
    this.round = round;
    this.states = new Float32Array(round.max_ticks * round.n_sheep * STATE_STRIDE);
    this.inputs = new Float32Array(round.max_ticks * INPUT_STRIDE);
    this.byBot = new Uint8Array(round.max_ticks);
  }

  /** `intent` exactly as passed to `step`, `after` the state that step returned. `byBot`: the Bot drove this tick. */
  record(intent: Intent, after: Float32Array, byBot = false): void {
    const { max_ticks, n_sheep } = this.round;
    if (this.count >= max_ticks) throw new RangeError(`round already has ${max_ticks} ticks`);
    if (after.length !== n_sheep * STATE_STRIDE) {
      throw new RangeError(`state has ${after.length} floats, expected ${n_sheep * STATE_STRIDE}`);
    }
    // Float32Array rounds like the sim's Math.fround, so a replay from this log is exact.
    this.inputs[this.count * INPUT_STRIDE] = intent.mx;
    this.inputs[this.count * INPUT_STRIDE + 1] = intent.my;
    this.states.set(after, this.count * n_sheep * STATE_STRIDE);
    this.byBot[this.count] = byBot ? 1 : 0;
    this.count++;
  }

  /** Keeps the guesses only, belief updates have no pick. */
  recordGuess(m: AiGuess): void {
    if (m.pick != null) this.guesses.push({ tick: m.tick, sheep_idx: m.pick, by: "ai" });
  }

  /**
   * The round as a `RoundUpload`, cut to the server's `end_tick`: the client may have run a few ticks more
   * before `round_end` arrived. Null when no tick counts (the schema needs n_ticks >= 1).
   */
  toUpload(end: RoundEnd): RoundUpload | null {
    const { match_id, round_no, seed, n_sheep, tick_hz } = this.round;
    const ticks = Math.min(this.count, end.end_tick);
    if (ticks === 0) return null;
    const botTicks = this.byBot.subarray(0, ticks).reduce((a, b) => a + b, 0);
    return {
      type: "round_upload",
      protocol_version: PROTOCOL_VERSION,
      sim_version: SIM_VERSION,
      source: "live",
      // A bot-driven round is not human data. Tag it, so ingest/training can filter it out.
      bot: botTicks === 0 ? null : botTicks === ticks ? BOT_ALL : BOT_SOME,
      guesser_mode: this.round.guesser_mode,
      match_id,
      round_no,
      seed,
      n_sheep,
      n_ticks: ticks,
      tick_hz,
      human_idx: end.human_idx,
      states: f32ToBin(this.states.slice(0, ticks * n_sheep * STATE_STRIDE)),
      inputs: f32ToBin(this.inputs.slice(0, ticks * INPUT_STRIDE)),
      guesses: this.guesses.filter((g) => g.tick < ticks),
    };
  }
}

/** File name used for downloads, matching the planned server layout `data/uploads/live/<match_id>-r<round_no>.msgpack`. */
export function uploadFileName(u: Pick<RoundUpload, "match_id" | "round_no">): string {
  return `${u.match_id}-r${u.round_no}.msgpack`;
}
