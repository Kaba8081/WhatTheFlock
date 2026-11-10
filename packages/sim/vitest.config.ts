import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@sheep/protocol": new URL("../protocol/ts/src/index.ts", import.meta.url).pathname },
  },
});
