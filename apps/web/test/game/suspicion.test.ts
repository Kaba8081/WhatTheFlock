import { describe, expect, it } from "vitest";
import type { RoundEnd } from "@sheep/protocol";
import { learnSummary, nextHeadText, resultText, suspicionLevel, suspicionTint } from "../../src/game/suspicion";

const end = (reason: RoundEnd["reason"], end_tick: number): RoundEnd => ({
  type: "round_end", round_no: 0, end_tick, reason, human_idx: 1, human_guess: null, ai_guess: 1,
});

describe("suspicion", () => {
  it("is 0 for an average sheep and 1 from four times average", () => {
    expect(suspicionLevel(1 / 30, 30)).toBe(0);
    expect(suspicionLevel(0, 30)).toBe(0);
    expect(suspicionLevel(4 / 30, 30)).toBeCloseTo(1);
    expect(suspicionLevel(0.9, 30)).toBe(1);
  });

  it("tints from white to red", () => {
    expect(suspicionTint(0)).toBe(0xffffff);
    expect(suspicionTint(1)).toBe(0xff4a3d);
  });
});

describe("result text", () => {
  it("says when and on which guess the player was caught", () => {
    expect(resultText(end("guess", 600), 2, 3)).toEqual({
      title: "Caught!", detail: "The AI found you with guess 2 of 3, after 30.0 s.",
    });
    expect(resultText(end("timeout", 1200), 3, 3).title).toBe("You blended in!");
  });

  it("sums up how the dynamic AI changed its mind", () => {
    const base = new Float32Array([0.1, 0.1]);
    expect(learnSummary(base, new Float32Array([0.3, 0.3]))).toContain("3.0x more suspicious");
    expect(learnSummary(base, new Float32Array([0.1, 0.1]))).toContain("barely changed");
    expect(nextHeadText("base", -0.5)).toContain("falls back");
    expect(nextHeadText("adapter", null)).toContain("what it just learned");
  });
});
