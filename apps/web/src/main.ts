import Phaser from "phaser";
import { ARENA_H, ARENA_W } from "@sheep/sim";
import { SheepScene } from "./scenes/SheepScene";

new Phaser.Game({
  type: Phaser.AUTO,
  width: ARENA_W,
  height: ARENA_H,
  parent: "app",
  backgroundColor: "#2b3d22",
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [SheepScene],
});
