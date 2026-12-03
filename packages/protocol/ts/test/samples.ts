import { readFileSync } from "node:fs";
import { f32ToBin, type SheepProtocol } from "../src";

export const FIXTURES = new URL("../../fixtures/", import.meta.url);

type Json = unknown;
const raw = JSON.parse(readFileSync(new URL("samples.json", FIXTURES), "utf8")) as Record<string, Json>;
delete raw.$comment;

/** Replace {"$f32": [...]} markers with packed f32le bytes. */
function materialize(v: Json): Json {
  if (Array.isArray(v)) return v.map(materialize);
  if (v && typeof v === "object") {
    const o = v as Record<string, Json>;
    if ("$f32" in o) return f32ToBin(new Float32Array(o.$f32 as number[]));
    return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, materialize(x)]));
  }
  return v;
}

export const SAMPLES: Record<string, SheepProtocol> = Object.fromEntries(
  Object.entries(raw).map(([k, v]) => [k, materialize(v) as SheepProtocol]),
);