import { ARENA_H, ARENA_W, SIM_VERSION, TICK_HZ } from "@sheep/protocol";

/** Fixed timestep in seconds. Never step with a variable frame delta. */
export const DT = 1 / TICK_HZ;

export { ARENA_H, ARENA_W, SIM_VERSION };

// Units: world units and seconds.
// Every sheep, human or AI, either moves at SPEED in one of 8 directions or stops. There is no other speed.
export const SPEED = 80;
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

// Boid rules. Weights are in units/s: each rule adds to the steering vector of an AI sheep.
// The vector only picks a direction (or stop). It never sets the speed.
export const W_HEADING = 40; // keep going the current way
// An AI sheep stops when its steering vector is shorter than this.
export const STOP_BELOW = 20;
export const PERCEPTION_RADIUS = 200;
export const SEPARATION_RADIUS = 40;
export const WALL_MARGIN = 80;
export const W_SEPARATION = 100;
export const W_ALIGNMENT = 0.3; // times the velocity difference
export const W_COHESION = 50;
export const W_WALL = 120;
export const W_NOISE = 8;

// grazing: a moving ai sheep stops with this chance per tick, then rests for GRAZE_MIN to GRAZE_MAX ticks
export const GRAZE_START = 0.006;
export const GRAZE_MIN = 10;
export const GRAZE_MAX = 60;
// wandering: each ai sheep drifts toward its own direction, which turns one step with this chance per tick
export const W_WANDER = 20;
export const WANDER_TURN = 0.03;
// an ai sheep only rethinks its direction every this many ticks, staggered per sheep, like a reaction time
export const DECIDE_TICKS = 8;

// Initial placement: a box of this size around the arena centre.
export const SPAWN_W = 400;
export const SPAWN_H = 240;

export const MIN_SHEEP = 2;
export const MAX_SHEEP = 1024;
