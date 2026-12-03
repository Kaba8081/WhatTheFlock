import Phaser from "phaser";
import { type AiGuess, type ModelUpdate, type RoundEnd, type RoundStart, STATE_STRIDE, TICK_HZ, aiProbs } from "@sheep/protocol";
import { Sim } from "@sheep/sim";
import { RoundStream, type SheepClient } from "@sheep/client";
import { Bot } from "../game/bot";
import { DebugOverlay } from "../game/debug";
import { FlockView } from "../game/flockView";
import { mostLikely } from "../game/guess";
import { type IntentSource, Player } from "../game/input";
import { FixedLoop } from "../game/loop";
import { RoundRecorder } from "../game/round";
import { addRound, NO_SCORE, type Score } from "../game/score";
import { suspicionLevel, suspicionTint } from "../game/suspicion";
import { createField } from "../game/textures";
import { uploadRound } from "../game/upload";
import { UploadTask } from "../game/uploadTask";
import { errorText, nextMessage, nextRound, type RoundInit } from "../net/session";
import { Hud } from "../ui/hud";
import { type Result, showResult } from "../ui/result";
import type { LobbyData } from "./LobbyScene";

const DEBUG_REGISTRY_KEY = "debugOverlay";
const TRIED_TINT = 0x6b6b6b;
const YOU_COLOR = 0x6fdc8c;
const AI_COLOR = 0xff5a4f;
const RESULT_DELAY_MS = 1100;

/**
 * One round for the sheep player. `seed`, `n_sheep` and `human_idx` come from the server's `round_start`.
 * Every tick is streamed to the server and recorded, the result panel uploads the recording.
 */
export class SheepScene extends Phaser.Scene {
  private client!: SheepClient;
  private round!: RoundStart;
  private score: Score = NO_SCORE;
  private sim!: Sim;
  private stream!: RoundStream;
  private recorder!: RoundRecorder;
  private loop!: FixedLoop;
  private prev!: Float32Array;
  private view!: FlockView;
  private hud!: Hud;
  private debug!: DebugOverlay;
  private player!: Player;
  private bot!: Bot;
  private driver!: IntentSource;
  private humanIdx = 0;
  private ended = false;
  private alive = true;
  private result: Result | null = null;
  private youRing!: Phaser.GameObjects.Graphics;
  private youLabel!: Phaser.GameObjects.Text;
  private reticle!: Phaser.GameObjects.Graphics;
  private belief: Float32Array | null = null;
  private tried = new Set<number>();
  private picks: { tick: number; hit: boolean }[] = [];
  private suspicion: { tick: number; prob: number }[] = [];

  constructor() {
    super("SheepScene");
  }

  init(data: RoundInit): void {
    this.client = data.client;
    this.round = data.round;
    this.score = data.score;
    this.ended = false;
    this.alive = true;
    this.result = null;
    this.belief = null;
    this.tried = new Set();
    this.picks = [];
    this.suspicion = [];
  }

  create(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) throw new Error("SheepScene needs keyboard input");

    const { seed, n_sheep, human_idx, max_ticks } = this.round;
    if (human_idx == null) throw new Error("round_start has no human_idx: the sheep player must get one");
    this.humanIdx = human_idx;
    this.sim = new Sim(seed, n_sheep, human_idx);
    this.loop = new FixedLoop(1000 / TICK_HZ);
    this.prev = this.sim.state;
    this.player = new Player(keyboard);
    this.bot = new Bot(seed ^ 0xb07);
    this.driver = this.player;
    this.stream = new RoundStream(this.client, max_ticks);
    this.recorder = new RoundRecorder(this.round);

    createField(this, seed);
    this.view = new FlockView(this, n_sheep);
    this.youRing = this.add.graphics().setDepth(9);
    this.youRing.fillStyle(YOU_COLOR, 0.25).fillCircle(0, 0, 24).lineStyle(3, YOU_COLOR).strokeCircle(0, 0, 24);
    this.tweens.add({ targets: this.youRing, scale: 1.25, alpha: 0.6, duration: 700, yoyo: true, repeat: -1 });
    this.youLabel = this.add
      .text(0, 0, "you", { fontFamily: "Fredoka, sans-serif", fontSize: "16px", color: "#ffffff", stroke: "#1b2615", strokeThickness: 4 })
      .setOrigin(0.5, 1)
      .setDepth(30);
    this.reticle = this.add.graphics().setDepth(20).setVisible(false);
    this.reticle.lineStyle(3, AI_COLOR, 0.9).strokeCircle(0, 0, 22);
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) this.reticle.lineBetween(x * 16, y * 16, x * 30, y * 30);

    this.hud = new Hud({
      roundNo: this.round.round_no,
      mode: this.round.guesser_mode,
      maxTicks: max_ticks,
      guessTicks: this.round.ai_guess_ticks ?? [],
      score: this.score,
    });
    this.debug = new DebugOverlay(this);
    this.debug.setVisible(this.registry.get(DEBUG_REGISTRY_KEY) === true);

    const offClose = this.client.onClose(({ code, reason }) => this.onClose(`connection lost (${code} ${reason})`));
    const offEnd = this.client.on("round_end", (end) => this.onEnd(end));
    const offGuess = this.client.on("ai_guess", (m) => this.onGuess(m));
    keyboard.addCapture("F3");
    keyboard.on("keydown-F3", this.onToggleDebug, this);
    keyboard.on("keydown-B", this.onToggleDriver, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      keyboard.off("keydown-F3", this.onToggleDebug, this);
      keyboard.off("keydown-B", this.onToggleDriver, this);
      offClose();
      offEnd();
      offGuess();
      this.result?.close();
    });

    this.draw(0);
  }

  update(): void {
    // rawDelta is real elapsed time, Phaser's smoothed delta drops long frames and would slow the round down
    const alpha = this.loop.advance(this.game.loop.rawDelta, () => this.tick());
    this.draw(alpha);
  }

  /** One fixed 20 Hz step. The only place the sim advances. */
  private tick(): void {
    const tick = this.sim.tick;
    if (this.ended || tick >= this.round.max_ticks) {
      // the sim stopped: drawing prev -> state again every tick would replay the last step forever
      this.prev = this.sim.state;
      return;
    }
    const state = this.sim.state;
    const intent = this.driver.intent(tick, state, this.humanIdx);
    this.stream.push(tick, state, intent);
    this.prev = state;
    this.recorder.record(intent, this.sim.step(intent), this.driver === this.bot);
  }

  private draw(alpha: number): void {
    const s = this.view.draw(this.prev, this.sim.state, alpha);
    const n = this.round.n_sheep;
    this.view.sprites.forEach((sprite, i) => {
      if (this.tried.has(i)) sprite.setTint(TRIED_TINT).setAlpha(0.6);
      else sprite.setTint(this.belief ? suspicionTint(suspicionLevel(this.belief[i], n)) : 0xffffff);
    });

    const h = this.humanIdx * STATE_STRIDE;
    this.youRing.setPosition(s[h], s[h + 1]);
    this.youLabel.setPosition(s[h], s[h + 1] - 22);
    if (this.belief && !this.ended) {
      const top = mostLikely(this.belief) * STATE_STRIDE;
      // glide toward the top suspect so the reticle does not jump around
      this.reticle.setVisible(true);
      this.reticle.x += (s[top] - this.reticle.x) * 0.15;
      this.reticle.y += (s[top + 1] - this.reticle.y) * 0.15;
    }
    this.hud.setTick(this.sim.tick);

    this.debug.update(
      {
        tick: this.sim.tick,
        maxTicks: this.round.max_ticks,
        seed: this.round.seed,
        n,
        humanIdx: this.humanIdx,
        matchId: this.round.match_id,
        roundNo: this.round.round_no,
        guesser: this.round.guesser_mode,
        driver: this.driver.name,
        fps: this.game.loop.actualFps,
      },
      s[h],
      s[h + 1],
    );
  }

  private onGuess(m: AiGuess): void {
    this.recorder.recordGuess(m);
    this.belief = aiProbs(m);
    const prob = this.belief[this.humanIdx];
    this.suspicion.push({ tick: m.tick, prob });
    this.hud.setSuspicion(suspicionLevel(prob, this.round.n_sheep));
    if (m.pick == null) return;

    const hit = m.pick === this.humanIdx;
    this.picks.push({ tick: m.tick, hit });
    this.hud.useGuess(hit);
    this.guessEffect(m.pick, hit);
  }

  /** A ring drops onto the guessed sheep. A miss grays it out, a hit shakes the screen. */
  private guessEffect(idx: number, hit: boolean): void {
    const target = this.view.sprites[idx];
    const ring = this.add.graphics({ x: target.x, y: target.y }).setDepth(40);
    ring.lineStyle(5, AI_COLOR).strokeCircle(0, 0, 26);
    ring.setScale(4).setAlpha(0);
    this.tweens.add({
      targets: ring,
      scale: 1,
      alpha: 1,
      duration: 350,
      ease: "Cubic.easeIn",
      onComplete: () => {
        if (hit) {
          this.cameras.main.shake(350, 0.012);
          this.cameras.main.flash(250, 255, 80, 60);
        } else {
          this.tried.add(idx);
        }
        this.tweens.add({ targets: ring, alpha: 0, delay: 500, duration: 400, onComplete: () => ring.destroy() });
      },
    });
  }

  private onEnd(end: RoundEnd): void {
    this.ended = true;
    this.reticle.setVisible(false);
    // registered right away, the update can arrive before the result panel exists
    const modelUpdate: Promise<ModelUpdate> | null =
      this.round.guesser_mode === "dynamic" && end.reason !== "abort" ? nextMessage(this.client, "model_update") : null;
    modelUpdate?.catch(() => undefined);
    const upload = end.reason === "abort" ? null : this.recorder.toUpload(end);
    const score = addRound(this.score, end.reason);
    if (end.reason === "abort") this.alive = false;

    this.time.delayedCall(RESULT_DELAY_MS, () => {
      this.result = showResult({
        end,
        mode: this.round.guesser_mode,
        score,
        nSheep: this.round.n_sheep,
        maxTicks: this.round.max_ticks,
        maxGuesses: this.round.ai_guess_ticks?.length ?? this.picks.length,
        picks: this.picks,
        suspicion: this.suspicion,
        modelUpdate,
        task: upload && new UploadTask(upload, uploadRound),
        canContinue: this.alive,
        onNext: () => this.onNext(score),
        onLobby: () => this.toLobby(),
      });
    });
  }

  private onNext(score: Score): void {
    if (!this.alive) return this.toLobby();
    this.result?.setBusy(true);
    const next = nextRound(this.client);
    this.client.sendPlayAgain(); // the guesser stays the one picked in the lobby
    next.then(
      (round) => this.scene.restart({ client: this.client, round, score } satisfies RoundInit),
      (e) => {
        this.result?.setBusy(false);
        this.result?.setError(errorText(e));
      },
    );
  }

  private onClose(message: string): void {
    if (!this.alive) return;
    this.alive = false;
    if (!this.ended) {
      this.ended = true;
      this.scene.start("LobbyScene", { message: errorText(new Error(message)) } satisfies LobbyData);
      return;
    }
    this.result?.setError(`${message}. Go back to the lobby to play again.`);
  }

  private toLobby(): void {
    this.alive = false;
    this.client.close();
    this.scene.start("LobbyScene", {} satisfies LobbyData);
  }

  private onToggleDebug(): void {
    this.debug.toggle();
    this.registry.set(DEBUG_REGISTRY_KEY, this.debug.visible);
  }

  private onToggleDriver(): void {
    this.driver = this.driver === this.player ? this.bot : this.player;
  }
}
