import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const pkg = (p: string) => fileURLToPath(new URL(`../../packages/${p}`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@sheep/protocol": pkg("protocol/ts/src/index.ts"),
      "@sheep/sim": pkg("sim/src/index.ts"),
      "@sheep/client": pkg("client/src/index.ts"),
    },
  },
});