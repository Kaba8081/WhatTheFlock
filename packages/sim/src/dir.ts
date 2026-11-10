import { DIAG, EPS_SPEED, OCTANT_TAN } from "./params";

/** A direction as signs: each axis is -1, 0 or 1. [0, 0] means "no direction". */
export type Dir = readonly [sx: number, sy: number];

/** The 8 directions a sheep can move in. */
export const DIRS: readonly Dir[] = [
  [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1],
];

export function unitDir([sx, sy]: Dir): [number, number] {
  return sx !== 0 && sy !== 0 ? [sx * DIAG, sy * DIAG] : [sx, sy];
}

/** The direction a velocity points in. Components below EPS_SPEED count as zero. */
export function dirOf(vx: number, vy: number): Dir {
  return [vx > EPS_SPEED ? 1 : vx < -EPS_SPEED ? -1 : 0, vy > EPS_SPEED ? 1 : vy < -EPS_SPEED ? -1 : 0];
}

/** The nearest of the 8 directions to (x, y). [0, 0] only for the zero vector. */
export function nearestDir(x: number, y: number): Dir {
  const ax = Math.abs(x), ay = Math.abs(y);
  if (ax === 0 && ay === 0) return [0, 0];
  const sx = x < 0 ? -1 : 1, sy = y < 0 ? -1 : 1;
  if (ay <= ax * OCTANT_TAN) return [sx, 0];
  if (ax <= ay * OCTANT_TAN) return [0, sy];
  return [sx, sy];
}
