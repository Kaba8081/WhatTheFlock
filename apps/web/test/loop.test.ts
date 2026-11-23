import { describe, expect, it } from "vitest";
import { FixedLoop, interpolate } from "../src/game/loop";

describe("FixedLoop", () => {
  it("steps exactly once per 50 ms regardless of how frames are sliced", () => {
    const frames = [16.7, 16.6, 16.7, 33.3, 8, 120, 7.9, 41, 0, 16.7];
    const total = frames.reduce((a, b) => a + b, 0);
    const loop = new FixedLoop(50);
    let steps = 0;
    for (const f of frames) loop.advance(f, () => steps++);
    expect(steps).toBe(Math.floor(total / 50));
  });

  it("returns alpha in [0, 1) as the leftover fraction of a step", () => {
    const loop = new FixedLoop(50);
    expect(loop.advance(20, () => {})).toBeCloseTo(0.4);
    expect(loop.advance(40, () => {})).toBeCloseTo(0.2); // 60 ms: one step, 10 ms left
  });

  it("drops time beyond maxFrameMs instead of catching up", () => {
    const loop = new FixedLoop(50, 250);
    let steps = 0;
    loop.advance(10_000, () => steps++);
    expect(steps).toBe(5);
  });

  it("ignores negative and NaN deltas", () => {
    const loop = new FixedLoop(50);
    let steps = 0;
    loop.advance(-100, () => steps++);
    loop.advance(NaN, () => steps++);
    expect(steps).toBe(0);
    expect(loop.advance(0, () => {})).toBe(0);
  });

  it("rejects a non-positive step", () => {
    expect(() => new FixedLoop(0)).toThrow(RangeError);
  });
});

describe("interpolate", () => {
  it("blends between the two states", () => {
    const out = new Float32Array(2);
    interpolate(Float32Array.of(0, 10), Float32Array.of(10, 20), 0.25, out);
    expect(Array.from(out)).toEqual([2.5, 12.5]);
  });
});
