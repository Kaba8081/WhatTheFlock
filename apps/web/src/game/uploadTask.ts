import type { RoundUpload } from "@sheep/protocol";

export type UploadResult = { ok: true } | { ok: false; reason: string };
export type UploadStatus = "idle" | "sending" | "done" | "failed";

/** Uploads one finished round. A round is stored once: after a success, or while in flight, `run` does nothing. */
export class UploadTask {
  readonly upload: RoundUpload;
  private readonly send: (upload: RoundUpload) => Promise<UploadResult>;
  private current: UploadStatus = "idle";
  private failure = "";

  constructor(upload: RoundUpload, send: (upload: RoundUpload) => Promise<UploadResult>) {
    this.upload = upload;
    this.send = send;
  }

  get status(): UploadStatus {
    return this.current;
  }

  get canRetry(): boolean {
    return this.current === "failed";
  }

  /** For the end panel. */
  get message(): string {
    switch (this.current) {
      case "idle": return "";
      case "sending": return "Uploading…";
      case "done": return "Uploaded to the server.";
      case "failed": return `Upload failed: ${this.failure}`;
    }
  }

  async run(): Promise<void> {
    if (this.current === "sending" || this.current === "done") return;
    this.current = "sending";
    const result = await this.send(this.upload);
    this.current = result.ok ? "done" : "failed";
    this.failure = result.ok ? "" : result.reason;
  }
}
