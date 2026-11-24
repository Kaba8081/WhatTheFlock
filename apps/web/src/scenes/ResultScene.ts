import Phaser from "phaser";
import type { RoundEnd } from "@sheep/protocol";
import type { SheepClient } from "@sheep/client";
import { ARENA_H, ARENA_W } from "@sheep/sim";
import { joinRound, nextRound, showError, type RoundInit } from "../net/session";

export interface ResultData {
  client: SheepClient;
  end: RoundEnd;
}

const TITLES: Record<RoundEnd["reason"], string> = {
  guess: "You were found",
  timeout: "Time's up",
  abort: "Round aborted",
};

/** Shown after `round_end`. */
export class ResultScene extends Phaser.Scene {
  private client!: SheepClient;
  private end!: RoundEnd;
  private waiting = false;

  constructor() {
    super("ResultScene");
  }

  init(data: ResultData): void {
    this.client = data.client;
    this.end = data.end;
    this.waiting = false;
  }

  create(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) throw new Error("ResultScene needs keyboard input");

    const { end } = this;
    const lines = [
      TITLES[end.reason],
      `Your sheep was #${end.human_idx}`,
      `Round ${end.round_no + 1}, ${end.end_tick} ticks`,
      "",
      "SPACE: play again",
    ];
    this.add
      .text(ARENA_W / 2, ARENA_H / 2, lines.join("\n"), {
        fontFamily: "monospace",
        fontSize: "28px",
        color: "#ffffff",
        align: "center",
      })
      .setOrigin(0.5);

    // After an abort the server closes the socket right away.
    const offClose =
      end.reason === "abort"
        ? () => { }
        : this.client.onClose(({ code, reason }) => showError(new Error(`connection lost (${code} ${reason})`)));

    keyboard.on("keydown-SPACE", this.onPlayAgain, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      offClose();
      keyboard.off("keydown-SPACE", this.onPlayAgain, this);
    });
  }

  private async nextRound(): Promise<RoundInit> {
    if (this.end.reason === "abort") return joinRound();
    const next = nextRound(this.client);
    this.client.sendPlayAgain();
    return { client: this.client, round: await next };
  }

  private onPlayAgain(): void {
    if (this.waiting) return;
    this.waiting = true;
    this.nextRound().then(
      (init) => this.scene.start("SheepScene", init),
      (e) => {
        this.waiting = false;
        showError(e);
      },
    );
  }
}