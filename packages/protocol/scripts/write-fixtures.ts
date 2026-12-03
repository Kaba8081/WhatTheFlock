// Encodes fixtures/samples.json with the TS codec -> fixtures/ts/<name>.msgpack
import { mkdirSync, writeFileSync } from "node:fs";
import { encode } from "../ts/src";
import { FIXTURES, SAMPLES } from "../ts/test/samples";

const out = new URL("ts/", FIXTURES);
mkdirSync(out, { recursive: true });
for (const [name, msg] of Object.entries(SAMPLES)) {
  writeFileSync(new URL(`${name}.msgpack`, out), encode(msg));
}
console.log(`wrote ${Object.keys(SAMPLES).length} TS fixtures`);
