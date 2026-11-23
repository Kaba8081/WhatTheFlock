import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const pkg = (p: string) => fileURLToPath(new URL(`../../packages/${p}`, import.meta.url));

// Game server for `vite dev`. The browser calls same-origin paths and Vite forwards them, so the
// server needs no CORS setup. Override with SHEEP_SERVER=http://host:port.
const server = process.env.SHEEP_SERVER ?? "http://localhost:8000";

export default defineConfig({
  resolve: {
    alias: {
      "@sheep/protocol": pkg("protocol/ts/src/index.ts"),
      "@sheep/sim": pkg("sim/src/index.ts"),
      "@sheep/client": pkg("client/src/index.ts"),
    },
  },
  server: {
    proxy: {
      "/rounds": server,
      "/health": server,
      "/ws": { target: server.replace(/^http/, "ws"), ws: true },
    },
  },
});