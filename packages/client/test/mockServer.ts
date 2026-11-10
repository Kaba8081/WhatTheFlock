import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { WebSocketServer, type WebSocket as WsSocket } from "ws";
import { decodeClient, encode, type ClientMessage, type ServerError, type ServerMessage } from "@sheep/protocol";

export interface MockServer {
  url: string;
  http: string;
  /** Client frames received after `hello`. */
  received: ClientMessage[];
  /** HTTP requests: method, path, body. */
  requests: { method: string; path: string; body: Buffer }[];
  /** Server side of every connection whose `hello` was accepted. */
  sockets: WsSocket[];
  send(msg: ServerMessage): void;
  sendRaw(data: string | Uint8Array): void;
  close(): Promise<void>;
}

export interface MockOptions {
  /** Do not answer `hello` at all. */
  silent?: boolean;
  /** Answer `hello` with this error, then close. */
  rejectHello?: ServerError;
  httpStatus?: number;
}

export async function startMock(opts: MockOptions = {}): Promise<MockServer> {
  const received: ClientMessage[] = [];
  const requests: MockServer["requests"] = [];
  const sockets: WsSocket[] = [];

  const httpServer: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      requests.push({ method: req.method!, path: req.url!, body: Buffer.concat(chunks) });
      res.statusCode = opts.httpStatus ?? 200;
      res.setHeader("content-type", "application/json");
      res.end(opts.httpStatus && opts.httpStatus >= 400 ? '"nope"' : '{"status":"ok"}');
    });
  });
  const wss = new WebSocketServer({ server: httpServer, path: "/ws" });

  wss.on("connection", (ws) => {
    let greeted = false;
    ws.on("message", (data, isBinary) => {
      if (!isBinary) return ws.close(1003, "text");
      const msg = decodeClient(new Uint8Array(data as Buffer));
      if (!greeted) {
        greeted = true;
        if (opts.silent) return;
        if (msg.type !== "hello") return ws.close(1002, "hello first");
        if (opts.rejectHello) {
          ws.send(encode(opts.rejectHello));
          return ws.close(1008);
        }
        sockets.push(ws);
        ws.send(encode({ type: "welcome", player_id: "p1", role: msg.role, room: msg.room }));
        return;
      }
      received.push(msg);
    });
  });

  await new Promise<void>((r) => httpServer.listen(0, "127.0.0.1", r));
  const port = (httpServer.address() as AddressInfo).port;

  return {
    url: `ws://127.0.0.1:${port}/ws`,
    http: `http://127.0.0.1:${port}`,
    received,
    requests,
    sockets,
    send: (msg) => sockets.forEach((s) => s.send(encode(msg))),
    sendRaw: (data) => sockets.forEach((s) => s.send(data)),
    close: () =>
      new Promise<void>((r) => {
        wss.clients.forEach((c) => c.terminate());
        wss.close(() => httpServer.close(() => r()));
      }),
  };
}
