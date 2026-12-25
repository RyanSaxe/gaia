import type { Paint, Place } from "../paint/paint.ts";
import { Planter, type Sown, standing } from "./sow.ts";

/** The marks a plant or a bed may have at each weight. */
export const BUDGET = [2000, 4000, 6000, 9000, 14000] as const;

/** The share of a part that is left when a plant keeps `keep` of its leaves. Parts of one size would all lose a mark at the same moment, so each gives way a little sooner or later than the next. */
const share = ({ at: { full = 1 } }: Sown, i: number, keep: number): number =>
  full * (keep < 1 ? Math.min(1, keep + 0.12 * ((i * 0.618) % 1) - 0.06) : 1);

/** How many marks these show then. */
const count = (list: readonly Sown[], keep: number): number =>
  list.reduce(
    (sum, sown, i) => sum + standing(sown.strokes.length, share(sown, i, keep)),
    0,
  );

/** A planter that holds back what it is given until the plant is whole, because a plant must keep to a budget and years may pull it out of shape. */
export class Held extends Planter {
  #due: Sown[] = [];

  protected override put(sown: Sown): void {
    this.#due.push(sown);
  }

  /** Changes where and how each of them is to stand. */
  change(at: (sown: Sown) => Place): void {
    this.#due = this.#due.map((sown) => ({ ...sown, at: at(sown) }));
  }

  /** Holds a plant to its budget by leaving out leaves evenly. */
  trim(most: number): void {
    const { leaves } = this.paint.bags;
    const placed = this.#due.filter(({ at }) => at.bag === "leaves");
    const order = new Map(placed.map((sown, i) => [sown, i]));
    const single = this.paint.marks;
    const rest = single - leaves.count + count(this.#due, 1) - count(placed, 1);
    const fits = (keep: number): boolean =>
      rest + leaves.count * keep + count(placed, keep) <= most;
    if (fits(1) || rest >= most) return;
    // A part shows whole marks only, so the share that fits is found by trying.
    let keep = 1;
    while (keep > 0.05 && !fits(keep)) keep -= 0.01;
    this.change((sown) => {
      const i = order.get(sown);
      if (i === undefined) return sown.at;
      return { ...sown.at, full: share(sown, i, keep) };
    });
    leaves.thin((i) => Math.floor((i + 1) * keep) > Math.floor(i * keep));
  }

  /** Puts them all down. */
  release(): Paint {
    for (const sown of this.#due) super.put(sown);
    this.#due = [];
    return this.paint;
  }
}
