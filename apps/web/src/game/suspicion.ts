import { type RoundEnd, TICK_HZ } from "@sheep/protocol";

const CALM = 0xffffff;
const ALARM = 0xff4a3d;

/** How much more likely than an average sheep, so 1 means the AI has no idea. */
export function relative(prob: number, nSheep: number): number {
  return prob * nSheep;
}

/** 0 for an average sheep or less, 1 for four times average or more. */
export function suspicionLevel(prob: number, nSheep: number): number {
  return Math.min(1, Math.max(0, (relative(prob, nSheep) - 1) / 3));
}

/** Sprite tint from white to red. */
export function suspicionTint(level: number): number {
  const mix = (shift: number) => {
    const a = (CALM >> shift) & 0xff;
    const b = (ALARM >> shift) & 0xff;
    return Math.round(a + (b - a) * level) << shift;
  };
  return mix(16) | mix(8) | mix(0);
}

export function suspicionWord(level: number): string {
  if (level < 0.15) return "Calm";
  if (level < 0.5) return "Watching";
  if (level < 0.85) return "Suspicious";
  return "Onto you";
}

export function resultText(end: RoundEnd, picks: number, maxGuesses: number): { title: string; detail: string } {
  const at = (end.end_tick / TICK_HZ).toFixed(1);
  if (end.reason === "guess") {
    return { title: "Caught!", detail: `The AI found you with guess ${picks} of ${maxGuesses}, after ${at} s.` };
  }
  if (end.reason === "timeout") {
    return { title: "You blended in!", detail: `The AI used ${picks} of ${maxGuesses} guesses and missed every time.` };
  }
  return { title: "Round aborted", detail: "The connection to the server stopped." };
}

function mean(values: Float32Array): number {
  let sum = 0;
  for (const v of values) sum += v;
  return values.length ? sum / values.length : 0;
}

/** One sentence on how the dynamic AI changed its mind about the player. */
export function learnSummary(base: Float32Array, adapted: Float32Array): string {
  const ratio = mean(adapted) / Math.max(mean(base), 1e-6);
  if (ratio > 1.05) return `After studying this round, the AI finds you ${ratio.toFixed(1)}x more suspicious than before.`;
  if (ratio < 0.95) return "After studying this round, the AI is less sure about you than before.";
  return "This round barely changed how the AI sees you.";
}

export function nextHeadText(next: "adapter" | "base", gain: number | null): string {
  if (next === "base") {
    return `Its last update did not help (gain ${gain?.toFixed(2)}), so next round it falls back to its original brain.`;
  }
  if (gain === null) return "Next round it plays with what it just learned about you.";
  return `Its last update helped (gain ${gain >= 0 ? "+" : ""}${gain.toFixed(2)}), so it keeps learning from you.`;
}
