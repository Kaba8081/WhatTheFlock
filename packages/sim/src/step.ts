import { STATE_STRIDE } from "@sheep/protocol";
import { type Dir, dirOf, nearestDir, unitDir } from "./dir";
import {
  ARENA_H, ARENA_W, CRUISE_SPEED, DT, EPS_SPEED, KEEP_COS, MAX_ACCEL, MAX_SPEED, PERCEPTION_RADIUS,
  SEPARATION_RADIUS, WALL_MARGIN, W_ALIGNMENT, W_COHESION, W_NOISE, W_SEPARATION, W_WALL,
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
 * Every sheep, the human one included, picks a direction (one of 8) and a wanted speed, then goes
 * through `move`. The human differs only in where that choice comes from.
 */
export function step(world: World, intent: Intent, rng: Rng): World {
  const { n, humanIdx, sheep } = world;
  const next = new Float32Array(sheep.length);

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

    const [dir, want] = i === humanIdx ? humanChoice(intent) : flockChoice(sheep, n, i, cx, cy, noiseX, noiseY);
    let [vx, vy] = move(sheep[o + 2], sheep[o + 3], dir, want);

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
  return { tick: world.tick + 1, n, humanIdx, sheep: next };
}

/** Held keys give a direction at top speed. No key means brake, keeping the heading. */
function humanChoice(intent: Intent): [Dir, number] {
  // Inputs are logged as float32. Quantise them first so a replay from the log is exact.
  const mx = Number.isFinite(intent.mx) ? Math.fround(intent.mx) : 0;
  const my = Number.isFinite(intent.my) ? Math.fround(intent.my) : 0;
  const dir: Dir = [mx > 0.5 ? 1 : mx < -0.5 ? -1 : 0, my > 0.5 ? 1 : my < -0.5 ? -1 : 0];
  return [dir, dir[0] !== 0 || dir[1] !== 0 ? MAX_SPEED : 0];
}

/**
 * Boid rules: separation, alignment, cohesion, wall avoidance and noise each add to the velocity
 * the sheep wants. The sum is snapped to one of 8 directions.
 */
function flockChoice(
  s: Float32Array, n: number, i: number, flockX: number, flockY: number, noiseX: number, noiseY: number,
): [Dir, number] {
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
  let wx = hx * CRUISE_SPEED + sepX * W_SEPARATION;
  let wy = hy * CRUISE_SPEED + sepY * W_SEPARATION;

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

  const want = Math.sqrt(wx * wx + wy * wy);
  if (want <= EPS_SPEED) return [heading, 0];
  // Stay on the current direction until the wanted one is clearly elsewhere.
  if (heading[0] !== 0 || heading[1] !== 0) {
    if (wx * hx + wy * hy >= KEEP_COS * want) return [heading, Math.min(want, MAX_SPEED)];
  }
  return [nearestDir(wx, wy), Math.min(want, MAX_SPEED)];
}

/** Inward push in [-1, 1] when within WALL_MARGIN of either edge of an axis of length `size`. */
function wall(p: number, size: number): number {
  if (p < WALL_MARGIN) return (WALL_MARGIN - p) / WALL_MARGIN;
  if (p > size - WALL_MARGIN) return (size - WALL_MARGIN - p) / WALL_MARGIN;
  return 0;
}

/**
 * The movement limits shared by every sheep. Takes the current velocity, a direction and a wanted
 * speed, returns the velocity for the next tick. Speed changes by at most MAX_ACCEL * DT, and never
 * exceeds MAX_SPEED. The direction switches at once. [0, 0] keeps the current heading.
 */
function move(vx: number, vy: number, dir: Dir, want: number): [number, number] {
  const speed = Math.sqrt(vx * vx + vy * vy);
  const maxDelta = MAX_ACCEL * DT;
  const newSpeed = Math.min(Math.max(Math.min(want, MAX_SPEED), speed - maxDelta), speed + maxDelta);
  if (newSpeed <= EPS_SPEED) return [0, 0];

  const [ux, uy] = unitDir(dir[0] !== 0 || dir[1] !== 0 ? dir : dirOf(vx, vy));
  return [ux * newSpeed, uy * newSpeed];
}
