import {
  INPUT_STRIDE, PROTOCOL_VERSION, type RoundUpload, STATE_STRIDE, type SheepProtocol, TICK_HZ, f32ToBin, uploadInputs,
} from "@sheep/protocol";
import { type Intent, SIM_VERSION, Sim } from "@sheep/sim";

/**
 * Plays one round. `policy` sees the state before each tick and returns the human input.
 * Convention (the live recorder must follow it too): states[t] is the state after step(inputs[t]).
 * The spawn state is not stored; it follows from the seed.
 */
export function playRound(
  seed: number, n: number, humanIdx: number, ticks: number, policy: (s: Float32Array, tick: number) => Intent,
): { states: Float32Array; inputs: Float32Array } {
  const sim = new Sim(seed, n, humanIdx);
  const states = new Float32Array(ticks * n * STATE_STRIDE);
  const inputs = new Float32Array(ticks * INPUT_STRIDE);
  for (let t = 0; t < ticks; t++) {
    const intent = policy(sim.state, t);
    inputs[t * INPUT_STRIDE] = intent.mx;
    inputs[t * INPUT_STRIDE + 1] = intent.my;
    states.set(sim.step(intent), t * n * STATE_STRIDE);
  }
  return { states, inputs };
}

export interface RoundMeta {
  match_id: string;
  round_no: number;
  seed: number;
  human_idx: number;
  bot: string;
}

export function makeUpload(meta: RoundMeta, n: number, ticks: number, states: Float32Array, inputs: Float32Array): RoundUpload {
  return {
    type: "round_upload",
    protocol_version: PROTOCOL_VERSION,
    sim_version: SIM_VERSION,
    source: "datagen",
    ...meta,
    n_sheep: n,
    n_ticks: ticks,
    tick_hz: TICK_HZ,
    states: f32ToBin(states),
    inputs: f32ToBin(inputs),
    guesses: [],
  };
}

/** Why a saved live round cannot join a dataset, or null when it can. */
/** Checks if the round can join a dataset. Returns a string reason or null. */
export function liveProblem(msg: SheepProtocol): string | null {
  if (msg.type !== "round_upload") return `The message type is "${msg.type}". The type must be "round_upload".`;
  if (msg.source !== "live") return `The round is not live. Its source is "${msg.source}".`;
  if (msg.sim_version !== SIM_VERSION) return `The round has sim_version ${msg.sim_version}. This sim has sim_version ${SIM_VERSION}.`;
  if (msg.tick_hz !== TICK_HZ) return `The round has tick_hz ${msg.tick_hz}. This sim uses tick_hz ${TICK_HZ}.`;
  const logged = uploadInputs(msg);
  const { states } = playRound(msg.seed, msg.n_sheep, msg.human_idx, msg.n_ticks, (_, t) => ({
    mx: logged[t * INPUT_STRIDE],
    my: logged[t * INPUT_STRIDE + 1],
  }));
  const replayed = f32ToBin(states);
  const recorded = msg.states;
  for (let i = 0; i < replayed.length; i++) {
    if (replayed[i] !== recorded[i]) {
      return `A replay of the seed and inputs does not reproduce the recorded states. The first different byte is at offset ${i}.`;
    }
  }
  return null;
}
