import type Phaser from "phaser";
import type { GuesserMode } from "@sheep/protocol";
import { GUESSER_CHOICES, GUESSER_LABELS, type GuesserSelection } from "./guesserChoice";

const FONT = { fontFamily: "monospace", fontSize: "22px", padding: { x: 12, y: 6 } };
const GAP = 12;

/** A row of buttons, one per guesser type. Click one, or press G for the next. */
export class GuesserToggle {
  private readonly selection: GuesserSelection;
  private readonly buttons: Phaser.GameObjects.Text[];

  /** `serverMode`: what the server reported for the last round. It may not follow the choice. */
  constructor(scene: Phaser.Scene, x: number, y: number, selection: GuesserSelection, serverMode: GuesserMode) {
    this.selection = selection;
    scene.add
      .text(x, y - 40, "Guesser (G)", { ...FONT, color: "#ffffff" })
      .setOrigin(0.5);
    scene.add
      .text(x, y + 40, `Last round the server reported: ${serverMode}`, { ...FONT, fontSize: "16px", color: "#c8d0c0" })
      .setOrigin(0.5);

    this.buttons = GUESSER_CHOICES.map((choice) =>
      scene.add
        .text(0, y, GUESSER_LABELS[choice], FONT)
        .setOrigin(0, 0.5)
        .setInteractive({ useHandCursor: true })
        .on("pointerdown", () => {
          this.selection.set(choice);
          this.refresh();
        }),
    );
    const width = this.buttons.reduce((w, b) => w + b.width, GAP * (this.buttons.length - 1));
    let left = x - width / 2;
    for (const b of this.buttons) {
      b.setX(left);
      left += b.width + GAP;
    }
    this.refresh();
  }

  next(): void {
    this.selection.next();
    this.refresh();
  }

  private refresh(): void {
    this.buttons.forEach((b, i) => {
      const on = GUESSER_CHOICES[i] === this.selection.current;
      b.setColor(on ? "#1b2615" : "#ffffff").setBackgroundColor(on ? "#ffd23f" : "#00000088");
    });
  }
}
