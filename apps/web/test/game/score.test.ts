import { describe, expect, it } from "vitest";
import { addRound, NO_SCORE, tally } from "../../src/game/score";

describe("score", () => {
  it("a timeout is yours, a hit is the AI's, an abort is nobody's", () => {
    let s = NO_SCORE;
    for (const reason of ["timeout", "guess", "abort", "timeout"] as const) s = addRound(s, reason);
    expect(s).toEqual(["you", "ai", "you"]);
    expect(tally(s)).toEqual({ you: 2, ai: 1 });
  });

  it("never changes the score it was given", () => {
    addRound(NO_SCORE, "timeout");
    expect(NO_SCORE).toEqual([]);
  });
});
