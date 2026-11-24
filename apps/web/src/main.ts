import Phaser from "phaser";
import { ARENA_H, ARENA_W } from "@sheep/sim";
import { LobbyScene } from "./scenes/LobbyScene";
import { ResultScene } from "./scenes/ResultScene";
import { SheepScene } from "./scenes/SheepScene";

new Phaser.Game({
  type: Phaser.AUTO,
  width: ARENA_W,
  height: ARENA_H,
  parent: "app",
  backgroundColor: "#2b3d22",
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  // The first scene starts by itself.
  scene: [LobbyScene, SheepScene, ResultScene],
});
