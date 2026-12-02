import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@sheep/protocol": new URL("../../packages/protocol/ts/src/index.ts", import.meta.url).pathname,
      "@sheep/sim": new URL("../../packages/sim/src/index.ts", import.meta.url).pathname,
    },
  },
});
