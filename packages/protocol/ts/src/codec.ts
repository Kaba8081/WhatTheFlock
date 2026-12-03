// msgpack codec for the sheep protocol (browser + Node).
// One WebSocket binary frame == one msgpack map == one message.
// Float arrays travel as msgpack `bin` of packed little-endian float32 (f32le).
import { Decoder, Encoder } from "@msgpack/msgpack";
import { INPUT_STRIDE, STATE_STRIDE } from "./generated/constants";
import type {
  AiGuess,
  ClientMessage,
  Inputs,
  RoundUpload,
  ServerMessage,
  SheepProtocol,
  State,
} from "./generated/messages";

// Float32Array uses platform byte order; the wire is little-endian. Every
// realistic target (x86, ARM browsers/Node) is LE — fail loudly if not.
if (new Uint8Array(new Uint16Array([1]).buffer)[0] !== 1) {
  throw new Error("@sheep/protocol requires a little-endian platform");
}

export class ProtocolError extends globalThis.Error { }

const encoder = new Encoder({ ignoreUndefined: true });
const decoder = new Decoder();

const CLIENT_TYPES = new Set(["hello", "state", "inputs", "guess", "play_again"]);
const SERVER_TYPES = new Set(["welcome", "error", "round_start", "state", "ai_guess", "round_end", "model_update"]);
const ALL_TYPES = new Set([...CLIENT_TYPES, ...SERVER_TYPES, "round_upload"]);

// ---------- float32 <-> bin ----------

/** Zero-copy view of a Float32Array as bytes for a msgpack `bin` field. */
export function f32ToBin(a: Float32Array): Uint8Array {
  return new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
}

/**
 * Bytes from a decoded `bin` field -> Float32Array.
 * Zero-copy when aligned; msgpack often hands back views at odd offsets,
 * which Float32Array cannot wrap, so those get copied.
 */
export function binToF32(b: Uint8Array): Float32Array {
  if (b.byteLength % 4 !== 0) throw new ProtocolError(`bin length ${b.byteLength} is not a multiple of 4`);
  if (b.byteOffset % 4 === 0) return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
  return new Float32Array(new Uint8Array(b).buffer);
}

// ---------- encode ----------

// msgpack types its output as Uint8Array<ArrayBufferLike>, but WebSocket.send and fetch only accept a
// plain ArrayBuffer. The encoder always allocates one, so this check never copies in practice.
const isPlainBytes = (b: Uint8Array): b is Uint8Array<ArrayBuffer> => b.buffer instanceof ArrayBuffer;

export function encode(msg: SheepProtocol): Uint8Array<ArrayBuffer> {
  checkLayout(msg);
  const out = encoder.encode(msg);
  return isPlainBytes(out) ? out : new Uint8Array(out);
}

// ---------- decode ----------

function decodeAs<T extends SheepProtocol>(bytes: Uint8Array | ArrayBuffer, allowed: Set<string>): T {
  const raw = decoder.decode(bytes) as { type?: unknown } | null;
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new ProtocolError("message is not a msgpack map");
  }
  if (typeof raw.type !== "string" || !allowed.has(raw.type)) {
    throw new ProtocolError(`unexpected message type: ${String(raw.type)}`);
  }
  const msg = raw as T;
  checkLayout(msg);
  return msg;
}

/** Use in the browser for frames coming from the server. */
export const decodeServer = (b: Uint8Array | ArrayBuffer) => decodeAs<ServerMessage>(b, SERVER_TYPES);
/** Use in Node tooling / tests for frames a client would send. */
export const decodeClient = (b: Uint8Array | ArrayBuffer) => decodeAs<ClientMessage>(b, CLIENT_TYPES);
/** Any message incl. RoundUpload files. */
export const decodeAny = (b: Uint8Array | ArrayBuffer) => decodeAs<SheepProtocol>(b, ALL_TYPES);

// ---------- layout checks (cheap; full validation is server-side via Pydantic) ----------

function expectBin(name: string, b: unknown, floats: number): void {
  if (!(b instanceof Uint8Array)) throw new ProtocolError(`${name} must be bin`);
  if (b.byteLength !== floats * 4) {
    throw new ProtocolError(`${name}: expected ${floats} f32 (${floats * 4} B), got ${b.byteLength} B`);
  }
}

function checkLayout(msg: SheepProtocol): void {
  switch (msg.type) {
    case "state":
      return expectBin("state.data", msg.data, msg.n_sheep * STATE_STRIDE);
    case "inputs":
      return expectBin("inputs.data", msg.data, msg.count * INPUT_STRIDE);
    case "ai_guess":
      return expectBin("ai_guess.probs", msg.probs, msg.n_sheep);
    case "model_update":
      expectBin("model_update.weight_delta", msg.weight_delta, msg.hidden * msg.hidden);
      expectBin("model_update.base_curve", msg.base_curve, msg.n_points);
      return expectBin("model_update.adapted_curve", msg.adapted_curve, msg.n_points);
    case "round_upload":
      expectBin("round_upload.states", msg.states, msg.n_ticks * msg.n_sheep * STATE_STRIDE);
      return expectBin("round_upload.inputs", msg.inputs, msg.n_ticks * INPUT_STRIDE);
  }
}

// ---------- convenience builders / views ----------

function rows(what: string, a: Float32Array, stride: number): number {
  if (a.length % stride !== 0) throw new ProtocolError(`${what}: length ${a.length} is not a multiple of ${stride}`);
  return a.length / stride;
}

export function makeState(tick: number, sheep: Float32Array): State {
  return { type: "state", tick, n_sheep: rows("state", sheep, STATE_STRIDE), data: f32ToBin(sheep) };
}

export function makeInputs(startTick: number, moves: Float32Array): Inputs {
  return { type: "inputs", start_tick: startTick, count: rows("inputs", moves, INPUT_STRIDE), data: f32ToBin(moves) };
}

/** [n_sheep * 4] flat array, row-major [sheep][x, y, vx, vy]. */
export const stateArray = (m: State): Float32Array => binToF32(m.data);
export const aiProbs = (m: AiGuess): Float32Array => binToF32(m.probs);
/** [n_ticks * n_sheep * 4] flat array. */
export const uploadStates = (m: RoundUpload): Float32Array => binToF32(m.states);
export const uploadInputs = (m: RoundUpload): Float32Array => binToF32(m.inputs);
