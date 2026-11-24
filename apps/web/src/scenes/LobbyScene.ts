import Phaser from "phaser";
import type { GuesserMode } from "@sheep/protocol";
import { ARENA_H, ARENA_W } from "@sheep/sim";
import { Button } from "../game/button";
import { errorText, joinMatch } from "../net/session";

const MODES: readonly { mode: GuesserMode; label: string }[] = [
  { mode: "pretrained", label: "Pre-trained" },
  { mode: "dynamic", label: "Dynamic" },
];
const TEXT = { fontFamily: "monospace", color: "#ffffff", align: "center" };

export interface LobbyData {
  /** Why the player is back here, if something went wrong. */
  message?: string;
}

/** The start screen. Nothing connects until the player picks the AI to play against. */
export class LobbyScene extends Phaser.Scene {
  private buttons: Button[] = [];
  private status!: Phaser.GameObjects.Text;
  private connecting = false;
  private message = "";

  constructor() {
    super("LobbyScene");
  }

  init(data: LobbyData): void {
    this.connecting = false;
    this.message = data.message ?? "";
  }

  create(): void {
    const x = ARENA_W / 2, y = ARENA_H / 2;
    this.add.text(x, y - 160, "WhatTheFlock", { ...TEXT, fontSize: "48px" }).setOrigin(0.5);
    this.add.text(x, y - 80, "Choose the AI that looks for you", { ...TEXT, fontSize: "24px" }).setOrigin(0.5);
    this.buttons = MODES.map(
      ({ mode, label }, i) => new Button(this, x + (i - (MODES.length - 1) / 2) * 300, y, label, () => this.connect(mode)),
    );
    this.status = this.add.text(x, y + 100, this.message, { ...TEXT, fontSize: "20px", wordWrap: { width: ARENA_W - 80 } }).setOrigin(0.5);
  }

  private connect(mode: GuesserMode): void {
    if (this.connecting) return;
    this.setConnecting(true, "Connecting…");
    joinMatch(mode).then(
      (init) => this.scene.start("SheepScene", init),
      (e) => this.setConnecting(false, errorText(e)),
    );
  }

  private setConnecting(on: boolean, status: string): void {
    this.connecting = on;
    this.buttons.forEach((b) => b.setEnabled(!on));
    this.status.setText(status);
  }
}
