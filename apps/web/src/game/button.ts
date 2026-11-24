import type Phaser from "phaser";

const IDLE = "#ffd23f";
const HOVER = "#ffe27a";
const DISABLED = "#8a8a6a";

/** A clickable text button, centred on (x, y). */
export class Button {
  private readonly text: Phaser.GameObjects.Text;
  private on = true;

  constructor(scene: Phaser.Scene, x: number, y: number, label: string, onClick: () => void) {
    this.text = scene.add
      .text(x, y, label, {
        fontFamily: "monospace",
        fontSize: "28px",
        color: "#1b2615",
        backgroundColor: IDLE,
        padding: { x: 24, y: 12 },
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true })
      .on("pointerover", () => this.paint(HOVER))
      .on("pointerout", () => this.paint(IDLE))
      .on("pointerdown", () => {
        if (this.on) onClick();
      });
  }

  setLabel(label: string): void {
    this.text.setText(label);
  }

  setEnabled(on: boolean): void {
    this.on = on;
    this.paint(IDLE);
  }

  private paint(color: string): void {
    this.text.setBackgroundColor(this.on ? color : DISABLED);
  }
}
