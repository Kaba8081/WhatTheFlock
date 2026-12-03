import { encode, type RoundUpload } from "@sheep/protocol";

export class ApiError extends Error {
  readonly status: number;
  readonly body: string;
  constructor(status: number, body: string) {
    super(`HTTP ${status}: ${body}`);
    this.status = status;
    this.body = body;
  }
}

/** Plain HTTP endpoints of the game server. */
export class ApiClient {
  private base: string;
  private fetchFn: typeof fetch;

  constructor(baseUrl: string, fetchFn: typeof fetch = (...args) => globalThis.fetch(...args)) {
    this.fetchFn = fetchFn;
    this.base = baseUrl.replace(/\/+$/, "");
  }

  /** WebSocket endpoint that matches this base URL. Pass it to `SheepClient.connect`. */
  get wsUrl(): string {
    return this.base.replace(/^http/, "ws") + "/ws";
  }

  /** GET /health */
  async health(): Promise<{ status: string }> {
    const res = await this.fetchFn(`${this.base}/health`);
    if (!res.ok) throw new ApiError(res.status, await res.text());
    return res.json();
  }

  /** POST /rounds with a msgpack `round_upload` body. Throws `ProtocolError` if the arrays do not match the layout. */
  async uploadRound(round: RoundUpload): Promise<void> {
    const res = await this.fetchFn(`${this.base}/rounds`, {
      method: "POST",
      headers: { "content-type": "application/msgpack" },
      body: encode(round),
    });
    if (!res.ok) throw new ApiError(res.status, await res.text());
  }
}
