import { describe, expect, it, vi } from "vitest";
import { RoundRecorder } from "../src/game/round";
import { type UploadResult, UploadTask } from "../src/game/uploadTask";

function makeUpload() {
  const rec = new RoundRecorder({
    type: "round_start", match_id: "m", round_no: 0, seed: 1, n_sheep: 5, tick_hz: 20, max_ticks: 10,
    guesser_mode: "pretrained", human_idx: 2,
  });
  rec.record({ mx: 1, my: 0 }, new Float32Array(5 * 4));
  return rec.toUpload({
    type: "round_end", round_no: 0, end_tick: 1, reason: "timeout", human_idx: 2, human_guess: null, ai_guess: null,
  })!;
}

describe("UploadTask", () => {
  it("does not send again after a success", async () => {
    const send = vi.fn(async (): Promise<UploadResult> => ({ ok: true }));
    const task = new UploadTask(makeUpload(), send);
    await task.run();
    await task.run();
    expect(send).toHaveBeenCalledTimes(1);
    expect(task.status).toBe("done");
    expect(task.canRetry).toBe(false);
  });

  it("does not send twice while a request is in flight", async () => {
    let finish!: (r: UploadResult) => void;
    const send = vi.fn(() => new Promise<UploadResult>((resolve) => (finish = resolve)));
    const task = new UploadTask(makeUpload(), send);
    const first = task.run();
    await task.run();
    expect(send).toHaveBeenCalledTimes(1);
    expect(task.canRetry).toBe(false);
    finish({ ok: true });
    await first;
    expect(task.status).toBe("done");
  });

  it("keeps the failure reason and can be retried with the same round", async () => {
    const results: UploadResult[] = [{ ok: false, reason: "server answered HTTP 500" }, { ok: true }];
    const send = vi.fn(async () => results.shift()!);
    const upload = makeUpload();
    const task = new UploadTask(upload, send);
    await task.run();
    expect(task.canRetry).toBe(true);
    expect(task.message).toContain("HTTP 500");
    await task.run();
    expect(task.status).toBe("done");
    expect(send.mock.calls).toEqual([[upload], [upload]]);
  });
});
