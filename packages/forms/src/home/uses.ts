// The small things a home repeats, each painted once and placed many times.

import type { Draw } from "../beds/chance.ts";
import { drawsFrom } from "@gaia/numbers";
import { Marks } from "../paint/marks.ts";
import type { Paint, Place } from "../paint/paint.ts";
import { FABRIC } from "./fabric.ts";
import { FLOWERS } from "./flowers.ts";
import { FOLIAGE } from "./foliage.ts";
import type { Kind } from "./laying.ts";

const BOOK = { ...FOLIAGE, ...FLOWERS, ...FABRIC };
export type PartName = keyof typeof BOOK;

const counted = new Map<PartName, number>();
/** How many marks a part has, by one of its variants. */
function countOf(name: PartName): number {
  const had = counted.get(name);
  if (had !== undefined) return had;
  const marks = new Marks();
  BOOK[name].paintIt(marks, drawsFrom(7));
  counted.set(name, marks.count);
  return marks.count;
}

/** One use of a part. */
export interface Use {
  readonly name: PartName;
  readonly variant: number;
  readonly at: Place;
}
/** Where a use is put. Left out, it is as large as it was painted and not turned. */
export type Asked = Omit<Place, "bag" | "turn" | "size"> &
  Partial<Pick<Place, "turn" | "size">>;

/** Clumps of leaves may spread where others are left out. A blade of grass would only grow taller. */
const isClump = ({ name, at }: Use): boolean =>
  at.bag === "leaves" && name !== "blades";

const marksOf = (uses: readonly Use[]): number =>
  uses.reduce(
    (sum, { name, at }) => sum + countOf(name) * Math.min(1, at.full ?? 1),
    0,
  );

/** The parts one home has placed. They wait here until it has been thinned and has aged, and `done` hands them to its paint. */
export class Uses {
  #all: Use[] = [];
  readonly #last = new Map<PartName, number>();

  get all(): readonly Use[] {
    return this.#all;
  }

  /** Places a part in a variant that the last use of it did not have. */
  add(name: PartName, draw: Draw, at: Asked): void {
    const { many } = BOOK[name];
    const own = Math.trunc(draw() * many);
    this.#put(name, own === this.#last.get(name) ? (own + 1) % many : own, at);
  }

  /** The same for parts in rows and columns. They count their variants, so that no two neighbors are the same. */
  addNth(name: PartName, of: number, at: Asked): void {
    const { many } = BOOK[name];
    this.#put(name, ((of % many) + many) % many, at);
  }

  #put(name: PartName, variant: number, at: Asked): void {
    const { bag }: Kind = BOOK[name];
    this.#last.set(name, variant);
    this.#all.push({ name, variant, at: { bag, turn: 0, size: 1, ...at } });
  }

  /** Puts others in the place of all uses from `from` on. */
  replaceFrom(from: number, change: (uses: readonly Use[]) => Use[]): void {
    this.#all.push(...change(this.#all.splice(from)));
  }

  /** How many marks they come to, and how many of those are in clumps of leaves. */
  get marks(): number {
    return marksOf(this.#all);
  }
  get leaves(): number {
    return marksOf(this.#all.filter(isClump));
  }

  /** Leaves out clumps of leaves, one in every so many as they were laid, and spreads the others over the room that leaves. */
  thin(keep: number): void {
    const by = 1 / Math.sqrt(keep);
    let due = 0.5;
    this.#all = this.#all.flatMap((use) => {
      if (!isClump(use)) return [use];
      due += keep;
      if (due < 1) return [];
      due--;
      const { at } = use;
      const mark = (at.mark ?? at.size) * by;
      return [{ ...use, at: { ...at, mark, size: at.size * by } }];
    });
  }

  /** Moves the uses from `from` on. */
  moveFrom(from: number, to: (at: Place) => Place): void {
    this.replaceFrom(from, (uses) =>
      uses.map((use) => ({ ...use, at: to(use.at) })),
    );
  }

  done(paint: Paint): void {
    for (const { name, variant, at } of this.#all) {
      paint.part(`home ${name}`, variant, BOOK[name].paintIt, at);
    }
  }
}
