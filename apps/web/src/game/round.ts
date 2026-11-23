import { INPUT_STRIDE, PROTOCOL_VERSION, type RoundUpload, STATE_STRIDE, TICK_HZ, f32ToBin } from "@sheep/protocol";
import { type Intent, SIM_VERSION, Sim } from "@sheep/sim";

/** The AI guesser strategies the player can pick. Not sent to the server yet: the protocol has no field for it. */
export const AI_GUESSER_MODES = ["random", "pretrained", "dynamic"] as const;
export type AiGuesserMode = (typeof AI_GUESSER_MODES)[number];

export interface RoundInfo {
  matchId: string;
  roundNo: number;
  seed: number;
  n: number;
  humanIdx: number;
  maxTicks: number;
}

/** `bot` value in the upload when the scripted Bot drove the human sheep for part or all of the round. */
export const BOT_ALL = "web-bot";
export const BOT_SOME = "web-bot-mixed";

/**
 * Records every tick of a round into preallocated buffers, in the layout of `RoundUpload`.
 *
 * Convention shared with apps/datagen (its `playRound`): `states[t]` is the state AFTER `step(inputs[t])`.
 * The spawn state is not stored; it follows from the seed. Break this and datagen rejects the round.
 */
export class RoundRecorder {
  readonly n: number;
  readonly maxTicks: number;
  private readonly states: Float32Array;
  private readonly inputs: Float32Array;
  private count = 0;

  constructor(n: number, maxTicks: number) {
    this.n = n;
    this.maxTicks = maxTicks;
    this.states = new Float32Array(maxTicks * n * STATE_STRIDE);
    this.inputs = new Float32Array(maxTicks * INPUT_STRIDE);
  }

  get ticks(): number {
    return this.count;
  }

  get full(): boolean {
    return this.count >= this.maxTicks;
  }

  /** `intent` exactly as passed to `step`, `after` the state that step returned. */
  record(intent: Intent, after: Float32Array): void {
    if (this.full) throw new RangeError(`round already has ${this.maxTicks} ticks`);
    if (after.length !== this.n * STATE_STRIDE) throw new RangeError(`state has ${after.length} floats, expected ${this.n * STATE_STRIDE}`);
    // Float32Array rounds like the sim's Math.fround, so a replay from this log is exact.
    this.inputs[this.count * INPUT_STRIDE] = intent.mx;
    this.inputs[this.count * INPUT_STRIDE + 1] = intent.my;
    this.states.set(after, this.count * this.n * STATE_STRIDE);
    this.count++;
  }

  /** Copies of the recorded part: states `[ticks, n, 4]`, inputs `[ticks, 2]`. */
  slices(): { states: Float32Array; inputs: Float32Array } {
    return {
      states: this.states.slice(0, this.count * this.n * STATE_STRIDE),
      inputs: this.inputs.slice(0, this.count * INPUT_STRIDE),
    };
  }
}

/**
 * One local round: the sim plus its recording. No Phaser here, so it runs in tests and could run in a worker.
 * Once the server hands out rounds, `seed` and `humanIdx` come from `round_start` instead of the browser.
 */
export class LocalRound {
  readonly info: RoundInfo;
  readonly sim: Sim;
  private readonly recorder: RoundRecorder;
  private ended = false;
  private botTicks = 0;

  constructor(info: RoundInfo) {
    this.info = info;
    this.sim = new Sim(info.seed, info.n, info.humanIdx);
    this.recorder = new RoundRecorder(info.n, info.maxTicks);
  }

  get tick(): number {
    return this.sim.tick;
  }

  get done(): boolean {
    return this.ended || this.recorder.full;
  }

  /** Advance one tick with the human's intent. `byBot` marks ticks driven by the scripted Bot. */
  step(intent: Intent, byBot = false): Float32Array {
    if (this.done) throw new Error("round is over");
    const after = this.sim.step(intent);
    this.recorder.record(intent, after);
    if (byBot) this.botTicks++;
    return after;
  }

  /** End before `maxTicks`, e.g. the player pressed the key. */
  end(): void {
    this.ended = true;
  }

  /** The round as a `RoundUpload`, or null if no tick was played (the schema needs n_ticks >= 1). */
  toUpload(): RoundUpload | null {
    const ticks = this.recorder.ticks;
    if (ticks === 0) return null;
    const { states, inputs } = this.recorder.slices();
    const { matchId, roundNo, seed, n, humanIdx } = this.info;
    return {
      type: "round_upload",
      protocol_version: PROTOCOL_VERSION,
      sim_version: SIM_VERSION,
      source: "live",
      // A bot-driven round is not human data. Tag it, so ingest/training can filter it out.
      bot: this.botTicks === 0 ? null : this.botTicks === ticks ? BOT_ALL : BOT_SOME,
      match_id: matchId,
      round_no: roundNo,
      seed,
      n_sheep: n,
      n_ticks: ticks,
      tick_hz: TICK_HZ,
      human_idx: humanIdx,
      states: f32ToBin(states),
      inputs: f32ToBin(inputs),
      guesses: [],
    };
  }
}

/** File name used for downloads, matching the planned server layout `data/uploads/live/<match_id>-r<round_no>.msgpack`. */
export function uploadFileName(u: Pick<RoundUpload, "match_id" | "round_no">): string {
  return `${u.match_id}-r${u.round_no}.msgpack`;
}
