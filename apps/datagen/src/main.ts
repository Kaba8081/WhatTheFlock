// Writes a dataset of RoundUpload files

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { decodeAny, encode } from "@sheep/protocol";
import { MAX_SHEEP, MIN_SHEEP, createRng } from "@sheep/sim";
import { BOTS, type BotName, drawTraits, keys } from "./bots";
import { liveProblem, makeUpload, playRound } from "./round";

const HELP = `Options:
  --out <dir>          output directory (default: <repo>/data/datasets/run1)
  --matches <n>        synthetic matches (default 200). 0 = only copy --real rounds
  --rounds <n>         rounds per match (default 5)
  --sheep <n>          sheep per round (default 30)
  --ticks <n>          ticks per round (default 1200 = 60 s, the server round)
  --bots <a,b,...>     bots, used in turn per match (default: all = ${Object.keys(BOTS).join(",")})
  --seed <n>           master seed; the same options give the same files (default 1)
  --real <dir>         also copy live RoundUploads from <dir> that replay exactly on this sim`;

const { values: opt } = parseArgs({
  options: {
    out: { type: "string", default: resolve(import.meta.dirname, "../../../data/datasets/run1") },
    matches: { type: "string", default: "200" },
    rounds: { type: "string", default: "5" },
    sheep: { type: "string", default: "30" },
    ticks: { type: "string", default: "1200" },
    bots: { type: "string", default: Object.keys(BOTS).join(",") },
    seed: { type: "string", default: "1" },
    real: { type: "string" },
    help: { type: "boolean", default: false },
  },
});
if (opt.help) {
  console.log(HELP);
  process.exit(0);
}

function int(name: keyof typeof opt, min: number, max = Number.MAX_SAFE_INTEGER): number {
  const v = Number(opt[name]);
  if (!Number.isInteger(v) || v < min || v > max) {
    throw new Error(`--${name} must be an integer from ${min} to ${max}. The value is "${opt[name]}".`);
  }
  return v;
}
const matches = int("matches", 0);
const rounds = int("rounds", 1);
const n = int("sheep", MIN_SHEEP, MAX_SHEEP);
const ticks = int("ticks", 1);
const seed = int("seed", 0, 2 ** 32 - 1);
const bots = opt.bots.split(",") as BotName[];
for (const b of bots) {
  if (!(b in BOTS)) throw new Error(`Bot "${b}" does not exist. Use one of these bots: ${Object.keys(BOTS).join(", ")}.`);
}

const out = resolve(opt.out);
mkdirSync(out, { recursive: true });

const master = createRng(seed);
const u32 = () => Math.floor(master.next() * 2 ** 32);
for (let m = 0; m < matches; m++) {
  const bot = bots[m % bots.length];
  const traits = drawTraits(createRng(u32()));
  const match_id = `dg${seed}-m${m}`;
  for (let r = 0; r < rounds; r++) {
    const roundSeed = u32();
    const human_idx = Math.floor(master.next() * n);
    const drive = BOTS[bot](traits, createRng(u32()));
    const { states, inputs } = playRound(roundSeed, n, human_idx, ticks, (s) => keys(drive(s, n, human_idx)));
    const upload = makeUpload({ match_id, round_no: r, seed: roundSeed, human_idx, bot }, n, ticks, states, inputs);
    writeFileSync(join(out, `${match_id}-r${r}.msgpack`), encode(upload));
  }
}
console.log(`wrote ${matches * rounds} synthetic rounds (${bots.join(", ")}) to ${out}`);

if (opt.real) {
  let copied = 0;
  let skipped = 0;
  for (const file of readdirSync(opt.real).filter((f) => f.endsWith(".msgpack"))) {
    const bytes = readFileSync(join(opt.real, file));
    let problem: string | null;
    try {
      problem = liveProblem(decodeAny(bytes));
    } catch (e) {
      problem = e instanceof Error ? e.message : String(e);
    }
    if (problem) {
      console.warn(`Skipped ${file}. ${problem}`);
      skipped++;
      continue;
    }
    writeFileSync(join(out, `live-${file}`), bytes);
    copied++;
  }
  console.log(`copied ${copied} live rounds from ${resolve(opt.real)}, skipped ${skipped}`);
}
