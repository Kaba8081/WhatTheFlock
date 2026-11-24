import Phaser from "phaser";
import { ARENA_H, ARENA_W } from "@sheep/sim";
import { joinRound, showError } from "./net/session";
import { SheepScene } from "./scenes/SheepScene";
import { ResultScene } from "./scenes/ResultScene";

joinRound().then((init) => {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    width: ARENA_W,
    height: ARENA_H,
    parent: "app",
    backgroundColor: "#2b3d22",
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    scene: [],
  });

  game.scene.add("SheepScene", SheepScene, true, init);
  game.scene.add("ResultScene", ResultScene);
}, showError);