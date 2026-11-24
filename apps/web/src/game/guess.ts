import { aiProbs, type AiGuess } from "@sheep/protocol";

/** Index of the sheep an `ai_guess` points at: the largest probability. */
export function pickedSheep(m: AiGuess): number {
  const p = aiProbs(m);
  let best = 0;
  for (let i = 1; i < p.length; i++) if (p[i] > p[best]) best = i;
  return best;
}