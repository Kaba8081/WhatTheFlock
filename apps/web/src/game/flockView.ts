import Phaser from "phaser";
import { STATE_STRIDE } from "@sheep/protocol";
import { interpolate } from "./loop";
import { SHEEP_KEY, ensureTextures } from "./textures";

/** Below this speed a sheep keeps its last drawn rotation instead of snapping to an arbitrary one. */
const MIN_TURN_SPEED = 1;
// radians per frame, the sim turns in 45 degree steps and this eases them out
const TURN_RATE = 0.18;

/** The sheep sprites of one flock, drawn between two sim states. */
export class FlockView {
  readonly sprites: Phaser.GameObjects.Image[];
  private readonly drawn: Float32Array;

  constructor(scene: Phaser.Scene, n: number) {
    ensureTextures(scene);
    this.sprites = Array.from({ length: n }, () => scene.add.image(0, 0, SHEEP_KEY).setDepth(10));
    this.drawn = new Float32Array(n * STATE_STRIDE);
  }

  /** Returns the drawn state, x and y per sheep are where the sprites are this frame. */
  draw(prev: Float32Array, curr: Float32Array, alpha: number): Float32Array {
    const s = interpolate(prev, curr, alpha, this.drawn);
    for (let i = 0; i < this.sprites.length; i++) {
      const o = i * STATE_STRIDE;
      const sprite = this.sprites[i];
      sprite.setPosition(s[o], s[o + 1]);
      // rendering only, trig is fine here, the sim itself stays trig free
      const vx = curr[o + 2], vy = curr[o + 3];
      if (vx * vx + vy * vy > MIN_TURN_SPEED * MIN_TURN_SPEED) {
        sprite.setRotation(Phaser.Math.Angle.RotateTo(sprite.rotation, Math.atan2(vy, vx), TURN_RATE));
      }
    }
    return s;
  }
}
