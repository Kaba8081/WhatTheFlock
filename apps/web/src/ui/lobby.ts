import type { GuesserMode } from "@sheep/protocol";
import { el, setScreen } from "./dom";

const MODES: readonly { mode: GuesserMode; title: string; text: string }[] = [
  { mode: "pretrained", title: "Pre-trained AI", text: "Trained on thousands of fake players. It knows how a sheep driven by keys moves." },
  { mode: "dynamic", title: "Dynamic AI", text: "Starts the same, then studies every round you play and learns how you move." },
];

export interface Lobby {
  setStatus(text: string, busy: boolean): void;
}

export function showLobby(onPick: (mode: GuesserMode) => void, message = ""): Lobby {
  const status = el("p", "status", message);
  const cards = MODES.map(({ mode, title, text }) => {
    const card = el("button", "mode", el("h2", "", title), el("p", "", text));
    card.type = "button";
    card.addEventListener("click", () => onPick(mode));
    return card;
  });

  setScreen(
    el(
      "div",
      "center",
      el(
        "div",
        "panel lobby",
        el("h1", "", "What", el("span", "", "The"), "Flock"),
        el("p", "tagline", "One of these sheep is you. Can the AI tell which?"),
        el(
          "div",
          "how",
          el("div", "", el("b", "", "Move"), "WASD steers your sheep, it moves just like the others."),
          el("div", "", el("b", "", "Blend in"), "Watch the red tint: that is who the AI suspects right now."),
          el("div", "", el("b", "", "Survive"), "The AI gets 3 guesses per round. Dodge them all to win."),
        ),
        el("div", "modes", ...cards),
        status,
      ),
    ),
  );

  return {
    setStatus(text, busy) {
      status.textContent = text;
      cards.forEach((c) => (c.disabled = busy));
    },
  };
}
