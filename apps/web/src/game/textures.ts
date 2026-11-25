import type Phaser from "phaser";
import { ARENA_H, ARENA_W, createRng } from "@sheep/sim";

/**
 * Placeholder art drawn in code: no binary assets in the repo yet. Swap these for real sprites later by
 * loading images under the same keys.
 */
export const SHEEP_KEY = "sheep";
export const GRASS_KEY = "grass-tiles";
export const TILE = 40; // 1280 x 720 arena = 32 x 18 tiles

const GRASS_VARIANTS = [0x5a8f3c, 0x5c923e, 0x578b3a, 0x5a8f3c] as const;
const GRASS_WEIGHTS = [0.5, 0.25, 0.2, 0.05] as const; // the last variant has flowers

/** Draws the textures once per game. Safe to call from every `create`. */
export function ensureTextures(scene: Phaser.Scene): void {
  if (!scene.textures.exists(SHEEP_KEY)) drawSheep(scene);
  if (!scene.textures.exists(GRASS_KEY)) drawGrassTiles(scene);
}

/** Top-down sheep facing +x, so `rotation = atan2(vy, vx)` points it along its velocity. 32 x 24 px. */
function drawSheep(scene: Phaser.Scene): void {
  const g = scene.make.graphics({}, false);
  const wool: [number, number, number][] = [[10, 8, 6], [10, 16, 6], [16, 7, 6], [16, 17, 6], [21, 12, 6], [14, 12, 7]];

  g.fillStyle(0x000000, 0.18).fillEllipse(17, 14, 28, 18); // shadow
  g.fillStyle(0xcfc8b6);
  for (const [x, y, r] of wool) g.fillCircle(x, y, r + 1);
  g.fillStyle(0xf5f2ea);
  for (const [x, y, r] of wool) g.fillCircle(x, y, r);
  g.fillStyle(0x3a3330).fillEllipse(26, 12, 10, 9); // head
  g.fillEllipse(24, 6, 5, 3).fillEllipse(24, 18, 5, 3); // ears

  g.generateTexture(SHEEP_KEY, 32, 24);
  g.destroy();
}

/** One row of grass tiles, one per variant. Fixed RNG seed, so the tiles look the same every game. */
function drawGrassTiles(scene: Phaser.Scene): void {
  const g = scene.make.graphics({}, false);
  const rng = createRng(0x9e3779b9);
  const at = (max: number) => Math.floor(rng.next() * max);

  GRASS_VARIANTS.forEach((base, v) => {
    const ox = v * TILE;
    g.fillStyle(base).fillRect(ox, 0, TILE, TILE);
    for (let k = 0; k < 16; k++) {
      const h = 3 + at(3);
      g.fillStyle(rng.next() < 0.5 ? 0x74ad52 : 0x47752e, 0.9).fillRect(ox + at(TILE - 2), at(TILE - h), 2, h);
    }
    if (v === GRASS_VARIANTS.length - 1) {
      for (let k = 0; k < 4; k++) g.fillStyle(k % 2 ? 0xf2e86d : 0xffffff).fillCircle(ox + 4 + at(TILE - 8), 4 + at(TILE - 8), 2);
    }
  });

  g.generateTexture(GRASS_KEY, TILE * GRASS_VARIANTS.length, TILE);
  g.destroy();
}

/** Grass tilemap covering the arena plus a fence along its edge. The layout varies with `seed`. */
export function createField(scene: Phaser.Scene, seed: number): void {
  ensureTextures(scene);
  const rng = createRng(seed ^ 0x5bd1e995); // own stream: the sim's RNG must not be touched
  const pick = () => {
    let r = rng.next();
    for (let i = 0; i < GRASS_WEIGHTS.length; i++) if ((r -= GRASS_WEIGHTS[i]) < 0) return i;
    return 0;
  };
  const cols = Math.ceil(ARENA_W / TILE);
  const rows = Math.ceil(ARENA_H / TILE);
  const data = Array.from({ length: rows }, () => Array.from({ length: cols }, pick));

  const map = scene.make.tilemap({ data, tileWidth: TILE, tileHeight: TILE });
  const tiles = map.addTilesetImage(GRASS_KEY, GRASS_KEY, TILE, TILE, 0, 0);
  if (!tiles) throw new Error("grass tileset failed to load");
  map.createLayer(0, tiles, 0, 0)?.setDepth(0);

  scene.add.graphics().setDepth(1).lineStyle(4, 0x8b5a2b).strokeRect(2, 2, ARENA_W - 4, ARENA_H - 4);
}
