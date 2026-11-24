import { describe, expect, it } from "vitest";
import { GuesserSelection } from "../../src/game/guesserChoice";

function memory(initial?: string) {
  const data = new Map<string, string>(initial === undefined ? [] : [["guesserChoice", initial]]);
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

describe("GuesserSelection", () => {
  it("cycles through every type and back", () => {
    const s = new GuesserSelection(memory());
    const seen = [s.current];
    for (let i = 0; i < 3; i++) {
      s.next();
      seen.push(s.current);
    }
    expect(seen).toEqual(["random", "pretrained", "dynamic", "random"]);
  });

  it("remembers the choice", () => {
    const store = memory();
    new GuesserSelection(store).set("dynamic");
    expect(new GuesserSelection(store).current).toBe("dynamic");
  });

  it("ignores an unknown saved value", () => {
    expect(new GuesserSelection(memory("nope")).current).toBe("random");
  });

  it("works without storage, or when storage throws", () => {
    const fail = () => { throw new Error("blocked"); };
    for (const store of [null, { getItem: fail, setItem: fail }]) {
      const s = new GuesserSelection(store);
      s.set("pretrained");
      expect(s.current).toBe("pretrained");
    }
  });
});
