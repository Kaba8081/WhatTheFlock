import {
  decodeServer,
  encode,
  makeInputs,
  makeState,
  PROTOCOL_VERSION,
  SIM_VERSION,
  ProtocolError,
  type GuesserMode,
  type Role,
  type ServerError,
  type ServerMessage,
  type Welcome,
} from "@sheep/protocol";

export type ServerType = ServerMessage["type"];
export type ServerEvent<T extends ServerType> = Extract<ServerMessage, { type: T }>;
/** Close code used when the server sends a frame that fails decoding. Browsers only allow 1000 and 3000-4999 from the client. */
export const CLOSE_BAD_FRAME = 4002;
export type CloseInfo = { code: number; reason: string };

export interface ConnectOptions {
  url: string; // Websocket endpoint
  role: Role;
  room: string;
  clientId: string;
  guesserMode?: GuesserMode; // Sheep only: the guesser to ask for. The server may use another, see `round_start`.
  simVersion?: number; // Sent in `hello`. Defaults to SIM_VERSION. The server rejects a mismatch.
  handshakeTimeoutMs?: number;
  WebSocket?: typeof WebSocket; // WebSocket implementation. Defaults to the global one (tests pass `ws`).
}

/** The server answered `hello` with a fatal `error` frame. */
export class ServerErrorException extends Error {
  readonly error: ServerError;
  constructor(error: ServerError) {
    super(`${error.code}: ${error.message}`);
    this.error = error;
  }
}

function frame(data: unknown): ArrayBuffer {
  if (!(data instanceof ArrayBuffer)) throw new ProtocolError("expected a binary frame");
  return data;
}

export class SheepClient {
  private handlers = new Map<ServerType, Set<(msg: any) => void>>();
  private closeHandlers = new Set<(info: CloseInfo) => void>();

  private ws: WebSocket;
  readonly welcome: Welcome;

  private constructor(ws: WebSocket, welcome: Welcome) {
    this.ws = ws;
    this.welcome = welcome;
    ws.onerror = null;
    ws.onmessage = (e) => this.dispatch(e.data);
    ws.onclose = (e) => this.closeHandlers.forEach((h) => h({ code: e.code, reason: e.reason }));
  }

  /** Open the socket, send `hello` and resolve once the server answers `welcome`. */
  static connect(opts: ConnectOptions): Promise<SheepClient> {
    const WS = opts.WebSocket ?? WebSocket;
    const ws = new WS(opts.url);
    ws.binaryType = "arraybuffer";

    return new Promise((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout>;
      const fail = (err: Error) => {
        clearTimeout(timer);
        ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
        ws.close();
        reject(err);
      };
      timer = setTimeout(() => fail(new Error("handshake timed out")), opts.handshakeTimeoutMs ?? 5000);

      ws.onopen = () =>
        ws.send(
          encode({
            type: "hello",
            protocol_version: PROTOCOL_VERSION,
            sim_version: opts.simVersion ?? SIM_VERSION,
            role: opts.role,
            room: opts.room,
            client_id: opts.clientId,
            guesser_mode: opts.guesserMode,
          }),
        );
      ws.onerror = () => fail(new Error(`cannot connect to ${opts.url}`));
      ws.onclose = (e) => fail(new Error(`closed during handshake (${e.code} ${e.reason})`));
      ws.onmessage = (e) => {
        let msg: ServerMessage;
        try {
          msg = decodeServer(frame(e.data));
        } catch (err) {
          return fail(err as Error);
        }
        if (msg.type === "error") return fail(new ServerErrorException(msg));
        if (msg.type !== "welcome") return fail(new ProtocolError(`expected welcome, got ${msg.type}`));
        clearTimeout(timer);
        resolve(new SheepClient(ws, msg));
      };
    });
  }

  /** Subscribe to one server message type. Returns an unsubscribe function. */
  on<T extends ServerType>(type: T, handler: (msg: ServerEvent<T>) => void): () => void {
    let set = this.handlers.get(type);
    if (!set) this.handlers.set(type, (set = new Set()));
    set.add(handler);
    return () => set.delete(handler);
  }

  onClose(handler: (info: CloseInfo) => void): () => void {
    this.closeHandlers.add(handler);
    return () => this.closeHandlers.delete(handler);
  }

  /** Sheep only. `sheep` is row-major `[n_sheep, STATE_STRIDE]`. */
  sendState(tick: number, sheep: Float32Array): void {
    this.requireRole("sheep", "sendState");
    this.ws.send(encode(makeState(tick, sheep)));
  }

  /** Sheep only. `moves` is row-major `[count, INPUT_STRIDE]`. */
  sendInputs(startTick: number, moves: Float32Array): void {
    this.requireRole("sheep", "sendInputs");
    this.ws.send(encode(makeInputs(startTick, moves)));
  }

  /** Sheep only. After `round_end`: ask for the next round of the same match, optionally with another guesser. */
  sendPlayAgain(guesserMode?: GuesserMode): void {
    this.requireRole("sheep", "sendPlayAgain");
    this.ws.send(encode({ type: "play_again", guesser_mode: guesserMode }));
  }

  /** Guesser only. */
  sendGuess(tick: number, sheepIdx: number): void {
    this.requireRole("guesser", "sendGuess");
    this.ws.send(encode({ type: "guess", tick, sheep_idx: sheepIdx }));
  }

  close(code = 1000, reason = ""): void {
    this.ws.close(code, reason);
  }

  private requireRole(role: Role, method: string): void {
    if (this.welcome.role !== role) throw new Error(`${method} requires role "${role}"`);
  }

  private dispatch(data: unknown): void {
    let msg: ServerMessage;
    try {
      msg = decodeServer(frame(data));
    } catch {
      this.ws.close(CLOSE_BAD_FRAME, "bad frame");
      return;
    }
    this.handlers.get(msg.type)?.forEach((h) => h(msg));
  }
}
