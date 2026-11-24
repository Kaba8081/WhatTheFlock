import { SheepClient } from "@sheep/client";
import type { RoundStart } from "@sheep/protocol";
import { guesserSelection } from "../game/guesserChoice";

const WS_URL: string = import.meta.env.VITE_WS_URL ?? "ws://localhost:8000/ws";
const ROOM = "solo"; // TODO: rooms
const CLIENT_ID = crypto.randomUUID(); // TODO: Persist across page loads

export interface RoundInit {
  client: SheepClient;
  round: RoundStart;
}

/**
 * Resolves with the next `round_start`.
 * Rejects if the socket closes first.
 * Call again for the next round.
 */
export function nextRound(client: SheepClient): Promise<RoundStart> {
  return new Promise((resolve, reject) => {
    const done = () => {
      offRound();
      offClose();
    };

    const offRound = client.on("round_start", (m) => {
      done();
      resolve(m);
    });
    const offClose = client.onClose(({ code, reason }) => {
      done();
      reject(new Error(`connection closed before round_start (${code} ${reason})`));
    });
  });
}

/**
 * Connect (hello -> welcome) and wait for the first `round_start`.
 * The handler is added right after `connect` resolves, before the next frame event can fire.
 */
export async function joinRound(): Promise<RoundInit> {
  const client = await SheepClient.connect({
    url: WS_URL,
    role: "sheep",
    room: ROOM,
    clientId: CLIENT_ID,
    guesserMode: guesserSelection.current,
  });

  try {
    return { client, round: await nextRound(client) };
  } catch (e) {
    client.close();
    throw e;
  }
}

// TODO: Create an error popup / handler
export function showError(err: unknown): void {
  console.error(err);
  const el = document.createElement("div");
  el.style.cssText = "position:fixed;top:8px;left:8px;padding:6px 10px;background:#000c;color:#fff;font:14px monospace";
  el.textContent = err instanceof Error ? err.message : String(err);
  document.body.append(el);
}