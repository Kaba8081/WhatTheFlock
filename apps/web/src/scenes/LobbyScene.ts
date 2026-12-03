import Phaser from "phaser";
import { type GuesserMode, TICK_HZ } from "@sheep/protocol";
import { Sim } from "@sheep/sim";
import { Bot } from "../game/bot";
import { FlockView } from "../game/flockView";
import { FixedLoop } from "../game/loop";
import { createField } from "../game/textures";
import { errorText, joinMatch } from "../net/session";
import { type Lobby, showLobby } from "../ui/lobby";

const N_SHEEP = 30;

export interface LobbyData {
  /** Why the player is back here, if something went wrong. */
  message?: string;
}

/** The start screen: a flock grazing in the background, nothing connects until the player picks an AI. */
export class LobbyScene extends Phaser.Scene {
  private lobby!: Lobby;
  private connecting = false;
  private message = "";
  private sim!: Sim;
  private bot!: Bot;
  private loop!: FixedLoop;
  private prev!: Float32Array;
  private view!: FlockView;

  constructor() {
    super("LobbyScene");
  }

  init(data: LobbyData): void {
    this.connecting = false;
    this.message = data.message ?? "";
  }

  create(): void {
    const seed = Math.floor(Math.random() * 2 ** 32);
    createField(this, seed);
    this.sim = new Sim(seed, N_SHEEP, 0);
    this.bot = new Bot(seed);
    this.loop = new FixedLoop(1000 / TICK_HZ);
    this.prev = this.sim.state;
    this.view = new FlockView(this, N_SHEEP);
    this.lobby = showLobby((mode) => this.connect(mode), this.message);
  }

  update(): void {
    const alpha = this.loop.advance(this.game.loop.rawDelta, () => {
      this.prev = this.sim.state;
      this.sim.step(this.bot.intent(this.sim.tick, this.sim.state, 0));
    });
    this.view.draw(this.prev, this.sim.state, alpha);
  }

  private connect(mode: GuesserMode): void {
    if (this.connecting) return;
    this.connecting = true;
    this.lobby.setStatus("Connecting...", true);
    joinMatch(mode).then(
      (init) => this.scene.start("SheepScene", init),
      (e) => {
        this.connecting = false;
        this.lobby.setStatus(errorText(e), false);
      },
    );
  }
}
