import { describe, expect, it } from "vitest";
import { ARENA_H, ARENA_W, DT, MAX_ACCEL, SIM_VERSION, SPEED, Sim, type Intent } from "../src";

const N = 30;
const HUMAN = 7;

// Piecewise-constant input with no trig, so the test itself cannot differ between engines.
const DIRS: Intent[] = [{ mx: 1, my: 0 }, { mx: 0, my: 1 }, { mx: -1, my: 0.5 }, { mx: 0, my: 0 }, { mx: 0.3, my: -1 }];
const script = (tick: number): Intent => DIRS[Math.floor(tick / 40) % DIRS.length];

function run(sim: Sim, ticks: number, input: (t: number) => Intent = script): Float32Array[] {
  const states: Float32Array[] = [];
  for (let t = 0; t < ticks; t++) states.push(sim.step(input(t)));
  return states;
}

/** FNV-1a over the raw bytes of every state. Little-endian on every platform we run on. */
function hashStates(states: Float32Array[]): string {
  let h = 0x811c9dc5;
  for (const s of states) {
    for (const b of new Uint8Array(s.buffer, s.byteOffset, s.byteLength)) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

describe("determinism", () => {
  it("same seed and inputs give identical states", () => {
    const a = run(new Sim(42, N, HUMAN), 200);
    const b = run(new Sim(42, N, HUMAN), 200);
    expect(hashStates(a)).toBe(hashStates(b));
  });

  it("different seeds differ", () => {
    expect(hashStates(run(new Sim(1, N, HUMAN), 50))).not.toBe(hashStates(run(new Sim(2, N, HUMAN), 50)));
  });

  it("replaying inputs logged as float32 gives the same states", () => {
    const awkward = (t: number): Intent => ({ mx: Math.sqrt(t + 1) / 7 - 0.5, my: 1 / (t + 3) });
    const live = run(new Sim(9, N, HUMAN), 150, awkward);
    const log = Float32Array.from({ length: 150 * 2 }, (_, i) => {
      const v = awkward(Math.floor(i / 2));
      return i % 2 === 0 ? v.mx : v.my;
    });
    const replay = run(new Sim(9, N, HUMAN), 150, (t) => ({ mx: log[t * 2], my: log[t * 2 + 1] }));
    expect(hashStates(replay)).toBe(hashStates(live));
  });

  // If this fails you changed movement rules or constants. Bump SIM_VERSION, then update both values.
  it("matches the golden hash for SIM_VERSION", () => {
    const hash = hashStates(run(new Sim(12345, N, HUMAN), 400));
    expect({ version: SIM_VERSION, hash }).toEqual({ version: 3, hash: "bd85326a" });
  });
});

describe("movement limits", () => {
  // Reverses direction every tick, the hardest case for the acceleration limit.
  const jitter = (t: number): Intent => (t % 2 === 0 ? { mx: 1, my: 0 } : { mx: -1, my: 0 });

  it("every sheep, human included, moves in 8 directions within speed, acceleration and arena limits", () => {
    const sim = new Sim(3, N, HUMAN);
    let prev = sim.state;
    for (let t = 0; t < 400; t++) {
      const cur = sim.step(jitter(t));
      for (let i = 0; i < N; i++) {
        const [x, y, vx, vy] = cur.subarray(i * 4, i * 4 + 4);
        const [, , pvx, pvy] = prev.subarray(i * 4, i * 4 + 4);
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(ARENA_W);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(ARENA_H);

        const speed = Math.hypot(vx, vy);
        const pspeed = Math.hypot(pvx, pvy);
        expect(speed).toBeLessThanOrEqual(SPEED + 1e-3);

        // A wall zeroes the velocity component into it. That is a collision, not steering.
        const touching = x === 0 || x === ARENA_W || y === 0 || y === ARENA_H;
        if (!touching) expect(Math.abs(speed - pspeed)).toBeLessThanOrEqual(MAX_ACCEL * DT + 1e-3);

        // Direction is one of 8: along an axis or exactly diagonal.
        const ax = Math.abs(vx), ay = Math.abs(vy);
        expect(Math.min(ax, ay) < 1e-3 || Math.abs(ax - ay) < 1e-3).toBe(true);
      }
      prev = cur;
    }
  });

  // Human and AI sheep have the same control: go at SPEED or stop. Only the acceleration ramp lies between.
  it("every sheep at a steady speed is either stopped or at SPEED", () => {
    const atWall = (s: Float32Array, o: number) =>
      s[o] === 0 || s[o] === ARENA_W || s[o + 1] === 0 || s[o + 1] === ARENA_H;
    const sim = new Sim(5, N, HUMAN);
    let prev = sim.state;
    let steady = 0;
    for (let t = 0; t < 600; t++) {
      const cur = sim.step(script(t));
      for (let i = 0; i < N; i++) {
        const o = i * 4;
        if (atWall(prev, o) || atWall(cur, o)) continue; // a wall zeroes a component: a collision, not control
        const speed = Math.hypot(cur[o + 2], cur[o + 3]);
        if (Math.abs(speed - Math.hypot(prev[o + 2], prev[o + 3])) > 1e-3) continue; // ramping
        steady++;
        expect(Math.min(speed, Math.abs(speed - SPEED))).toBeLessThan(1e-3);
      }
      prev = cur;
    }
    expect(steady).toBeGreaterThan(N * 300); // grazing sheep ramp up and down more often
  });

  it("held keys move the human along that direction at top speed", () => {
    const right = new Sim(3, N, HUMAN);
    const diag = new Sim(3, N, HUMAN);
    for (let t = 0; t < 40; t++) {
      right.step({ mx: 1, my: 0 });
      diag.step({ mx: 1, my: 1 });
    }
    const r = right.state.subarray(HUMAN * 4 + 2, HUMAN * 4 + 4);
    const d = diag.state.subarray(HUMAN * 4 + 2, HUMAN * 4 + 4);
    expect(r[0]).toBeGreaterThan(0);
    expect(r[1]).toBe(0);
    expect(d[0]).toBeGreaterThan(0);
    expect(d[0]).toBeCloseTo(d[1], 3);
  });

  it("ignores non-finite input", () => {
    const sim = new Sim(3, N, HUMAN);
    sim.step({ mx: NaN, my: Infinity });
    expect(sim.state.every(Number.isFinite)).toBe(true);
  });
});

describe("flock behaviour", () => {
  it("keeps moving and stays together", () => {
    const sim = new Sim(77, N, HUMAN);
    const states = run(sim, 1200); // 60 s
    const last = states[states.length - 1];
    let speed = 0, cx = 0, cy = 0;
    for (let i = 0; i < N; i++) {
      speed += Math.hypot(last[i * 4 + 2], last[i * 4 + 3]);
      cx += last[i * 4];
      cy += last[i * 4 + 1];
    }
    cx /= N; cy /= N;
    let spread = 0;
    for (let i = 0; i < N; i++) spread += Math.hypot(last[i * 4] - cx, last[i * 4 + 1] - cy);
    expect(speed / N).toBeGreaterThan(10);
    expect(spread / N).toBeLessThan(ARENA_H / 2);
  });
});

describe("input validation", () => {
  it("rejects a bad sheep count or human index", () => {
    expect(() => new Sim(1, 1, 0)).toThrow(RangeError);
    expect(() => new Sim(1, 10, 10)).toThrow(RangeError);
  });
});
