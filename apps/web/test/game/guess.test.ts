import { describe, expect, it } from "vitest";
import { mostLikely } from "../../src/game/guess";

describe("mostLikely", () => {
  it("returns the index of the largest probability", () => {
    expect(mostLikely(new Float32Array([0, 0.2, 0.7, 0.1]))).toBe(2);
  });
});
