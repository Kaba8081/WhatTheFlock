import { ApiClient, ApiError } from "@sheep/client";
import { encode, type RoundUpload } from "@sheep/protocol";
import { uploadFileName } from "./round";

/**
 * Same origin by default: in dev, Vite proxies `/rounds` to the game server (see vite.config.ts), so the
 * browser never makes a cross-origin call. Set VITE_API_URL to talk to a server elsewhere.
 */
const api = new ApiClient(import.meta.env.VITE_API_URL ?? window.location.origin);

export type UploadResult = { ok: true } | { ok: false; reason: string };

/** POST /rounds. Never throws: the caller shows the reason and offers the download instead. */
export async function uploadRound(upload: RoundUpload): Promise<UploadResult> {
  try {
    await api.uploadRound(upload);
    return { ok: true };
  } catch (e) {
    if (e instanceof ApiError) {
      return { ok: false, reason: e.status === 404 ? "server has no POST /rounds yet (404)" : `server answered HTTP ${e.status}` };
    }
    return { ok: false, reason: e instanceof Error ? e.message : String(e) };
  }
}

/** Saves the round as `<match_id>-r<round_no>.msgpack`, byte-identical to what the upload sends. */
export function downloadRound(upload: RoundUpload): void {
  const url = URL.createObjectURL(new Blob([encode(upload)], { type: "application/msgpack" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = uploadFileName(upload);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
