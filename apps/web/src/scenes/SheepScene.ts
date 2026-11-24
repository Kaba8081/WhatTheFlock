import Phaser from "phaser";
import { STATE_STRIDE, TICK_HZ } from "@sheep/protocol";
import { Bot } from "../game/bot";
import { DebugOverlay } from "../game/debug";
import { EndPanel } from "../game/endPanel";
import { type IntentSource, Player } from "../game/input";
import { FixedLoop, interpolate } from "../game/loop";
import { AI_GUESSER_MODES, type AiGuesserMode, LocalRound, uploadFileName } from "../game/round";
import { createField, ensureTextures, SHEEP_KEY } from "../game/textures";
import { downloadRound, uploadRound } from "../game/upload";
import { UploadTask } from "../game/uploadTask";

const N_SHEEP = 30;
/** Round length until the server decides it (SPEC §13 leaves it open). 1200 ticks = 60 s. */
const MAX_TICKS = 60 * TICK_HZ;
/** Below this speed a sheep keeps its last drawn rotation instead of snapping to an arbitrary one. */
const MIN_TURN_SPEED = 1;

// Kept in the game registry, so they survive `scene.restart()` (a new round).
const REG_DEBUG = "debugOverlay";
const REG_GUESSER = "guesserMode";
const REG_MATCH = "matchId";
const REG_ROUND_NO = "roundNo";

/** Uniform uint32 from the browser's CSPRNG. */
function randomU32(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

type Phase = "playing" | "ended";

/**
 * Local, offline round for the sheep player. `seed` and `humanIdx` are rolled here for now; once the
 * server is wired in they come from `round_start` (SPEC §3: the server assigns them).
 *
 * The round is recorded tick by tick. When it ends (time up or Enter) it is uploaded as a `RoundUpload`;
 * if that fails, the player can download the same bytes as a .msgpack file.
 */
export class SheepScene extends Phaser.Scene {
  private round!: LocalRound;
  private phase: Phase = "playing";
  /** Set when the round ends with something to upload. */
  private task: UploadTask | null = null;
  /** Guesser this round started with. `G` only changes the next round. */
  private roundGuesser: AiGuesserMode = AI_GUESSER_MODES[0];
  private loop!: FixedLoop;
  /** State before the last step. With `round.sim.state` it brackets the frame being drawn. */
  private prev!: Float32Array;
  private drawn!: Float32Array;
  private sprites: Phaser.GameObjects.Image[] = [];
  private player!: Player;
  private bot!: Bot;
  private driver!: IntentSource;
  private debug!: DebugOverlay;
  private endPanel!: EndPanel;

  constructor() {
    super("SheepScene");
  }

  create(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) throw new Error("SheepScene needs keyboard input");

    // Everything is set up here, not in field initialisers, so `scene.restart()` starts a clean round.
    const seed = randomU32();
    this.round = new LocalRound({
      matchId: this.matchId(),
      roundNo: this.nextRoundNo(),
      seed,
      n: N_SHEEP,
      humanIdx: Math.floor((randomU32() / 2 ** 32) * N_SHEEP),
      maxTicks: MAX_TICKS,
    });
    this.phase = "playing";
    this.task = null;
    this.roundGuesser = this.guesserMode();
    this.loop = new FixedLoop(1000 / TICK_HZ);
    this.prev = this.round.sim.state;
    this.drawn = new Float32Array(this.prev.length);

    this.player = new Player(keyboard);
    this.bot = new Bot(seed ^ 0xb07);
    this.driver = this.player;

    ensureTextures(this);
    createField(this, seed);
    this.sprites = Array.from({ length: N_SHEEP }, () => this.add.image(0, 0, SHEEP_KEY).setDepth(10));
    this.debug = new DebugOverlay(this);
    this.debug.setVisible(this.registry.get(REG_DEBUG) === true);
    this.endPanel = new EndPanel(this);

    const keys: [string, () => void][] = [
      ["keydown-F3", this.onToggleDebug],
      ["keydown-B", this.onToggleDriver],
      ["keydown-G", this.onCycleGuesser],
      ["keydown-R", this.onRestart],
      ["keydown-ENTER", this.onEndRound],
      ["keydown-U", this.onRetryUpload],
      ["keydown-F", this.onDownload],
    ];
    keyboard.addCapture("F3"); // stop the browser's own F3 (find in page)
    for (const [event, fn] of keys) keyboard.on(event, fn, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const [event, fn] of keys) keyboard.off(event, fn, this);
    });

    this.draw(0);
  }

  update(): void {
    if (this.phase === "playing") {
      // rawDelta is real elapsed time. Phaser's smoothed `delta` drops long frames, which would slow the
      // round below 20 Hz real time whenever the frame rate dips. FixedLoop caps catch-up on its own.
      const alpha = this.loop.advance(this.game.loop.rawDelta, () => this.tick());
      if (this.round.done) this.finish();
      this.draw(this.phase === "playing" ? alpha : 1);
    } else {
      this.draw(1);
    }
  }

  /** One fixed 20 Hz step. The only place the sim advances. */
  private tick(): void {
    if (this.round.done) return; // time ran out earlier in this frame
    const state = this.round.sim.state;
    this.prev = state; // never mutated by the sim: each step returns a new array
    const intent = this.driver.intent(this.round.tick, state, this.round.info.humanIdx);
    this.round.step(intent, this.driver === this.bot);
  }

  /** Round over: freeze, build the upload and send it. */
  private finish(): void {
    if (this.phase === "ended") return;
    this.phase = "ended";
    const upload = this.round.toUpload();
    if (!upload) {
      this.endPanel.show(["Round over", "", "Nothing was recorded (0 ticks).", "", "R  new round"]);
      return;
    }
    this.task = new UploadTask(upload, uploadRound);
    void this.send(this.task);
  }

  private async send(task: UploadTask): Promise<void> {
    const run = task.run();
    this.showEnd(); // "Uploading…"
    await run;
    // The player may have started a new round while the request was in flight.
    if (this.task === task && this.scene.isActive()) this.showEnd();
  }

  /** Redraws the end panel from the current state, so no key press can hide the upload result. */
  private showEnd(): void {
    const task = this.task;
    if (!task) return;
    const u = task.upload;
    this.endPanel.show([
      "Round over",
      "",
      `${u.n_ticks} ticks (${(u.n_ticks / TICK_HZ).toFixed(1)} s)  ·  ${uploadFileName(u)}`,
      u.bot ? `driven by bot (${u.bot}): not human data` : "driven by you",
      `AI guesser: ${this.guesserLabel()}`,
      "",
      task.message,
      "",
      `${task.canRetry ? "U  retry upload    " : ""}F  download file    G  guesser    R  new round`,
    ]);
  }

  private draw(alpha: number): void {
    const curr = this.round.sim.state;
    const s = interpolate(this.prev, curr, alpha, this.drawn);
    for (let i = 0; i < this.sprites.length; i++) {
      const o = i * STATE_STRIDE;
      const sprite = this.sprites[i];
      sprite.setPosition(s[o], s[o + 1]);
      // Rendering only: trig is fine here, the sim itself stays trig-free.
      const vx = curr[o + 2], vy = curr[o + 3];
      if (vx * vx + vy * vy > MIN_TURN_SPEED * MIN_TURN_SPEED) sprite.setRotation(Math.atan2(vy, vx));
    }

    const { seed, n, humanIdx, maxTicks, matchId, roundNo } = this.round.info;
    const h = humanIdx * STATE_STRIDE;
    this.debug.update(
      {
        tick: this.round.tick, maxTicks, seed, n, humanIdx, matchId, roundNo,
        driver: this.driver.name, guesser: this.guesserLabel(), fps: this.game.loop.actualFps,
      },
      s[h],
      s[h + 1],
    );
  }

  // ---------- settings kept across rounds ----------

  /** One match per page load: the same player for every round until reload (SPEC: match = same sheep player). */
  private matchId(): string {
    let id = this.registry.get(REG_MATCH) as string | undefined;
    if (!id) {
      id = `web-${randomU32().toString(16).padStart(8, "0")}`;
      this.registry.set(REG_MATCH, id);
    }
    return id;
  }

  private nextRoundNo(): number {
    const no = (this.registry.get(REG_ROUND_NO) as number | undefined) ?? 0;
    this.registry.set(REG_ROUND_NO, no + 1);
    return no;
  }

  /** Guesser picked with `G`: used from the next round on. */
  private guesserMode(): AiGuesserMode {
    return (this.registry.get(REG_GUESSER) as AiGuesserMode | undefined) ?? AI_GUESSER_MODES[0];
  }

  private guesserLabel(): string {
    const next = this.guesserMode();
    return next === this.roundGuesser ? next : `${this.roundGuesser} (next round: ${next})`;
  }

  // ---------- keys ----------

  private onToggleDebug(): void {
    this.debug.toggle();
    this.registry.set(REG_DEBUG, this.debug.visible);
  }

  private onToggleDriver(): void {
    this.driver = this.driver === this.player ? this.bot : this.player;
  }

  private onCycleGuesser(): void {
    const i = AI_GUESSER_MODES.indexOf(this.guesserMode());
    this.registry.set(REG_GUESSER, AI_GUESSER_MODES[(i + 1) % AI_GUESSER_MODES.length]);
    this.showEnd();
  }

  private onEndRound(): void {
    if (this.phase !== "playing") return;
    this.round.end();
    this.finish();
  }

  private onRetryUpload(): void {
    if (this.task?.canRetry) void this.send(this.task);
  }

  private onDownload(): void {
    if (this.task) downloadRound(this.task.upload);
  }

  private onRestart(): void {
    this.scene.restart();
  }
}
