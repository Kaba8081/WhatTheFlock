import { describe, expect, it } from "vitest";
import { RoundStream } from "../../src/net/stream";

function recorder() {
  const calls: string[] = [];
  const moves: number[][] = [];
  const sink = {
    sendState: (tick: number) => void calls.push(`state ${tick}`),
    sendInputs: (start: number, m: Float32Array) => {
      calls.push(`inputs ${start}+${m.length / 2}`);
      moves.push(Array.from(m));
    },
  };
  return { calls, moves, sink };
}

const NO_MOVE = { mx: 0, my: 0 };

describe("RoundStream", () => {
  it("sends a state every tick and flushes inputs before the state that closes a batch", () => {
    const { calls, sink } = recorder();
    const s = new RoundStream(sink, 4, 2);
    for (let t = 0; t < 4; t++) s.push(t, new Float32Array(8), NO_MOVE);
    expect(calls).toEqual(["state 0", "inputs 0+2", "state 1", "state 2", "inputs 2+2", "state 3"]);
  });

  it("flushes a short last batch at max_ticks", () => {
    const { calls, sink } = recorder();
    const s = new RoundStream(sink, 3, 2);
    for (let t = 0; t < 3; t++) s.push(t, new Float32Array(8), NO_MOVE);
    expect(calls).toEqual(["state 0", "inputs 0+2", "state 1", "inputs 2+1", "state 2"]);
  });

  it("packs mx, my per tick in order", () => {
    const { moves, sink } = recorder();
    const s = new RoundStream(sink, 2, 2);
    s.push(0, new Float32Array(8), { mx: 1, my: 0 });
    s.push(1, new Float32Array(8), { mx: 0, my: -1 });
    expect(moves).toEqual([[1, 0, 0, -1]]);
  });
});