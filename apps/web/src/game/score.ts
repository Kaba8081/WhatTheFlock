import type { RoundEnd } from "@sheep/protocol";

/** Rounds won in one match. */
export interface Score {
  readonly you: number;
  readonly ai: number;
}

export const NO_SCORE: Score = { you: 0, ai: 0 };

/** Same rule as the server's `Match.finish_round`: a timeout is yours, a hit is the AI's, an abort is nobody's. */
export function addRound(score: Score, reason: RoundEnd["reason"]): Score {
  switch (reason) {
    case "timeout": return { ...score, you: score.you + 1 };
    case "guess": return { ...score, ai: score.ai + 1 };
    case "abort": return score;
  }
}

export function scoreText({ you, ai }: Score): string {
  return `You ${you} – AI ${ai}`;
}
