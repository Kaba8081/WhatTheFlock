import { type RoundUpload, decodeAny, encode, uploadInputs } from "@sheep/protocol";
import { createRng } from "@sheep/sim";
import { describe, expect, it } from "vitest";
import { BOTS, type BotName, drawTraits, keys } from "../src/bots";
import { liveProblem, makeUpload, playRound } from "../src/round";

const N = 12;
const T = 200;
const HUMAN = 3;

function round(bot: BotName, seed = 7): RoundUpload {
  const drive = BOTS[bot](drawTraits(createRng(seed)), createRng(seed + 1));
  const { states, inputs } = playRound(seed, N, HUMAN, T, (s) => keys(drive(s, N, HUMAN)));
  return makeUpload({ match_id: "m", round_no: 0, seed, human_idx: HUMAN, bot }, N, T, states, inputs);
}

describe("datagen", () => {
  it.each(Object.keys(BOTS) as BotName[])("%s: round survives encode/decode, uses WASD only, replays exactly", (bot) => {
    const u = decodeAny(encode(round(bot))) as RoundUpload;
    expect(u.bot).toBe(bot);
    expect(uploadInputs(u).every((v) => v === -1 || v === 0 || v === 1)).toBe(true);
    expect(liveProblem({ ...u, source: "live" })).toBeNull();
  });

  it.each(["grazer", "camper"] as BotName[])("%s: stands still for long stretches, unlike the other bots", (bot) => {
    const inputs = uploadInputs(round(bot));
    let still = 0;
    let longest = 0;
    for (let t = 0; t < T; t++) {
      still = inputs[t * 2] === 0 && inputs[t * 2 + 1] === 0 ? still + 1 : 0;
      longest = Math.max(longest, still);
    }
    expect(longest).toBeGreaterThanOrEqual(10);
  });

  it("rejects saved rounds that are not live or do not replay", () => {
    const u = round("wander");
    const live = { ...u, source: "live" as const };
    const tampered = { ...live, states: live.states.slice() };
    tampered.states[100] ^= 1;
    expect(liveProblem(tampered)).toMatch(/does not reproduce/);
    expect(liveProblem({ ...live, sim_version: live.sim_version + 1 })).toMatch(/sim_version/);
    expect(liveProblem(u)).toMatch(/not live/);
  });
});
