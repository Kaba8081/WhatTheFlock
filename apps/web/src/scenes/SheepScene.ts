import Phaser from "phaser";
import { STATE_STRIDE, TICK_HZ } from "@sheep/protocol";
import { Sim } from "@sheep/sim";
import { Bot } from "../game/bot";
import { DebugOverlay } from "../game/debug";
import { type IntentSource, Player } from "../game/input";
import { FixedLoop, interpolate } from "../game/loop";
import { createField, ensureTextures, SHEEP_KEY } from "../game/textures";

const N_SHEEP = 30;
/** Below this speed a sheep keeps its last drawn rotation instead of snapping to an arbitrary one. */
const MIN_TURN_SPEED = 1;
const DEBUG_REGISTRY_KEY = "debugOverlay";

/** Uniform uint32 from the browser's CSPRNG. */
function randomU32(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

/**
 * Local, offline round for the sheep player. `seed` and `humanIdx` are rolled here for now; once the
 * server is wired in they come from `round_start` (SPEC §3: the server assigns them).
 */
export class SheepScene extends Phaser.Scene {
  private sim!: Sim;
  private seed = 0;
  private humanIdx = 0;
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

  create(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) throw new Error("SheepScene needs keyboard input");

    // Everything is set up here, not in field initialisers, so `scene.restart()` starts a clean round.
    this.seed = randomU32();
    this.humanIdx = Math.floor((randomU32() / 2 ** 32) * N_SHEEP);
    this.sim = new Sim(this.seed, N_SHEEP, this.humanIdx);
    this.loop = new FixedLoop(1000 / TICK_HZ);
    this.prev = this.sim.state;
    this.drawn = new Float32Array(this.sim.state.length);

    this.player = new Player(keyboard);
    this.bot = new Bot(this.seed ^ 0xb07);
    this.driver = this.player;

    ensureTextures(this);
    createField(this, this.seed);
    this.sprites = Array.from({ length: N_SHEEP }, () => this.add.image(0, 0, SHEEP_KEY).setDepth(10));
    this.debug = new DebugOverlay(this);
    this.debug.setVisible(this.registry.get(DEBUG_REGISTRY_KEY) === true); // survives `R`

    keyboard.addCapture("F3"); // stop the browser's own F3 (find in page)
    keyboard.on("keydown-F3", this.onToggleDebug, this);
    keyboard.on("keydown-B", this.onToggleDriver, this);
    keyboard.on("keydown-R", this.onRestart, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      keyboard.off("keydown-F3", this.onToggleDebug, this);
      keyboard.off("keydown-B", this.onToggleDriver, this);
      keyboard.off("keydown-R", this.onRestart, this);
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
    const state = this.sim.state;
    this.prev = state; // never mutated by the sim: each step returns a new array
    this.sim.step(this.driver.intent(this.sim.tick, state, this.humanIdx));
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
      { tick: this.sim.tick, seed: this.seed, n: N_SHEEP, humanIdx: this.humanIdx, driver: this.driver.name, fps: this.game.loop.actualFps },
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

  private onRestart(): void {
    this.scene.restart();
  }
}
