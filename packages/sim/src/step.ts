import { STATE_STRIDE } from "@sheep/protocol";
import { DIRS, type Dir, dirOf, nearestDir, unitDir } from "./dir";
import {
  ARENA_H, ARENA_W, DT, EPS_SPEED, DECIDE_TICKS, GRAZE_MAX, GRAZE_MIN, GRAZE_START, KEEP_COS, MAX_ACCEL, PERCEPTION_RADIUS, SEPARATION_RADIUS, SPEED,
  STOP_BELOW, WALL_MARGIN, W_ALIGNMENT, W_COHESION, W_HEADING, W_NOISE, W_SEPARATION, W_WALL, W_WANDER, WANDER_TURN,
} from "./params";
import type { Rng } from "./rng";
import type { World } from "./world";

/** Human input: WASD as -1, 0 or 1 per axis (mx: A/D, my: W/S). Same layout as INPUT_FIELDS. */
export interface Intent {
  mx: number;
  my: number;
}

/**
 * One fixed tick. Only + - * / and Math.sqrt are used: they are exactly specified, so the result is
 * identical in every browser and in Node. Sheep are visited in index order for the same reason.
 *
 * Every sheep, the human one included, picks a `Dir`: one of 8 directions, or [0, 0] for stop. Then it
 * goes through `move`, which sets the speed. The human differs only in where the `Dir` comes from.
 */
export function step(world: World, intent: Intent, rng: Rng): World {
  const { n, humanIdx, sheep } = world;
  const next = new Float32Array(sheep.length);
  const rest = new Uint16Array(n);
  const wander = new Uint8Array(n);

  let cx = 0;
  let cy = 0;
  for (let i = 0; i < n; i++) {
    cx += sheep[i * STATE_STRIDE];
    cy += sheep[i * STATE_STRIDE + 1];
  }
  cx /= n;
  cy /= n;

  for (let i = 0; i < n; i++) {
    const o = i * STATE_STRIDE;
    // Drawn for every sheep so the RNG stream does not depend on which one is human.
    const noiseX = rng.next() * 2 - 1;
    const noiseY = rng.next() * 2 - 1;
    rest[i] = nextRest(world.rest[i], rng.next());
    wander[i] = nextWander(world.wander[i], rng.next());

    let dir: Dir;
    if (i === humanIdx) dir = intentDir(intent);
    else if (rest[i] > 0) dir = [0, 0];
    else if ((world.tick + i) % DECIDE_TICKS !== 0 && (sheep[o + 2] !== 0 || sheep[o + 3] !== 0)) dir = dirOf(sheep[o + 2], sheep[o + 3]);
    else dir = flockDir(sheep, n, i, cx, cy, noiseX, noiseY, wander[i]);
    let [vx, vy] = move(sheep[o + 2], sheep[o + 3], dir);

    let x = sheep[o] + vx * DT;
    let y = sheep[o + 1] + vy * DT;
    if (x < 0) { x = 0; if (vx < 0) vx = 0; }
    else if (x > ARENA_W) { x = ARENA_W; if (vx > 0) vx = 0; }
    if (y < 0) { y = 0; if (vy < 0) vy = 0; }
    else if (y > ARENA_H) { y = ARENA_H; if (vy > 0) vy = 0; }

    next[o] = x;
    next[o + 1] = y;
    next[o + 2] = vx;
    next[o + 3] = vy;
  }
  return { tick: world.tick + 1, n, humanIdx, sheep: next, rest, wander };
}

/** Grazing ticks left after this tick, from the ticks left before it and a fresh draw in [0, 1). */
export function nextRest(rest: number, draw: number): number {
  if (rest > 0) return rest - 1;
  if (draw >= GRAZE_START) return 0;
  // below GRAZE_START the draw scaled up is uniform again, so the same draw also picks the length
  return GRAZE_MIN + Math.floor((draw / GRAZE_START) * (GRAZE_MAX - GRAZE_MIN));
}

/** The wander direction after this tick: now and then it turns one step left or right. */
export function nextWander(wander: number, draw: number): number {
  if (draw < WANDER_TURN / 2) return (wander + DIRS.length - 1) % DIRS.length;
  if (draw < WANDER_TURN) return (wander + 1) % DIRS.length;
  return wander;
}

/** Held keys give a direction. No key means stop. */
export function intentDir(intent: Intent): Dir {
  // Inputs are logged as float32. Quantise them first so a replay from the log is exact.
  const mx = Number.isFinite(intent.mx) ? Math.fround(intent.mx) : 0;
  const my = Number.isFinite(intent.my) ? Math.fround(intent.my) : 0;
  return [mx > 0.5 ? 1 : mx < -0.5 ? -1 : 0, my > 0.5 ? 1 : my < -0.5 ? -1 : 0];
}

/**
 * Boid rules: heading, separation, alignment, cohesion, wall avoidance and noise each add to a steering
 * vector. The sum is snapped to one of 8 directions, or to stop when it is weak. Exported so that
 * apps/datagen can drive the human slot with the exact AI rule. `noiseX` and `noiseY` are in [-1, 1].
 */
export function flockDir(
  s: Float32Array, n: number, i: number, flockX: number, flockY: number, noiseX: number, noiseY: number,
  wander: number,
): Dir {
  const o = i * STATE_STRIDE;
  const px = s[o], py = s[o + 1], vx = s[o + 2], vy = s[o + 3];

  let sepX = 0, sepY = 0;
  let avx = 0, avy = 0, ax = 0, ay = 0, count = 0;
  for (let j = 0; j < n; j++) {
    if (j === i) continue;
    const q = j * STATE_STRIDE;
    const dx = px - s[q], dy = py - s[q + 1];
    const d2 = dx * dx + dy * dy;
    if (d2 > PERCEPTION_RADIUS * PERCEPTION_RADIUS) continue;
    count++;
    avx += s[q + 2]; avy += s[q + 3];
    ax += s[q]; ay += s[q + 1];
    if (d2 < SEPARATION_RADIUS * SEPARATION_RADIUS && d2 > 0) {
      const d = Math.sqrt(d2);
      const push = (1 - d / SEPARATION_RADIUS) / d;
      sepX += dx * push;
      sepY += dy * push;
    }
  }

  // Keep going the way we are going. At rest there is no heading, so the rules decide alone.
  const heading = dirOf(vx, vy);
  const [hx, hy] = unitDir(heading);
  const [dx, dy] = unitDir(DIRS[wander]);
  let wx = hx * W_HEADING + sepX * W_SEPARATION + dx * W_WANDER;
  let wy = hy * W_HEADING + sepY * W_SEPARATION + dy * W_WANDER;

  // Alone: fall back to the whole-flock centroid so no sheep drifts off for good.
  const tx = count > 0 ? ax / count : flockX;
  const ty = count > 0 ? ay / count : flockY;
  if (count > 0) {
    wx += (avx / count - vx) * W_ALIGNMENT;
    wy += (avy / count - vy) * W_ALIGNMENT;
  }
  const cdx = tx - px, cdy = ty - py;
  const cd = Math.sqrt(cdx * cdx + cdy * cdy);
  if (cd > EPS_SPEED) {
    wx += (cdx / cd) * W_COHESION;
    wy += (cdy / cd) * W_COHESION;
  }

  wx += wall(px, ARENA_W) * W_WALL + noiseX * W_NOISE;
  wy += wall(py, ARENA_H) * W_WALL + noiseY * W_NOISE;

  const pull = Math.sqrt(wx * wx + wy * wy);
  if (pull <= STOP_BELOW) return [0, 0];
  // Stay on the current direction until the wanted one is clearly elsewhere.
  if (heading[0] !== 0 || heading[1] !== 0) {
    if (wx * hx + wy * hy >= KEEP_COS * pull) return heading;
  }
  return nearestDir(wx, wy);
}

/** Inward push in [-1, 1] when within WALL_MARGIN of either edge of an axis of length `size`. */
function wall(p: number, size: number): number {
  if (p < WALL_MARGIN) return (WALL_MARGIN - p) / WALL_MARGIN;
  if (p > size - WALL_MARGIN) return (size - WALL_MARGIN - p) / WALL_MARGIN;
  return 0;
}

/**
 * The one movement rule for every sheep. A direction means "go at SPEED", [0, 0] means "stop". Takes
 * the current velocity and a `Dir`, returns the velocity for the next tick. Speed changes by at most
 * MAX_ACCEL * DT. The direction switches at once. While stopping, the sheep keeps its heading.
 */
function move(vx: number, vy: number, dir: Dir): [number, number] {
  const go = dir[0] !== 0 || dir[1] !== 0;
  const speed = Math.sqrt(vx * vx + vy * vy);
  const maxDelta = MAX_ACCEL * DT;
  const newSpeed = Math.min(Math.max(go ? SPEED : 0, speed - maxDelta), speed + maxDelta);
  if (newSpeed <= EPS_SPEED) return [0, 0];

  const [ux, uy] = unitDir(go ? dir : dirOf(vx, vy));
  return [ux * newSpeed, uy * newSpeed];
}
