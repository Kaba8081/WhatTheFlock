import Phaser from "phaser";
import { type GuesserMode, type RoundEnd, TICK_HZ } from "@sheep/protocol";
import type { SheepClient } from "@sheep/client";
import { ARENA_H, ARENA_W } from "@sheep/sim";
import { Button } from "../game/button";
import { uploadFileName } from "../game/round";
import { type Score, scoreText } from "../game/score";
import { downloadRound } from "../game/upload";
import type { UploadTask } from "../game/uploadTask";
import { errorText, nextRound, type RoundInit } from "../net/session";

export interface ResultData {
  client: SheepClient;
  end: RoundEnd;
  /** Guesser the server reported for this round. */
  mode: GuesserMode;
  /** Score of the match, this round included. */
  score: Score;
  /** The recorded round to upload. Null when there is nothing to keep, e.g. after an abort. */
  task: UploadTask | null;
}

const TITLES: Record<RoundEnd["reason"], string> = {
  guess: "You were found",
  timeout: "Time's up",
  abort: "Round aborted",
};

/** Shown after `round_end`. Uploads the recorded round; playing on does not wait for it. */
export class ResultScene extends Phaser.Scene {
  private client!: SheepClient;
  private end!: RoundEnd;
  private mode!: GuesserMode;
  private score!: Score;
  private task: UploadTask | null = null;
  private text!: Phaser.GameObjects.Text;
  private next!: Button;
  private waiting = false;
  /** False once the match cannot go on: the round was aborted or the connection was lost. */
  private alive = true;
  /** What went wrong, shown under the round info. */
  private error = "";

  constructor() {
    super("ResultScene");
  }

  init(data: ResultData): void {
    this.client = data.client;
    this.end = data.end;
    this.mode = data.mode;
    this.score = data.score;
    this.task = data.task;
    this.waiting = false;
    this.error = "";
    this.alive = data.end.reason !== "abort"; // the server closes the socket after an abort
  }

  create(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) throw new Error("ResultScene needs keyboard input");

    this.add
      .text(ARENA_W / 2, 120, scoreText(this.score), { fontFamily: "monospace", fontSize: "56px", color: "#ffd23f" })
      .setOrigin(0.5);
    this.text = this.add
      .text(ARENA_W / 2, ARENA_H / 2 + 10, "", {
        fontFamily: "monospace",
        fontSize: "28px",
        color: "#ffffff",
        align: "center",
      })
      .setOrigin(0.5);
    this.refresh();
    this.next = new Button(this, ARENA_W / 2, ARENA_H - 110, this.alive ? "Next round" : "Back to lobby", () => this.onNext());

    const offClose = this.client.onClose(({ code, reason }) => {
      if (!this.alive) return; // expected after an abort
      this.alive = false;
      this.next.setLabel("Back to lobby");
      this.error = errorText(new Error(`connection lost (${code} ${reason})`));
      this.refresh();
    });

    keyboard.on("keydown-SPACE", this.onNext, this);
    keyboard.on("keydown-U", this.onRetryUpload, this);
    keyboard.on("keydown-F", this.onDownload, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      offClose();
      keyboard.off("keydown-SPACE", this.onNext, this);
      keyboard.off("keydown-U", this.onRetryUpload, this);
      keyboard.off("keydown-F", this.onDownload, this);
    });

    if (this.task) void this.send(this.task);
  }

  private async send(task: UploadTask): Promise<void> {
    const run = task.run();
    this.refresh(); // "Uploading…"
    await run;
    if (task.canRetry) console.warn(`${uploadFileName(task.upload)}: ${task.message}`);
    // The player may already be in the next round, or on its result screen.
    if (this.task === task && this.scene.isActive()) this.refresh();
  }

  private refresh(): void {
    const { end, task } = this;
    const lines = [
      TITLES[end.reason],
      `Your sheep was #${end.human_idx}`,
      `Round ${end.round_no + 1}, ${end.end_tick} ticks (${(end.end_tick / TICK_HZ).toFixed(1)} s)`,
      `Guesser: ${this.mode}`,
      "",
    ];
    if (task) {
      if (task.upload.bot) lines.push(`bot-driven (${task.upload.bot}): not human data`);
      lines.push(task.message, "", `${task.canRetry ? "U: retry upload   " : ""}F: download round`);
    }
    if (this.error) lines.push("", this.error);
    this.text.setText(lines);
  }

  private onRetryUpload(): void {
    if (this.task?.canRetry) void this.send(this.task);
  }

  private onDownload(): void {
    if (this.task) downloadRound(this.task.upload);
  }

  private async nextRound(): Promise<RoundInit> {
    const next = nextRound(this.client);
    this.client.sendPlayAgain(); // the guesser stays the one picked in the lobby
    return { client: this.client, round: await next, score: this.score };
  }

  private onNext(): void {
    if (this.waiting) return;
    if (!this.alive) {
      this.client.close();
      this.scene.start("LobbyScene", {}); // without data, Phaser reuses the last one and its message
      return;
    }
    this.waiting = true;
    this.next.setEnabled(false);
    this.nextRound().then(
      (init) => this.scene.start("SheepScene", init),
      (e) => {
        this.waiting = false;
        this.next.setEnabled(true);
        if (!this.alive) return; // a lost connection is already shown
        this.error = errorText(e);
        this.refresh();
      },
    );
  }
}