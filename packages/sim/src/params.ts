import { ARENA_H, ARENA_W, TICK_HZ } from "@sheep/protocol";

/** Increase on ANY change to movement rules or constants in this package. */
export const SIM_VERSION = 1;

/** Fixed timestep in seconds. Never step with a variable frame delta. */
export const DT = 1 / TICK_HZ;

export { ARENA_H, ARENA_W };

// Units: world units and seconds.
export const MAX_SPEED = 140;
export const CRUISE_SPEED = 50;
export const MAX_ACCEL = 240;
// Velocity components below this count as zero.
export const EPS_SPEED = 1e-3;

// Every sheep moves in one of 8 directions (WASD plus diagonals). A diagonal has this component per axis.
export const DIAG = Math.SQRT1_2;
// tan(22.5 degrees): picks the nearest of the 8 directions without trig.
export const OCTANT_TAN = Math.SQRT2 - 1;
// An AI sheep keeps its direction while the desired one is within this cosine of it (about 38 degrees).
// This stops it flickering between directions near a sector edge.
export const KEEP_COS = 0.79;

// Boid rules. Weights are in units/s: each rule adds to the velocity a sheep wants.
export const PERCEPTION_RADIUS = 200;
export const SEPARATION_RADIUS = 40;
export const WALL_MARGIN = 80;
export const W_SEPARATION = 100;
export const W_ALIGNMENT = 0.5; // times the velocity difference
export const W_COHESION = 25;
export const W_WALL = 120;
export const W_NOISE = 8;

// Initial placement: a box of this size around the arena centre.
export const SPAWN_W = 400;
export const SPAWN_H = 240;

export const MIN_SHEEP = 2;
export const MAX_SHEEP = 1024;
