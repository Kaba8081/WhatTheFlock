import { type ServerEvent, type ServerType, SheepClient } from "@sheep/client";
import type { GuesserMode, RoundStart } from "@sheep/protocol";
import { NO_SCORE, type Score } from "../game/score";

const WS_URL: string = import.meta.env.VITE_WS_URL ?? "ws://localhost:8000/ws";
const ROOM = "solo"; // TODO: rooms
const CLIENT_ID = crypto.randomUUID(); // TODO: Persist across page loads

export interface RoundInit {
  client: SheepClient;
  round: RoundStart;
  /** Score of the match before this round. */
  score: Score;
}

/** Resolves with the next message of `type`. Rejects if the socket closes first. */
export function nextMessage<T extends ServerType>(client: SheepClient, type: T): Promise<ServerEvent<T>> {
  return new Promise((resolve, reject) => {
    const done = () => {
      off();
      offClose();
    };
    const off = client.on(type, (m) => {
      done();
      resolve(m);
    });
    const offClose = client.onClose(({ code, reason }) => {
      done();
      reject(new Error(`connection closed before ${type} (${code} ${reason})`));
    });
  });
}

/** Resolves with the next `round_start`. Call again for the next round. */
export function nextRound(client: SheepClient): Promise<RoundStart> {
  return nextMessage(client, "round_start");
}

/**
 * Connect (hello -> welcome) and wait for the first `round_start` of a new match.
 * `mode` is a request: `round.guesser_mode` is what the server reports.
 * The handler is added right after `connect` resolves, before the next frame event can fire.
 */
export async function joinMatch(mode: GuesserMode): Promise<RoundInit> {
  const client = await SheepClient.connect({
    url: WS_URL,
    role: "sheep",
    room: ROOM,
    clientId: CLIENT_ID,
    guesserMode: mode,
  });

  try {
    return { client, round: await nextRound(client), score: NO_SCORE };
  } catch (e) {
    client.close();
    throw e;
  }
}

/** Logs an error and returns the text to show the player. */
export function errorText(err: unknown): string {
  console.error(err);
  return err instanceof Error ? err.message : String(err);
}
