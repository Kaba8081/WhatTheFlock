import Phaser from "phaser";
import { STATE_STRIDE, TICK_HZ, type RoundStart } from "@sheep/protocol";
import { Sim } from "@sheep/sim";
import type { SheepClient } from "@sheep/client";
import { Bot } from "../game/bot";
import { DebugOverlay } from "../game/debug";
import { type IntentSource, Player } from "../game/input";
import { FixedLoop, interpolate } from "../game/loop";
import { RoundRecorder } from "../game/round";
import { addRound, NO_SCORE, type Score } from "../game/score";
import { createField, ensureTextures, SHEEP_KEY } from "../game/textures";
import { type LobbyData } from "./LobbyScene";
import { type ResultData } from "./ResultScene";
import { errorText, type RoundInit } from "../net/session";
import { RoundStream } from "../net/stream";
import { pickedSheep } from "../game/guess";
import { uploadRound } from "../game/upload";
import { UploadTask } from "../game/uploadTask";

/** Below this speed a sheep keeps its last drawn rotation instead of snapping to an arbitrary one. */
const MIN_TURN_SPEED = 1;
const DEBUG_REGISTRY_KEY = "debugOverlay";
const GUESSED_TINT = 0xff5555; // sheep the AI already tried

/**
 * One round for the sheep player. `seed`, `n_sheep` and `human_idx` come from the server's `round_start`.
 * Every tick is streamed to the server and recorded; the recording is uploaded from the result screen.
 */
export class SheepScene extends Phaser.Scene {
  private sim!: Sim;
  private client!: SheepClient;
  private round!: RoundStart;
  private score: Score = NO_SCORE;
  private stream!: RoundStream;
  private recorder!: RoundRecorder;
  private ended = false;
  private offClose: () => void = () => { };
  private seed = 0;
  private humanIdx = 0;
  private nSheep = 0;
  private loop!: FixedLoop;
  /** State before the last step. With `sim.state` it brackets the frame being drawn. */
  private prev!: Float32Array;
  private drawn!: Float32Array;
  private sprites: Phaser.GameObjects.Image[] = [];
  private player!: Player;
  private bot!: Bot;
  private driver!: IntentSource;
  private debug!: DebugOverlay;

  constructor() {
    super("SheepScene");
  }

  init(data: RoundInit): void {
    this.client = data.client;
    this.round = data.round;
    this.score = data.score;
    this.ended = false;
  }

  create(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) throw new Error("SheepScene needs keyboard input");

    // Everything is set up here, not in field initialisers, so `scene.restart()` starts a clean round.
    const { seed, n_sheep, human_idx } = this.round;
    if (human_idx == null)
      throw new Error("round_start has no human_idx: the sheep player must get one");
    this.seed = seed;
    this.nSheep = n_sheep;
    this.humanIdx = human_idx;
    this.sim = new Sim(seed, n_sheep, human_idx);
    this.loop = new FixedLoop(1000 / TICK_HZ);
    this.prev = this.sim.state;
    this.drawn = new Float32Array(this.sim.state.length);

    this.player = new Player(keyboard);
    this.bot = new Bot(this.seed ^ 0xb07);
    this.driver = this.player;
    this.stream = new RoundStream(this.client, this.round.max_ticks);
    this.recorder = new RoundRecorder(this.round);

    ensureTextures(this);
    createField(this, this.seed);
    this.sprites = Array.from({ length: this.nSheep }, () => this.add.image(0, 0, SHEEP_KEY).setDepth(10));
    this.debug = new DebugOverlay(this);
    this.debug.setVisible(this.registry.get(DEBUG_REGISTRY_KEY) === true);
    this.offClose = this.client.onClose(({ code, reason }) => {
      if (this.ended) return;
      this.ended = true;
      const message = errorText(new Error(`connection lost (${code} ${reason})`));
      this.scene.start("LobbyScene", { message } satisfies LobbyData);
    });
    const offEnd = this.client.on("round_end", (end) => {
      this.ended = true;
      // An aborted round is not a finished episode: the server drops it too.
      const upload = end.reason === "abort" ? null : this.recorder.toUpload(end);
      const task = upload && new UploadTask(upload, uploadRound);
      this.scene.start("ResultScene", {
        client: this.client,
        end,
        mode: this.round.guesser_mode,
        score: addRound(this.score, end.reason),
        task,
      } satisfies ResultData);
    });
    const offGuess = this.client.on("ai_guess", (m) => {
      this.recorder.recordGuess(m);
      this.sprites[pickedSheep(m)]?.setTint(GUESSED_TINT);
    });

    keyboard.addCapture("F3");
    keyboard.on("keydown-F3", this.onToggleDebug, this);
    keyboard.on("keydown-B", this.onToggleDriver, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      keyboard.off("keydown-F3", this.onToggleDebug, this);
      keyboard.off("keydown-B", this.onToggleDriver, this);
      this.offClose();
      offEnd();
      offGuess();
    });

    this.draw(0);
  }

  update(): void {
    // rawDelta is real elapsed time. Phaser's smoothed `delta` drops long frames, which would slow the
    // round below 20 Hz real time whenever the frame rate dips. FixedLoop caps catch-up on its own.
    const alpha = this.loop.advance(this.game.loop.rawDelta, () => this.tick());
    this.draw(alpha);
  }

  /** One fixed 20 Hz step. The only place the sim advances. */
  private tick(): void {
    const tick = this.sim.tick;
    if (this.ended || tick >= this.round.max_ticks)
      return;  // round over: wait for the result screen

    const state = this.sim.state;
    const intent = this.driver.intent(tick, state, this.humanIdx);

    this.stream.push(tick, state, intent);
    this.prev = state;
    this.recorder.record(intent, this.sim.step(intent), this.driver === this.bot);
  }

  private draw(alpha: number): void {
    const curr = this.sim.state;
    const s = interpolate(this.prev, curr, alpha, this.drawn);
    for (let i = 0; i < this.sprites.length; i++) {
      const o = i * STATE_STRIDE;
      const sprite = this.sprites[i];
      sprite.setPosition(s[o], s[o + 1]);
      // Rendering only: trig is fine here, the sim itself stays trig-free.
      const vx = curr[o + 2], vy = curr[o + 3];
      if (vx * vx + vy * vy > MIN_TURN_SPEED * MIN_TURN_SPEED) sprite.setRotation(Math.atan2(vy, vx));
    }

    const h = this.humanIdx * STATE_STRIDE;
    this.debug.update(
      {
        tick: this.sim.tick,
        maxTicks: this.round.max_ticks,
        seed: this.seed,
        n: this.nSheep,
        humanIdx: this.humanIdx,
        matchId: this.round.match_id,
        roundNo: this.round.round_no,
        guesser: this.round.guesser_mode,
        driver: this.driver.name,
        fps: this.game.loop.actualFps
      },
      s[h],
      s[h + 1],
    );
  }

  private onToggleDebug(): void {
    this.debug.toggle();
    this.registry.set(DEBUG_REGISTRY_KEY, this.debug.visible);
  }

  private onToggleDriver(): void {
    this.driver = this.driver === this.player ? this.bot : this.player;
  }
}
