import type { GuesserMode } from "@sheep/protocol";
import type { Score } from "../game/score";
import { suspicionWord } from "../game/suspicion";
import { el, setScreen } from "./dom";

const MODE_NAMES: Record<GuesserMode, string> = {
  human: "Human", random: "Random AI", pretrained: "Pre-trained AI", dynamic: "Dynamic AI",
};

export function historyDots(score: Score): HTMLElement {
  return el("div", "history", ...score.map((winner) => el("i", winner)));
}

/** Timer bar with a marker per ai guess, the guesses left, the round history and the suspicion meter. */
export class Hud {
  private readonly fill: HTMLElement;
  private readonly marks: HTMLElement[];
  private readonly dots: HTMLElement[];
  private readonly meterFill: HTMLElement;
  private readonly meterWord: HTMLElement;
  private readonly root: HTMLElement;
  private readonly maxTicks: number;
  private used = 0;

  constructor(opts: { roundNo: number; mode: GuesserMode; maxTicks: number; guessTicks: number[]; score: Score }) {
    this.maxTicks = opts.maxTicks;
    this.fill = el("div", "fill");
    this.marks = opts.guessTicks.map((tick, i) => {
      const mark = el("span", "mark", String(i + 1));
      mark.style.left = `${(tick / opts.maxTicks) * 100}%`;
      return mark;
    });
    this.dots = opts.guessTicks.map(() => el("i"));
    this.meterFill = el("div");
    this.meterWord = el("b", "", "Calm");

    this.root = el(
      "div",
      "hud",
      el(
        "div",
        "hud-row",
        el("div", "panel chip", `Round ${opts.roundNo + 1}`),
        el("div", "panel chip", MODE_NAMES[opts.mode]),
        el("div", "timer", this.fill, ...this.marks),
        el("div", "panel chip guesses", "AI guesses", ...this.dots),
        el("div", "panel chip", historyDots(opts.score)),
      ),
      el("div", "panel meter", "AI suspicion of you", el("div", "bar", this.meterFill), this.meterWord),
    );
    setScreen(this.root, el("div", "panel hint", "WASD to move. Blend in with the flock."));
  }

  setTick(tick: number): void {
    this.fill.style.width = `${Math.min(1, tick / this.maxTicks) * 100}%`;
  }

  /** `level` from 0 to 1, see suspicionLevel. */
  setSuspicion(level: number): void {
    this.meterFill.style.width = `${level * 100}%`;
    this.meterWord.textContent = suspicionWord(level);
  }

  useGuess(hit: boolean): void {
    this.marks[this.used]?.classList.add(hit ? "used" : "missed");
    this.dots[this.used]?.classList.add("spent");
    this.used++;
    this.toast(hit ? "Found you!" : "Missed!");
  }

  get guessesUsed(): number {
    return this.used;
  }

  private toast(text: string): void {
    const node = el("div", "toast", text);
    this.root.parentElement?.append(node);
    node.addEventListener("animationend", () => node.remove());
  }
}
