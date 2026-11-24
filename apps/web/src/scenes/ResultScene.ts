import Phaser from "phaser";
import { type GuesserMode, type RoundEnd, TICK_HZ } from "@sheep/protocol";
import type { SheepClient } from "@sheep/client";
import { ARENA_H, ARENA_W } from "@sheep/sim";
import { guesserSelection } from "../game/guesserChoice";
import { GuesserToggle } from "../game/guesserToggle";
import { uploadFileName } from "../game/round";
import { downloadRound } from "../game/upload";
import type { UploadTask } from "../game/uploadTask";
import { joinRound, nextRound, showError, type RoundInit } from "../net/session";

export interface ResultData {
  client: SheepClient;
  end: RoundEnd;
  /** Guesser the server reported for this round. */
  mode: GuesserMode;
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
  private task: UploadTask | null = null;
  private text!: Phaser.GameObjects.Text;
  private waiting = false;

  constructor() {
    super("ResultScene");
  }

  init(data: ResultData): void {
    this.client = data.client;
    this.end = data.end;
    this.mode = data.mode;
    this.task = data.task;
    this.waiting = false;
  }

  create(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) throw new Error("ResultScene needs keyboard input");

    const { end } = this;
    this.text = this.add
      .text(ARENA_W / 2, ARENA_H / 2, "", {
        fontFamily: "monospace",
        fontSize: "28px",
        color: "#ffffff",
        align: "center",
      })
      .setOrigin(0.5);
    this.refresh();
    const toggle = new GuesserToggle(this, ARENA_W / 2, ARENA_H - 90, guesserSelection, this.mode);
    const onNextGuesser = () => toggle.next();

    // After an abort the server closes the socket right away.
    const offClose =
      end.reason === "abort"
        ? () => { }
        : this.client.onClose(({ code, reason }) => showError(new Error(`connection lost (${code} ${reason})`)));

    keyboard.on("keydown-SPACE", this.onPlayAgain, this);
    keyboard.on("keydown-U", this.onRetryUpload, this);
    keyboard.on("keydown-F", this.onDownload, this);
    keyboard.on("keydown-G", onNextGuesser);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      offClose();
      keyboard.off("keydown-SPACE", this.onPlayAgain, this);
      keyboard.off("keydown-U", this.onRetryUpload, this);
      keyboard.off("keydown-F", this.onDownload, this);
      keyboard.off("keydown-G", onNextGuesser);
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
      "",
    ];
    if (task) {
      if (task.upload.bot) lines.push(`bot-driven (${task.upload.bot}): not human data`);
      lines.push(task.message, "", `${task.canRetry ? "U: retry upload   " : ""}F: download round`);
    }
    lines.push("SPACE: play again");
    this.text.setText(lines);
  }

  private onRetryUpload(): void {
    if (this.task?.canRetry) void this.send(this.task);
  }

  private onDownload(): void {
    if (this.task) downloadRound(this.task.upload);
  }

  private async nextRound(): Promise<RoundInit> {
    if (this.end.reason === "abort") return joinRound();
    const next = nextRound(this.client);
    this.client.sendPlayAgain(guesserSelection.current);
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