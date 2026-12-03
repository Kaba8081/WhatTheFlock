import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  binToF32,
  decodeAny,
  decodeClient,
  decodeServer,
  encode,
  makeState,
  ProtocolError,
  stateArray,
} from "../src";
import { FIXTURES, SAMPLES } from "./samples";

describe("round-trip (TS -> TS)", () => {
  for (const [name, msg] of Object.entries(SAMPLES)) {
    it(name, () => expect(decodeAny(encode(msg))).toEqual(msg));
  }
});

describe("cross-language (Python-encoded fixtures)", () => {
  for (const [name, expected] of Object.entries(SAMPLES)) {
    const file = new URL(`py/${name}.msgpack`, FIXTURES);
    it.runIf(existsSync(file))(name, () => {
      // Node's Buffer is a Uint8Array subclass; wrap so bin fields compare as plain Uint8Array.
      expect(decodeAny(new Uint8Array(readFileSync(file)))).toEqual(expected);
    });
  }
});

describe("float32 bins", () => {
  it("state view has the right layout", () => {
    const sheep = new Float32Array([1, 2, 3, 4, 5, 6, 7, 8]);
    const back = decodeServer(encode(makeState(7, sheep)));
    if (back.type !== "state") throw new Error("wrong type");
    expect(Array.from(stateArray(back))).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("handles unaligned bin offsets", () => {
    const buf = new Uint8Array(9);
    buf.set(new Uint8Array(new Float32Array([1.5, -2]).buffer), 1);
    expect(Array.from(binToF32(buf.subarray(1)))).toEqual([1.5, -2]);
  });

  it("handles unaligned bin offsets in a Node Buffer, where slice() is a view", () => {
    const buf = Buffer.alloc(12);
    buf.set(new Uint8Array(new Float32Array([1.5, -2]).buffer), 1);
    expect(Array.from(binToF32(buf.subarray(1, 9)))).toEqual([1.5, -2]);
  });
});

describe("rejects bad input", () => {
  it("wrong bin length", () => {
    const bad = { ...SAMPLES.state, n_sheep: 4 } as typeof SAMPLES.state;
    expect(() => encode(bad)).toThrow(ProtocolError);
  });
  it("server-only type on client decoder", () => {
    expect(() => decodeClient(encode(SAMPLES.welcome))).toThrow(ProtocolError);
  });
  it("state array that is not a whole number of rows", () => {
    expect(() => makeState(1, new Float32Array(5))).toThrow(ProtocolError);
  });
  it("non-map frame", () => {
    expect(() => decodeAny(new Uint8Array([0x01]))).toThrow(ProtocolError);
  });
});
