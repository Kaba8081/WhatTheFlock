# WhatTheFlock-client

TypeScript client for the game server. It wraps the WebSocket handshake and the HTTP endpoints, and speaks the msgpack protocol from [`packages/protocol`](../protocol). Managed with [bun](https://bun.sh/) and [moon](https://moonrepo.dev/).

```
src/client.ts   SheepClient: WebSocket connection
src/http.ts     ApiClient: HTTP endpoints
test/           Vitest tests against a mock WebSocket and HTTP server
```

## Installation

1. Install [bun](https://bun.sh/docs/installation) and [moon](https://moonrepo.dev/docs/install).
2. Install the protocol dependencies, then the client dependencies:

   ```sh
   cd packages/protocol && bun install
   cd ../client && bun install
   ```

`@sheep/protocol` is resolved by a path alias in `tsconfig.json` and `vitest.config.ts`, not by `node_modules`. A consumer that bundles this package needs the same alias.

## Test

From the repo root:

```sh
moon run client:test client:typecheck
```

The tests do not need the Python server.

## Use

```ts
import { ApiClient, SheepClient } from "@sheep/client";

const api = new ApiClient("http://localhost:8000");
await api.health(); // { status: "ok" }

const client = await SheepClient.connect({
  url: api.wsUrl,
  role: "guesser", // or "sheep"
  room: "lobby",
  clientId: crypto.randomUUID(),
});

client.on("round_start", (m) => startRound(m));
client.on("state", (m) => render(stateArray(m)));
client.on("ai_guess", (m) => showBelief(aiProbs(m)));
client.on("round_end", (m) => showResult(m));
client.onClose(({ code, reason }) => console.log("closed", code, reason));

client.sendGuess(tick, sheepIdx);
```

A sheep client sends `sendState(tick, floats)` and `sendInputs(startTick, floats)` instead. Each method throws if it does not match the role the server confirmed in `welcome`.
