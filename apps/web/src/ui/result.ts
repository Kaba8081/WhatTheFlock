import { type GuesserMode, type ModelUpdate, type RoundEnd, TICK_HZ, binToF32 } from "@sheep/protocol";
import { type Score, tally } from "../game/score";
import { learnSummary, nextHeadText, relative, resultText } from "../game/suspicion";
import { downloadRound } from "../game/upload";
import type { UploadTask } from "../game/uploadTask";
import { drawHeatmap, drawLines, type Marker } from "./charts";
import { button, el, setScreen } from "./dom";
import { historyDots } from "./hud";

const POINT_TICKS = 10; // model_update curves have one point every 10 ticks, see the schema
const YOU = "#6fdc8c";
const AI = "#ff5a4f";
const BASE = "#9fb4ff";
const MISS = "#aaaaaa";

export interface ResultView {
  end: RoundEnd;
  mode: GuesserMode;
  score: Score;
  nSheep: number;
  maxTicks: number;
  maxGuesses: number;
  picks: { tick: number; hit: boolean }[];
  /** probability of the player sheep after every belief update */
  suspicion: { tick: number; prob: number }[];
  modelUpdate: Promise<ModelUpdate> | null;
  task: UploadTask | null;
  canContinue: boolean;
  onNext(): void;
  onLobby(): void;
}

export interface Result {
  setError(text: string): void;
  setBusy(busy: boolean): void;
  close(): void;
}

export function showResult(view: ResultView): Result {
  const { title, detail } = resultText(view.end, view.picks.length, view.maxGuesses);
  const { you, ai } = tally(view.score);
  const maxTime = view.maxTicks / TICK_HZ;

  const chart = el("canvas");
  const learnCard = el("div", "card");
  const footer = el("div", "footer");
  const error = el("p", "sub");
  const primary = view.canContinue ? view.onNext : view.onLobby;
  const next = button(view.canContinue ? "Next round" : "Back to lobby", "btn", primary);
  next.append(el("kbd", "", "Space"));
  const actions = el("div", "actions", next, button("Lobby", "btn ghost", view.onLobby));

  setScreen(
    el(
      "div",
      "center",
      el(
        "div",
        "panel result",
        el(
          "header",
          "",
          el("div", "", el("h1", view.end.reason === "timeout" ? "win" : "lose", title), el("p", "detail", detail)),
          el(
            "div",
            "score",
            el("div", "big", el("span", "y", `You ${you}`), " : ", el("span", "a", `${ai} AI`)),
            historyDots(view.score),
          ),
        ),
        el(
          "div",
          "card",
          el("h3", "", "What the AI thought of you"),
          el("p", "sub", "How much more likely than an average sheep it found you. Above 1x it was onto you."),
          chart,
          el("div", "legend", legend("you", YOU), legend("guess that hit", AI), legend("guess that missed", MISS)),
        ),
        learnCard,
        actions,
        error,
        footer,
      ),
    ),
  );

  const markers: Marker[] = view.picks.map((p) => ({ time: p.tick / TICK_HZ, color: p.hit ? AI : MISS }));
  drawLines(
    chart,
    [{
      values: view.suspicion.map((s) => relative(s.prob, view.nSheep)),
      times: view.suspicion.map((s) => s.tick / TICK_HZ),
      color: YOU,
    }],
    markers,
    maxTime,
  );
  fillLearnCard(learnCard, view, maxTime);
  showUpload(footer, view.task);

  const onKey = (e: KeyboardEvent) => {
    if (e.code === "Space" && !next.disabled) primary();
  };
  window.addEventListener("keydown", onKey);

  return {
    setError: (text) => (error.textContent = text),
    setBusy: (busy) => (next.disabled = busy),
    close: () => window.removeEventListener("keydown", onKey),
  };
}

function legend(text: string, color: string): HTMLElement {
  const item = el("span", "", text);
  item.style.setProperty("--c", color);
  return item;
}

function fillLearnCard(card: HTMLElement, view: ResultView, maxTime: number): void {
  card.append(el("h3", "", "How the AI changed after this round"));
  if (!view.modelUpdate) {
    card.append(el("p", "sub", "The pre-trained AI never changes. Pick the Dynamic AI in the lobby to watch it learn how you move."));
    return;
  }
  const pending = el("p", "pending", "The AI is studying how you moved...");
  card.append(pending);
  view.modelUpdate.then((update) => {
    const heat = el("canvas", "heat");
    const curves = el("canvas");
    const base = binToF32(update.base_curve);
    const adapted = binToF32(update.adapted_curve);
    const times = Array.from(base, (_, i) => (i * POINT_TICKS) / TICK_HZ);
    pending.replaceWith(
      el(
        "div",
        "learn",
        el("div", "", heat, el("p", "sub", "Its brain: red weights grew, blue ones shrank")),
        el(
          "div",
          "",
          curves,
          el("div", "legend", legend("before learning", BASE), legend("after learning", AI)),
          el("p", "", learnSummary(base, adapted)),
          el("p", "sub", nextHeadText(update.next, update.gain ?? null)),
        ),
      ),
    );
    drawHeatmap(heat, binToF32(update.weight_delta), update.hidden);
    const asRelative = (curve: Float32Array) => Array.from(curve, (p) => relative(p, view.nSheep));
    drawLines(
      curves,
      [
        { values: asRelative(base), times, color: BASE },
        { values: asRelative(adapted), times, color: AI },
      ],
      [],
      maxTime,
    );
  }, () => pending.replaceWith(el("p", "sub", "The AI could not report what it learned.")));
}

function showUpload(footer: HTMLElement, task: UploadTask | null): void {
  if (!task) return;
  const status = el("span", "", task.message);
  const retry = el("a", "", "retry upload");
  const download = el("a", "", "download round");
  const refresh = () => {
    status.textContent = task.message || "Saving the round...";
    retry.hidden = !task.canRetry;
  };
  retry.addEventListener("click", () => void task.run().then(refresh));
  download.addEventListener("click", () => downloadRound(task.upload));
  footer.append(status, retry, download);
  refresh();
  void task.run().then(refresh);
}
