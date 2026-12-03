import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";

const pkg = (p: string) => fileURLToPath(new URL(`../../packages/${p}`, import.meta.url));

export default defineConfig(({ mode }) => {
  // `vite dev` forwards uploads to the same server the WebSocket uses, so the server needs no CORS setup.
  const env = loadEnv(mode, fileURLToPath(new URL(".", import.meta.url)));
  const ws = new URL(env.VITE_WS_URL ?? "ws://localhost:8000/ws");
  const server = `${ws.protocol === "wss:" ? "https" : "http"}://${ws.host}`;

  return {
    resolve: {
      alias: {
        "@sheep/protocol": pkg("protocol/ts/src/index.ts"),
        "@sheep/sim": pkg("sim/src/index.ts"),
        "@sheep/client": pkg("client/src/index.ts"),
      },
    },
    server: { proxy: { "/rounds": server } },
  };
});
