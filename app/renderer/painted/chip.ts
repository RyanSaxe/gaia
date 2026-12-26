// What the page does when the graphics chip lets go of it, as when a driver crashes or
// another program takes all of its memory. All that was made on the chip is gone then,
// so the page loads again, which takes some seconds for a world that is there. If the
// chip lets go once more soon after that, a person gets a sentence instead.

/** Milliseconds within which a second time counts as the same trouble. Chromium itself lets a page that loses the chip twice in two minutes draw no more. */
export const SOON = 120_000;
const KEPT = "gaia.chip";
const GAVE_UP = "gave up";

/** What somebody reads who can't see their world. */
export const CHIP_SAYS = {
  none: "Gaia can't draw on this computer: an update of its graphics driver may help.",
  stops:
    "This computer's graphics stopped twice: closing other programs and opening Gaia again may help.",
} as const;

export interface ChipOptions {
  /** Outlives the page, but not its window. */
  readonly kept: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  readonly now: () => number;
  readonly reload: () => void;
}

export class Chip {
  readonly #options: ChipOptions;
  /** Whether the page came again only to say so. Whoever loads it once more has it try again. */
  readonly hasGivenUp: boolean;

  constructor(options: ChipOptions) {
    this.#options = options;
    this.hasGivenUp = options.kept.getItem(KEPT) === GAVE_UP;
    if (this.hasGivenUp) options.kept.removeItem(KEPT);
  }

  /** The chip has let go of the page. */
  lost(): void {
    const { kept, now, reload } = this.#options;
    const last = Number(kept.getItem(KEPT) ?? Number.NaN);
    kept.setItem(KEPT, now() - last < SOON ? GAVE_UP : String(now()));
    reload();
  }
}
