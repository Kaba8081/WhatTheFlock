import type Phaser from "phaser";
import { TICK_HZ } from "@sheep/protocol";

export interface DebugInfo {
  tick: number;
  maxTicks: number;
  seed: number;
  n: number;
  humanIdx: number;
  matchId: string;
  roundNo: number;
  driver: string;
  guesser: string;
  fps: number;
}

const RING_RADIUS = 20;

/**
 * Developer overlay: round info in the corner and a ring on the human sheep. Hidden by default.
 * It shows `human_idx`, so it is for the sheep player's own screen only, never the guesser's.
 */
export class DebugOverlay {
  private readonly text: Phaser.GameObjects.Text;
  private readonly ring: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    this.text = scene.add
      .text(8, 8, "", { fontFamily: "monospace", fontSize: "14px", color: "#ffffff", backgroundColor: "#000000aa", padding: { x: 6, y: 4 } })
      .setDepth(100);
    this.ring = scene.add.graphics().setDepth(50);
    this.ring.lineStyle(3, 0xffd23f).strokeCircle(0, 0, RING_RADIUS);
    this.setVisible(false);
  }

  get visible(): boolean {
    return this.text.visible;
  }

  setVisible(on: boolean): void {
    this.text.setVisible(on);
    this.ring.setVisible(on);
  }

  toggle(): void {
    this.setVisible(!this.visible);
  }

  /** `x, y` is where the human sheep is drawn this frame (already interpolated). */
  update(info: DebugInfo, x: number, y: number): void {
    if (!this.visible) return;
    this.ring.setPosition(x, y);
    const secs = (t: number) => (t / TICK_HZ).toFixed(1);
    this.text.setText([
      `tick    ${info.tick} / ${info.maxTicks}  (${secs(info.tick)} / ${secs(info.maxTicks)} s)`,
      `seed    ${info.seed}  (0x${info.seed.toString(16).padStart(8, "0")})`,
      `round   ${info.matchId}  #${info.roundNo}`,
      `you     #${info.humanIdx} of ${info.n}  [${info.driver}]`,
      `guesser ${info.guesser}`,
      `fps     ${info.fps.toFixed(0)}`,
      "",
      "WASD move  B bot/player  G guesser  Enter end round  R new round  F3 hide",
    ]);
  }
}
