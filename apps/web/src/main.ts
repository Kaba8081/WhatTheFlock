import Phaser from "phaser";

new Phaser.Game({
  type: Phaser.AUTO,
  width: 1280,
  height: 720,
  parent: "app",
  backgroundColor: "#4a7c3a",
  scene: { create() { this.add.text(20, 20, "WhatTheFlock"); } },
});