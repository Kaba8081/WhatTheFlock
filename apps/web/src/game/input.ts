import type Phaser from "phaser";
import type { Intent } from "@sheep/sim";

/**
 * Anything that can drive the human sheep: a person on the keyboard or a scripted bot.
 * Asked once per sim tick, never per frame.
 */
export interface IntentSource {
  readonly name: string;
  /** `state` is the current sim state, `idx` the sheep this source drives. */
  intent(tick: number, state: Float32Array, idx: number): Intent;
}

type Wasd = Record<"W" | "A" | "S" | "D", Phaser.Input.Keyboard.Key>;

/**
 * WASD to an intent vector: each axis is -1, 0 or 1 (mx: A/D, my: W/S), the layout @sheep/sim expects.
 * Opposite keys cancel out. The sim applies the same speed and acceleration limits as for every other sheep.
 */
export class Player implements IntentSource {
  readonly name = "player";
  private readonly keys: Wasd;

  constructor(keyboard: Phaser.Input.Keyboard.KeyboardPlugin) {
    this.keys = keyboard.addKeys("W,A,S,D") as Wasd;
  }

  intent(): Intent {
    const k = this.keys;
    return {
      mx: (k.D.isDown ? 1 : 0) - (k.A.isDown ? 1 : 0),
      my: (k.S.isDown ? 1 : 0) - (k.W.isDown ? 1 : 0),
    };
  }
}
