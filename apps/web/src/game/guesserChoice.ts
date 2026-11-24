import type { GuesserMode } from "@sheep/protocol";

/** AI guessers the player can ask for. "human" is not a choice: it needs a guesser in the room. */
export const GUESSER_CHOICES = ["random", "pretrained", "dynamic"] as const satisfies readonly GuesserMode[];
export type GuesserChoice = (typeof GUESSER_CHOICES)[number];

export const GUESSER_LABELS: Record<GuesserChoice, string> = {
  random: "Random",
  pretrained: "Pre-trained",
  dynamic: "Dynamic",
};

const KEY = "guesserChoice";
const DEFAULT: GuesserChoice = "random";

type Store = Pick<Storage, "getItem" | "setItem">;

function browserStore(): Store | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // blocked site data
  }
}

/** The player's choice. Remembered in this browser; without storage it lasts until the page reloads. */
export class GuesserSelection {
  private readonly store: Store | null;
  private choice: GuesserChoice;

  constructor(store: Store | null = browserStore()) {
    this.store = store;
    this.choice = this.load();
  }

  get current(): GuesserChoice {
    return this.choice;
  }

  set(choice: GuesserChoice): void {
    this.choice = choice;
    try {
      this.store?.setItem(KEY, choice);
    } catch {
      // Storage full or blocked: the choice still holds for this page.
    }
  }

  next(): void {
    this.set(GUESSER_CHOICES[(GUESSER_CHOICES.indexOf(this.choice) + 1) % GUESSER_CHOICES.length]);
  }

  private load(): GuesserChoice {
    try {
      const saved = this.store?.getItem(KEY);
      return GUESSER_CHOICES.find((c) => c === saved) ?? DEFAULT;
    } catch {
      return DEFAULT;
    }
  }
}

export const guesserSelection = new GuesserSelection();
