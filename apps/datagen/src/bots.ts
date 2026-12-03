import {
  ARENA_H, ARENA_W, DECIDE_TICKS, DIRS, type Dir, type Intent, type Rng, dirOf, flockDir, nearestDir, nextRest, nextWander,
} from "@sheep/sim";

/**
 * Bots have exactly the control a human has, nothing more.
 */
export type Bot = (s: Float32Array, n: number, me: number) => Dir;

export interface Traits {
  /** Ticks between decisions: reaction time and key-press rate. 3..12 ticks = 150..600 ms. */
  react: number;
  /** Chance per decision to stop instead. */
  pause: number;
  /** flocker: how far it looks for neighbours. */
  radius: number;
  /** flocker: pull toward the neighbours' centre, relative to matching their velocity. */
  cohesion: number;
}

const STOP: Dir = [0, 0];
const between = (rng: Rng, lo: number, hi: number) => lo + rng.next() * (hi - lo);

export function drawTraits(rng: Rng): Traits {
  return {
    react: 3 + Math.floor(rng.next() * 10),
    pause: between(rng, 0, 0.15),
    radius: between(rng, 120, 250),
    cohesion: between(rng, 0.2, 1),
  };
}

export const keys = ([mx, my]: Dir): Intent => ({ mx, my });

/** Tries to blend in: moves like its neighbours, pulled toward their centre. Human reaction time. */
function flocker(t: Traits, rng: Rng): Bot {
  let tick = 0;
  let dir = STOP;
  return (s, n, me) => {
    if (tick++ % t.react !== 0) return dir;
    const px = s[me * 4];
    const py = s[me * 4 + 1];
    let ox = 0, oy = 0, vx = 0, vy = 0, k = 0;
    for (let j = 0; j < n; j++) {
      if (j === me) continue;
      const dx = s[j * 4] - px;
      const dy = s[j * 4 + 1] - py;
      if (dx * dx + dy * dy > t.radius * t.radius) continue;
      ox += dx; oy += dy; vx += s[j * 4 + 2]; vy += s[j * 4 + 3]; k++;
    }
    if (k === 0) {
      // Lost: head for the whole flock.
      for (let j = 0; j < n; j++) { ox += s[j * 4] - px; oy += s[j * 4 + 1] - py; }
      dir = nearestDir(ox, oy);
      return dir;
    }
    const wx = vx / k + (t.cohesion * ox) / k;
    const wy = vy / k + (t.cohesion * oy) / k;
    dir = rng.next() < t.pause || wx * wx + wy * wy < 10 * 10 ? STOP : nearestDir(wx, wy);
    return dir;
  };
}

function neighbours(s: Float32Array, n: number, me: number, radius: number): number {
  let k = 0;
  for (let j = 0; j < n; j++) {
    if (j === me) continue;
    const dx = s[j * 4] - s[me * 4];
    const dy = s[j * 4 + 1] - s[me * 4 + 1];
    if (dx * dx + dy * dy <= radius * radius) k++;
  }
  return k;
}

export const BOTS = {
  /** Holds a random direction for 0.5..3 s, sometimes stops. */
  wander: (t: Traits, rng: Rng): Bot => {
    let left = 0;
    let dir = STOP;
    return () => {
      if (left-- > 0) return dir;
      left = Math.floor(between(rng, 10, 60));
      dir = rng.next() < t.pause ? STOP : DIRS[Math.floor(rng.next() * DIRS.length)];
      return dir;
    };
  },

  /** Walks to random points in the arena, re-aiming every `react` ticks. */
  seeker: (t: Traits, rng: Rng): Bot => {
    let tick = 0;
    let dir = STOP;
    let tx = 0;
    let ty = 0;
    const retarget = () => {
      tx = between(rng, 50, ARENA_W - 50);
      ty = between(rng, 50, ARENA_H - 50);
    };
    retarget();
    return (s, _n, me) => {
      if (tick++ % t.react !== 0) return dir;
      const dx = tx - s[me * 4];
      const dy = ty - s[me * 4 + 1];
      if (dx * dx + dy * dy < 40 * 40) retarget();
      dir = rng.next() < t.pause ? STOP : nearestDir(tx - s[me * 4], ty - s[me * 4 + 1]);
      return dir;
    };
  },

  flocker,

  /** Blends in like flocker, but now and then stands still longer than a grazing ai sheep (0.5..6 s). */
  grazer: (t: Traits, rng: Rng): Bot => {
    const follow = flocker(t, rng);
    let rest = 0;
    return (s, n, me) => {
      if (rest > 0) {
        rest--;
        return STOP;
      }
      if (rng.next() < 0.01) rest = Math.floor(between(rng, 10, 120));
      return rest > 0 ? STOP : follow(s, n, me);
    };
  },

  /** Stands still while the flock is around it, walks after the flock only once it is left alone. */
  camper: (t: Traits, rng: Rng): Bot => {
    const follow = flocker(t, rng);
    return (s, n, me) => (neighbours(s, n, me, t.radius) >= 3 ? STOP : follow(s, n, me));
  },

  /**
   * The sim's own AI rule, decided every tick, ignoring traits. It cannot be told apart from the flock
   * by construction, so a model must score chance (1 / n_sheep) on it. Use it as a leak detector, never
   * as training data.
   */
  boid: (_t: Traits, rng: Rng): Bot => {
    let rest = 0;
    let wander = Math.floor(rng.next() * DIRS.length);
    let tick = 0;
    return (s, n, me) => {
      // Same centroid, same order of summation and same draws as `step`.
      let cx = 0, cy = 0;
      for (let i = 0; i < n; i++) { cx += s[i * 4]; cy += s[i * 4 + 1]; }
      const noiseX = rng.next() * 2 - 1;
      const noiseY = rng.next() * 2 - 1;
      rest = nextRest(rest, rng.next());
      wander = nextWander(wander, rng.next());
      const decide = (tick++ + me) % DECIDE_TICKS === 0;
      const vx = s[me * 4 + 2], vy = s[me * 4 + 3];
      if (rest > 0) return STOP;
      if (!decide && (vx !== 0 || vy !== 0)) return dirOf(vx, vy);
      return flockDir(s, n, me, cx / n, cy / n, noiseX, noiseY, wander);
    };
  },
} satisfies Record<string, (t: Traits, rng: Rng) => Bot>;

export type BotName = keyof typeof BOTS;
