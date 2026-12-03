import { describe, expect, it } from "vitest";
import {
  type AiGuess, INPUT_STRIDE, type RoundEnd, type RoundStart, STATE_STRIDE, TICK_HZ, decodeAny, encode, f32ToBin,
  uploadInputs, uploadStates,
} from "@sheep/protocol";
import { type Intent, SIM_VERSION, Sim } from "@sheep/sim";
import { Bot } from "../src/game/bot";
import { BOT_ALL, BOT_SOME, RoundRecorder, uploadFileName } from "../src/game/round";

const N = 30;
const HUMAN = 11;
const START: RoundStart = {
  type: "round_start", match_id: "abc123", round_no: 3, seed: 0xc0ffee, n_sheep: N, tick_hz: TICK_HZ, max_ticks: 400,
  guesser_mode: "pretrained", human_idx: HUMAN,
};

const endAt = (end_tick: number, reason: RoundEnd["reason"] = "timeout"): RoundEnd => ({
  type: "round_end", round_no: 3, end_tick, reason, human_idx: HUMAN, human_guess: null, ai_guess: null,
});

const guess = (tick: number, idx: number): AiGuess => {
  const probs = new Float32Array(N);
  probs[idx] = 1;
  return { type: "ai_guess", tick, n_sheep: N, probs: f32ToBin(probs), final: false, pick: idx };
};

/** Plays `ticks` ticks of keyboard-like intents, with the Bot from tick `botFrom` on. */
function play(ticks: number, botFrom = Infinity): RoundRecorder {
  const sim = new Sim(START.seed, N, HUMAN);
  const rec = new RoundRecorder(START);
  const bot = new Bot(7);
  const keys: Intent[] = [{ mx: 1, my: 0 }, { mx: 1, my: 1 }, { mx: 0, my: 0 }, { mx: -1, my: 0 }, { mx: 0, my: -1 }];
  for (let t = 0; t < ticks; t++) {
    const byBot = t >= botFrom;
    const intent = byBot ? bot.intent(sim.tick, sim.state, HUMAN) : keys[Math.floor(t / 25) % keys.length];
    rec.record(intent, sim.step(intent), byBot);
  }
  return rec;
}

/**
 * The same check apps/datagen runs on `--real` rounds (its `liveProblem`): right type, source, versions,
 * and a replay of seed + logged inputs that reproduces the recorded states byte for byte.
 * Kept here so apps/web never imports apps/datagen (SPEC §5).
 */
function datagenProblem(bytes: Uint8Array): string | null {
  const msg = decodeAny(bytes);
  if (msg.type !== "round_upload") return `type ${msg.type}`;
  if (msg.source !== "live") return `source ${msg.source}`;
  if (msg.sim_version !== SIM_VERSION) return `sim_version ${msg.sim_version}`;
  if (msg.tick_hz !== TICK_HZ) return `tick_hz ${msg.tick_hz}`;
  const logged = uploadInputs(msg);
  const sim = new Sim(msg.seed, msg.n_sheep, msg.human_idx);
  const replayed = new Float32Array(msg.n_ticks * msg.n_sheep * STATE_STRIDE);
  for (let t = 0; t < msg.n_ticks; t++) {
    replayed.set(sim.step({ mx: logged[t * INPUT_STRIDE], my: logged[t * INPUT_STRIDE + 1] }), t * msg.n_sheep * STATE_STRIDE);
  }
  const a = f32ToBin(replayed), b = msg.states;
  if (a.length !== b.length) return `length ${a.length} vs ${b.length}`;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return `first different byte at ${i}`;
  return null;
}

describe("RoundRecorder", () => {
  it("replays byte for byte, as apps/datagen requires", () => {
    expect(datagenProblem(encode(play(400).toUpload(endAt(400))!))).toBeNull();
  });

  it("cuts ticks played after the server ended the round, and still replays", () => {
    const u = play(234, 120).toUpload(endAt(230, "guess"))!;
    expect(u.n_ticks).toBe(230);
    expect(datagenProblem(encode(u))).toBeNull();
  });

  it("fills the header from round_start and round_end", () => {
    const u = play(50).toUpload(endAt(50))!;
    expect(u).toMatchObject({
      type: "round_upload", source: "live", sim_version: SIM_VERSION, tick_hz: TICK_HZ, bot: null,
      match_id: "abc123", round_no: 3, seed: 0xc0ffee, n_sheep: N, n_ticks: 50, human_idx: HUMAN, guesses: [],
    });
    expect(uploadFileName(u)).toBe("abc123-r3.msgpack");
  });

  it("stores the state after each step, not the spawn state", () => {
    const after = new Sim(START.seed, N, HUMAN).step({ mx: 1, my: 0 });
    const states = uploadStates(play(1).toUpload(endAt(1))!);
    expect(Array.from(states)).toEqual(Array.from(after));
  });

  it("keeps the AI's guesses inside the round", () => {
    const rec = play(60);
    rec.recordGuess(guess(20, 4));
    rec.recordGuess({ ...guess(30, 7), pick: null }); // a belief update, not a guess
    rec.recordGuess(guess(40, HUMAN));
    const all = [{ tick: 20, sheep_idx: 4, by: "ai" }, { tick: 40, sheep_idx: HUMAN, by: "ai" }];
    expect(rec.toUpload(endAt(41, "guess"))!.guesses).toEqual(all);
    expect(rec.toUpload(endAt(30))!.guesses).toEqual(all.slice(0, 1));
  });

  it("tags bot-driven rounds, counting only ticks inside the round", () => {
    expect(play(60, 0).toUpload(endAt(60))!.bot).toBe(BOT_ALL);
    expect(play(60, 30).toUpload(endAt(60))!.bot).toBe(BOT_SOME);
    expect(play(60, 30).toUpload(endAt(30))!.bot).toBeNull();
  });

  it("refuses ticks past max_ticks and states of the wrong size", () => {
    const rec = play(400);
    expect(() => rec.record({ mx: 0, my: 0 }, new Float32Array(N * STATE_STRIDE))).toThrow(RangeError);
    expect(() => new RoundRecorder(START).record({ mx: 0, my: 0 }, new Float32Array(5))).toThrow(RangeError);
  });

  it("has nothing to upload without a tick", () => {
    expect(new RoundRecorder(START).toUpload(endAt(0))).toBeNull();
  });
});
