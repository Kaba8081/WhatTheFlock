import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  decodeAny,
  encode,
  makeState,
  PROTOCOL_VERSION,
  stateArray,
  aiProbs,
  f32ToBin,
  type RoundUpload,
} from "@sheep/protocol";
import { ApiClient, ApiError, CLOSE_BAD_FRAME, ServerErrorException, SheepClient } from "../src";
import { startMock, type MockServer } from "./mockServer";

let mock: MockServer;
const open: SheepClient[] = [];

async function connect(role: "sheep" | "guesser" = "sheep") {
  const c = await SheepClient.connect({ url: mock.url, role, room: "r1", clientId: "c1" });
  open.push(c);
  return c;
}
const until = (cond: () => boolean) => vi.waitFor(() => expect(cond()).toBe(true));

beforeEach(async () => {
  mock = await startMock();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await mock.close();
});

describe("handshake", () => {
  it("resolves with the welcome message", async () => {
    const c = await connect("guesser");
    expect(c.welcome).toEqual({ type: "welcome", player_id: "p1", role: "guesser", room: "r1" });
  });

  it("rejects with ServerErrorException on a fatal error", async () => {
    await mock.close();
    const error = { type: "error", code: "protocol_mismatch", message: "old client", fatal: true } as const;
    mock = await startMock({ rejectHello: error });
    const err = await SheepClient.connect({ url: mock.url, role: "sheep", room: "r", clientId: "c" }).catch((e) => e);
    expect(err).toBeInstanceOf(ServerErrorException);
    expect(err.error).toEqual(error);
  });

  it("sends hello first with the protocol version", async () => {
    const hello: unknown[] = [];
    const WS = class extends WebSocket {
      send(data: any) {
        hello.push(decodeAny(data));
        super.send(data);
      }
    };
    const c = await SheepClient.connect({
      url: mock.url, role: "sheep", room: "r1", clientId: "c1", guesserMode: "random", simVersion: 3, WebSocket: WS,
    });
    open.push(c);
    expect(hello[0]).toEqual({
      type: "hello", protocol_version: PROTOCOL_VERSION, sim_version: 3, role: "sheep", room: "r1", client_id: "c1",
      guesser_mode: "random",
    });
  });

  it("times out when the server stays silent", async () => {
    await mock.close();
    mock = await startMock({ silent: true });
    await expect(
      SheepClient.connect({ url: mock.url, role: "sheep", room: "r", clientId: "c", handshakeTimeoutMs: 100 }),
    ).rejects.toThrow("timed out");
  });

  it("rejects when nothing listens", async () => {
    await expect(
      SheepClient.connect({ url: "ws://127.0.0.1:1/ws", role: "sheep", room: "r", clientId: "c" }),
    ).rejects.toThrow();
  });
});

describe("sending", () => {
  it("sheep sends state and inputs", async () => {
    const c = await connect("sheep");
    c.sendState(7, new Float32Array([1, 2, 3, 4, 5, 6, 7, 8]));
    c.sendInputs(10, new Float32Array([0.5, -0.5, 1, 0]));
    await until(() => mock.received.length === 2);
    const [state, inputs] = mock.received;
    if (state.type !== "state") throw new Error("wrong type");
    expect(state.tick).toBe(7);
    expect(Array.from(stateArray(state))).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(inputs).toMatchObject({ type: "inputs", start_tick: 10, count: 2 });
  });

  it("guesser sends a guess", async () => {
    const c = await connect("guesser");
    c.sendGuess(42, 3);
    await until(() => mock.received.length === 1);
    expect(mock.received[0]).toEqual({ type: "guess", tick: 42, sheep_idx: 3 });
  });

  it("sheep asks for another round", async () => {
    const c = await connect("sheep");
    c.sendPlayAgain();
    c.sendPlayAgain("dynamic");
    await until(() => mock.received.length === 2);
    expect(mock.received).toEqual([{ type: "play_again" }, { type: "play_again", guesser_mode: "dynamic" }]);
  });

  it("rejects methods that do not match the role", async () => {
    const sheep = await connect("sheep");
    const guesser = await connect("guesser");
    expect(() => sheep.sendGuess(1, 0)).toThrow(/guesser/);
    expect(() => guesser.sendState(1, new Float32Array(8))).toThrow(/sheep/);
    expect(() => guesser.sendInputs(1, new Float32Array(2))).toThrow(/sheep/);
    expect(() => guesser.sendPlayAgain()).toThrow(/sheep/);
  });

  it("refuses a state array that does not match the layout", async () => {
    const c = await connect("sheep");
    expect(() => c.sendState(1, new Float32Array(5))).toThrow();
  });
});

describe("receiving", () => {
  it("dispatches by type and decodes float arrays", async () => {
    const c = await connect("guesser");
    const states: Float32Array[] = [];
    const probs: Float32Array[] = [];
    const ends: unknown[] = [];
    c.on("state", (m) => states.push(stateArray(m)));
    c.on("ai_guess", (m) => probs.push(aiProbs(m)));
    c.on("round_end", (m) => ends.push(m));

    mock.send(makeState(1, new Float32Array([1, 2, 3, 4, 5, 6, 7, 8])));
    mock.send({ type: "ai_guess", tick: 1, n_sheep: 2, probs: f32ToBin(new Float32Array([0.25, 0.75])), final: false });
    const end = { type: "round_end", round_no: 0, end_tick: 9, reason: "guess", human_idx: 1, human_guess: 1, ai_guess: 0 } as const;
    mock.send(end);

    await until(() => ends.length === 1);
    expect(states.map((s) => Array.from(s))).toEqual([[1, 2, 3, 4, 5, 6, 7, 8]]);
    expect(Array.from(probs[0])).toEqual([0.25, 0.75]);
    expect(ends[0]).toEqual(end);
  });

  it("unsubscribes", async () => {
    const c = await connect("guesser");
    const seen: number[] = [];
    const off = c.on("state", (m) => seen.push(m.tick));
    mock.send(makeState(1, new Float32Array(8)));
    await until(() => seen.length === 1);
    off();
    mock.send(makeState(2, new Float32Array(8)));
    mock.send(makeState(3, new Float32Array(8)));
    await new Promise((r) => setTimeout(r, 50));
    expect(seen).toEqual([1]);
  });

  it("closes the socket on a bad frame", async () => {
    const c = await connect("guesser");
    const closed = new Promise<{ code: number }>((r) => c.onClose(r));
    mock.sendRaw(new Uint8Array([0x01]));
    expect((await closed).code).toBe(CLOSE_BAD_FRAME);
  });

  it("reports a server close", async () => {
    const c = await connect("guesser");
    const closed = new Promise<{ code: number }>((r) => c.onClose(r));
    mock.sockets[0].close(4000, "bye");
    expect(await closed).toEqual({ code: 4000, reason: "bye" });
  });
});

describe("ApiClient", () => {
  const round: RoundUpload = {
    type: "round_upload", protocol_version: PROTOCOL_VERSION, sim_version: 1, source: "live", bot: null,
    match_id: "m1", round_no: 0, seed: 1, n_sheep: 2, n_ticks: 1, tick_hz: 20, human_idx: 0,
    states: f32ToBin(new Float32Array(8)), inputs: f32ToBin(new Float32Array(2)), guesses: [],
  };

  it("derives the websocket url", () => {
    expect(new ApiClient("https://example.com/").wsUrl).toBe("wss://example.com/ws");
    expect(new ApiClient("http://localhost:8000").wsUrl).toBe("ws://localhost:8000/ws");
  });

  it("health", async () => {
    expect(await new ApiClient(mock.http).health()).toEqual({ status: "ok" });
    expect(mock.requests[0]).toMatchObject({ method: "GET", path: "/health" });
  });

  it("uploadRound posts a msgpack round_upload", async () => {
    await new ApiClient(mock.http).uploadRound(round);
    const req = mock.requests[0];
    expect(req).toMatchObject({ method: "POST", path: "/rounds" });
    expect(decodeAny(new Uint8Array(req.body))).toEqual(round);
  });

  it("uploadRound validates the layout before sending", async () => {
    const bad = { ...round, n_sheep: 3 };
    await expect(new ApiClient(mock.http).uploadRound(bad)).rejects.toThrow();
    expect(mock.requests).toHaveLength(0);
  });

  it("throws ApiError on a non-2xx status", async () => {
    await mock.close();
    mock = await startMock({ httpStatus: 422 });
    const err = await new ApiClient(mock.http).uploadRound(round).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(422);
  });
});
