import { describe, expect, it } from "vitest";
import {
  INPUT_STRIDE, type RoundUpload, STATE_STRIDE, TICK_HZ, decodeAny, encode, f32ToBin, uploadInputs, uploadStates,
} from "@sheep/protocol";
import { type Intent, SIM_VERSION, Sim } from "@sheep/sim";
import { Bot } from "../src/game/bot";
import { BOT_ALL, BOT_SOME, LocalRound, RoundRecorder, type RoundInfo, uploadFileName } from "../src/game/round";

const INFO: RoundInfo = { matchId: "web-test", roundNo: 3, seed: 0xc0ffee, n: 30, humanIdx: 11, maxTicks: 400 };

/** Plays `ticks` ticks with a mix of keyboard-like intents and the Bot, like a real session. */
function play(info: RoundInfo, ticks: number, botFrom = Infinity): LocalRound {
  const round = new LocalRound(info);
  const bot = new Bot(7);
  const keys: Intent[] = [{ mx: 1, my: 0 }, { mx: 1, my: 1 }, { mx: 0, my: 0 }, { mx: -1, my: 0 }, { mx: 0, my: -1 }];
  for (let t = 0; t < ticks; t++) {
    const byBot = t >= botFrom;
    const intent = byBot ? bot.intent(round.tick, round.sim.state, info.humanIdx) : keys[Math.floor(t / 25) % keys.length];
    round.step(intent, byBot);
  }
  return round;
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

describe("LocalRound upload", () => {
  it("replays byte for byte, as apps/datagen requires", () => {
    const upload = play(INFO, 400).toUpload()!;
    expect(datagenProblem(encode(upload))).toBeNull();
  });

  it("still replays when the round was ended early and the bot drove part of it", () => {
    const round = play(INFO, 230, 120);
    round.end();
    expect(round.done).toBe(true);
    const upload = round.toUpload()!;
    expect(upload.n_ticks).toBe(230);
    expect(datagenProblem(encode(upload))).toBeNull();
  });

  it("fills the header from the round", () => {
    const u = play(INFO, 50).toUpload()!;
    expect(u).toMatchObject<Partial<RoundUpload>>({
      type: "round_upload", source: "live", sim_version: SIM_VERSION, tick_hz: TICK_HZ, bot: null,
      match_id: "web-test", round_no: 3, seed: 0xc0ffee, n_sheep: 30, n_ticks: 50, human_idx: 11, guesses: [],
    });
    expect(uploadFileName(u)).toBe("web-test-r3.msgpack");
  });

  it("stores the state after each step, not the spawn state", () => {
    const round = new LocalRound(INFO);
    const after = round.step({ mx: 1, my: 0 });
    const states = uploadStates(round.toUpload()!);
    expect(Array.from(states.subarray(0, INFO.n * STATE_STRIDE))).toEqual(Array.from(after));
  });

  it("tags bot-driven rounds", () => {
    expect(play(INFO, 60, 0).toUpload()!.bot).toBe(BOT_ALL);
    expect(play(INFO, 60, 30).toUpload()!.bot).toBe(BOT_SOME);
  });

  it("ends at maxTicks and refuses more steps", () => {
    const round = play({ ...INFO, maxTicks: 20 }, 20);
    expect(round.done).toBe(true);
    expect(() => round.step({ mx: 0, my: 0 })).toThrow();
  });

  it("has nothing to upload before the first tick", () => {
    expect(new LocalRound(INFO).toUpload()).toBeNull();
  });
});

describe("RoundRecorder", () => {
  it("rejects a state of the wrong size", () => {
    expect(() => new RoundRecorder(3, 10).record({ mx: 0, my: 0 }, new Float32Array(5))).toThrow(RangeError);
  });
});
