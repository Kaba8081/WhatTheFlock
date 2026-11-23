import type Phaser from "phaser";
import { ARENA_H, ARENA_W } from "@sheep/sim";

/** Centered message box shown when a round is over: what was recorded and what happened to the upload. */
export class EndPanel {
  private readonly text: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene) {
    this.text = scene.add
      .text(ARENA_W / 2, ARENA_H / 2, "", {
        fontFamily: "monospace",
        fontSize: "18px",
        color: "#ffffff",
        align: "center",
        backgroundColor: "#000000cc",
        padding: { x: 18, y: 14 },
        lineSpacing: 6,
      })
      .setOrigin(0.5)
      .setDepth(200)
      .setVisible(false);
  }

  show(lines: string[]): void {
    this.text.setText(lines).setVisible(true);
  }
}
