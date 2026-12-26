// Single things that the page wants as soon as they are finished, long before the
// world is whole: it paints a picture of the land while a person waits.

import { Growing, type Stand, numbered } from "@gaia/pieces";
import { buildOf } from "@gaia/plan";
import { type LaidRecord, laid, withPlacements } from "./laid.ts";
import { Filling } from "./filling.ts";
import type { NewPart } from "./work/site.ts";
import type { Stood } from "./world.ts";

export interface FinishedThing {
  /** Every place where it stands, with the id of the code it stands for there. */
  readonly stands: readonly (Stand & { readonly id: string })[];
  /** Its record, that of the yard at each place that has one, and one with only the shared parts all of them use, as `recordsIn` reads them. */
  readonly file: Uint8Array;
}

/** Gives the shared parts with these names. */
type PartsOf = (names: readonly string[]) => readonly NewPart[];

/** The records with a library of their own, so nobody has to know the parts of the whole world. */
function fileOf(records: readonly LaidRecord[], partsOf: PartsOf): Uint8Array {
  const library = new Growing();
  const names = records.flatMap(({ placements }) => placements?.parts ?? []);
  const ids = [...new Set(names)];
  for (const [id, numbers] of partsOf(ids)) library.add(id, numbers);
  const { marks, heads } = library.library;
  const filling = new Filling();
  for (const record of records) {
    const { placements } = record;
    filling.add(
      placements === undefined
        ? record
        : withPlacements(record, numbered(placements, library)),
    );
  }
  filling.add(laid({ type: "parts", ids, marks, heads }));
  return filling.whole();
}

/** One build with all that belongs to it. */
interface Whole {
  readonly stood: Stood[];
  /** The ids of the code whose yards belong to it. */
  readonly yards: Set<string>;
  thing?: LaidRecord | undefined;
  /** What is finished of its yards. Nothing is drawn of some. */
  readonly made: Map<string, LaidRecord | undefined>;
  isWanted: boolean;
  isFinished: boolean;
  isTold: boolean;
}

/** What the page wants of the builds, each with its yards. */
export class Watched {
  readonly #tell: (thing: FinishedThing) => void;
  readonly #wholes = new Map<string, Whole>();
  /** Which build stands for some code. */
  readonly #builds = new Map<string, Whole>();
  #makeAgain: (stood: readonly Stood[]) => void = () => {};

  constructor(tell: (thing: FinishedThing) => void) {
    this.#tell = tell;
  }

  /** Learns what stands where, and by the ids of their code which places have a yard. `makeAgain` makes a thing and its yards once more, which is quick, since they were kept. */
  begin(
    stood: readonly Stood[],
    yards: ReadonlySet<string>,
    makeAgain: (stood: readonly Stood[]) => void,
  ): void {
    this.#makeAgain = makeAgain;
    for (const one of stood) {
      const { name } = buildOf(one.thing);
      const { id } = one.thing.entity;
      const whole: Whole = this.#wholes.get(name) ?? {
        stood: [],
        yards: new Set(),
        made: new Map(),
        isWanted: false,
        isFinished: false,
        isTold: false,
      };
      this.#wholes.set(name, whole);
      this.#builds.set(id, whole);
      whole.stood.push(one);
      if (yards.has(id)) whole.yards.add(id);
    }
  }

  /** Takes the ids of the things that the page wants. It may ask again for more. */
  want(ids: readonly string[]): void {
    for (const id of ids) {
      const whole = this.#builds.get(id);
      if (whole === undefined || whole.isWanted) continue;
      whole.isWanted = true;
      if (whole.isFinished) this.#makeAgain(whole.stood);
    }
  }

  /** A thing is finished. */
  finish(name: string, record: LaidRecord, partsOf: PartsOf): void {
    const whole = this.#wholes.get(name) as Whole;
    whole.thing = record;
    this.#check(whole, partsOf);
  }

  /** The yard of some code is finished. */
  finishYard(
    id: string,
    record: LaidRecord | undefined,
    partsOf: PartsOf,
  ): void {
    const whole = this.#builds.get(id) as Whole;
    whole.made.set(id, record);
    this.#check(whole, partsOf);
  }

  /** Tells of a build once all of it is there, if it is wanted. Else it is let go, since it can be made again. */
  #check(whole: Whole, partsOf: PartsOf): void {
    const { stood, yards, made, thing } = whole;
    if (thing === undefined || made.size < yards.size) return;
    whole.isFinished = true;
    if (whole.isWanted && !whole.isTold) {
      whole.isTold = true;
      const drawn = [...made.values()].filter((record) => record !== undefined);
      this.#tell({
        stands: stood.map(({ thing: { entity }, stand }) => ({
          id: entity.id,
          ...stand,
        })),
        file: fileOf([thing, ...drawn], partsOf),
      });
    }
    whole.thing = undefined;
    made.clear();
  }
}
