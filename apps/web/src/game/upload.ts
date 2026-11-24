import { ApiClient, ApiError } from "@sheep/client";
import { encode, type RoundUpload } from "@sheep/protocol";
import { uploadFileName } from "./round";
import type { UploadResult } from "./uploadTask";

/**
 * Same origin by default: in dev, Vite proxies `/rounds` to the game server (see vite.config.ts), so the
 * browser never makes a cross-origin call. VITE_API_URL talks to a server directly, which then needs CORS.
 */
const api = new ApiClient(import.meta.env.VITE_API_URL ?? window.location.origin);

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
