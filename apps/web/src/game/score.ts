import type { RoundEnd } from "@sheep/protocol";

export type RoundWinner = "you" | "ai";

/** Who won each round of the match, in order. */
export type Score = readonly RoundWinner[];

export const NO_SCORE: Score = [];

/** Same rule as the server's `Match.finish_round`: a timeout is yours, a hit is the AI's, an abort is nobody's. */
export function addRound(score: Score, reason: RoundEnd["reason"]): Score {
  switch (reason) {
    case "timeout": return [...score, "you"];
    case "guess": return [...score, "ai"];
    case "abort": return score;
  }
}

export function tally(score: Score): { you: number; ai: number } {
  const you = score.filter((w) => w === "you").length;
  return { you, ai: score.length - you };
}
