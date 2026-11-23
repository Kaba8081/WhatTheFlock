import { describe, expect, it } from "vitest";
import { ARENA_H, ARENA_W, Sim } from "@sheep/sim";
import { Bot } from "../src/game/bot";

const N = 30;
const HUMAN = 4;

function drive(seed: number, ticks: number): { intents: string; sim: Sim } {
  const sim = new Sim(seed, N, HUMAN);
  const bot = new Bot(seed ^ 0xb07);
  const intents: string[] = [];
  for (let t = 0; t < ticks; t++) {
    const intent = bot.intent(sim.tick, sim.state, HUMAN);
    intents.push(`${intent.mx},${intent.my}`);
    sim.step(intent);
  }
  return { intents: intents.join(" "), sim };
}

describe("Bot", () => {
  it("is deterministic for a seed", () => {
    expect(drive(11, 600).intents).toBe(drive(11, 600).intents);
    expect(drive(11, 600).intents).not.toBe(drive(12, 600).intents);
  });

  it("only emits WASD-style intents", () => {
    for (const pair of drive(5, 600).intents.split(" ")) {
      const [mx, my] = pair.split(",").map(Number);
      expect([-1, 0, 1]).toContain(mx);
      expect([-1, 0, 1]).toContain(my);
    }
  });

  it("does not hug the walls", () => {
    const sim = new Sim(3, N, HUMAN);
    const bot = new Bot(99);
    let atWall = 0;
    const ticks = 2400; // 2 minutes
    for (let t = 0; t < ticks; t++) {
      sim.step(bot.intent(sim.tick, sim.state, HUMAN));
      const x = sim.state[HUMAN * 4], y = sim.state[HUMAN * 4 + 1];
      if (x <= 0 || x >= ARENA_W || y <= 0 || y >= ARENA_H) atWall++;
    }
    expect(atWall / ticks).toBeLessThan(0.05);
  });

  it("keeps each direction for at least minHold ticks when away from walls", () => {
    const bot = new Bot(1, { minHold: 10, maxHold: 10, wallMargin: 0 });
    const centre = new Float32Array(N * 4).fill(0);
    centre[HUMAN * 4] = ARENA_W / 2;
    centre[HUMAN * 4 + 1] = ARENA_H / 2;
    const first = bot.intent(0, centre, HUMAN);
    for (let t = 1; t < 10; t++) expect(bot.intent(t, centre, HUMAN)).toBe(first);
  });
});
