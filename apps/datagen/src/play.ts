// plays matches against the live server with a datagen bot driving the human sheep

import { parseArgs } from "node:util";
import { RoundStream, SheepClient, type ServerEvent, type ServerType } from "@sheep/client";
import type { GuesserMode, RoundEnd, RoundStart } from "@sheep/protocol";
import { Sim, createRng } from "@sheep/sim";
import { BOTS, type Bot, type BotName, drawTraits, keys } from "./bots";

const MODES: GuesserMode[] = ["random", "pretrained", "dynamic"];

const HELP = `Options:
  --bot <name>       bot that drives the human sheep (default wander): ${Object.keys(BOTS).join(", ")}
  --rounds <n>       rounds per match (default 50)
  --matches <n>      matches, each one is a new player with new traits (default 1)
  --mode <mode>      guesser to ask for (default random): ${MODES.join(", ")}
  --url <url>        server websocket (default ws://localhost:8000/ws)
  --seed <n>         seed for the bot traits and moves (default 1)`;

const { values: opt } = parseArgs({
  options: {
    bot: { type: "string", default: "wander" },
    rounds: { type: "string", default: "50" },
    matches: { type: "string", default: "1" },
    mode: { type: "string", default: "random" },
    url: { type: "string", default: "ws://localhost:8000/ws" },
    seed: { type: "string", default: "1" },
    help: { type: "boolean", default: false },
  },
});
if (opt.help) {
  console.log(HELP);
  process.exit(0);
}

function int(name: "rounds" | "matches" | "seed", min: number): number {
  const v = Number(opt[name]);
  if (!Number.isInteger(v) || v < min) throw new Error(`--${name} must be an integer of at least ${min}. The value is "${opt[name]}".`);
  return v;
}
const rounds = int("rounds", 1);
const matches = int("matches", 1);
const seed = int("seed", 0);
const bot = opt.bot as BotName;
const mode = opt.mode as GuesserMode;
if (!(bot in BOTS)) throw new Error(`Bot "${bot}" does not exist. Use one of these bots: ${Object.keys(BOTS).join(", ")}.`);
if (!MODES.includes(mode)) throw new Error(`Mode "${mode}" does not exist. Use one of these modes: ${MODES.join(", ")}.`);

function once<T extends ServerType>(client: SheepClient, type: T): Promise<ServerEvent<T>> {
  return new Promise((resolve, reject) => {
    const off = client.on(type, (msg) => {
      off();
      offClose();
      resolve(msg);
    });
    const offClose = client.onClose(({ code, reason }) => {
      off();
      offClose();
      reject(new Error(`connection closed while waiting for ${type} (${code} ${reason})`));
    });
  });
}

async function playRound(client: SheepClient, start: RoundStart, drive: Bot): Promise<{ end: RoundEnd; guesses: number }> {
  let guesses = 0;
  const offGuess = client.on("ai_guess", (m) => {
    if (m.pick != null) guesses++;
  });
  let end: RoundEnd | null = null;
  const ended = once(client, "round_end").then((m) => (end = m));

  const human = start.human_idx ?? 0;
  const sim = new Sim(start.seed, start.n_sheep, human);
  const stream = new RoundStream(client, start.max_ticks);
  for (let tick = 0; tick < start.max_ticks && end === null; tick++) {
    const intent = keys(drive(sim.state, start.n_sheep, human));
    stream.push(tick, sim.step(intent), intent);
    // yield now and then so a round_end after a guess stops the bot early
    if (tick % 20 === 19) await new Promise((r) => setTimeout(r, 0));
  }
  await ended;
  offGuess();
  return { end: end!, guesses };
}

const master = createRng(seed);
const u32 = () => Math.floor(master.next() * 2 ** 32);
const winsPerRound: number[] = new Array(rounds).fill(0);
let wins = 0;
let played = 0;
let mostGuesses = 0;
let nSheep = 0;

for (let m = 0; m < matches; m++) {
  const client = await SheepClient.connect({
    url: opt.url, role: "sheep", room: "datagen", clientId: `datagen-${seed}-${m}`, guesserMode: mode,
  });
  let start = await once(client, "round_start");
  if (start.guesser_mode !== mode) console.warn(`the server plays ${start.guesser_mode} instead of ${mode}`);
  const traits = drawTraits(createRng(u32()));

  for (let r = 0; r < rounds; r++) {
    const { end, guesses } = await playRound(client, start, BOTS[bot](traits, createRng(u32())));
    const won = end.reason === "guess";
    wins += Number(won);
    winsPerRound[r] += Number(won);
    played++;
    mostGuesses = Math.max(mostGuesses, guesses);
    nSheep = start.n_sheep;
    if (r + 1 < rounds) {
      const next = once(client, "round_start");
      client.sendPlayAgain();
      start = await next;
    }
  }
  client.close();
  console.log(`match ${m}: ai win rate so far ${(wins / played).toFixed(3)}`);
}

console.log(`\n${bot} against ${mode}: ai won ${wins} of ${played} rounds, win rate ${(wins / played).toFixed(3)}`);
if (mode === "random") console.log(`a random guesser wins about guesses / N = ${mostGuesses} / ${nSheep} = ${(mostGuesses / nSheep).toFixed(3)}`);
if (matches > 1) {
  console.log("win rate per round number");
  winsPerRound.forEach((w, r) => console.log(`  round ${r}: ${(w / matches).toFixed(3)}`));
}
