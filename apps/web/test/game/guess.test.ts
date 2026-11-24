import { describe, expect, it } from "vitest";
import type { AiGuess } from "@sheep/protocol";
import { pickedSheep } from "../../src/game/guess";

describe("pickedSheep", () => {
  it("returns the index of the largest probability", () => {
    const probs = new Uint8Array(new Float32Array([0, 0, 1, 0]).buffer);
    const m: AiGuess = { type: "ai_guess", tick: 60, n_sheep: 4, probs, final: false };
    expect(pickedSheep(m)).toBe(2);
  });
});