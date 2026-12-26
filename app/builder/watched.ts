// Single things that the page wants as soon as they are finished, long before the
// world is whole: it paints a picture of the land while a person waits.

import { Growing, type Stand, numbered } from "@gaia/pieces";
import { buildOf } from "@gaia/plan";
import { type LaidRecord, laid, withPlacements } from "./laid.ts";
import { Filling } from "./shelf.ts";
import type { NewPart } from "./work/site.ts";
import type { Stood } from "./world.ts";

export interface FinishedThing {
  /** Every place where it stands, with the id of the code it stands for there. */
  readonly stands: readonly (Stand & { readonly id: string })[];
  /** Its record and one with only the shared parts it uses, as `recordsIn` reads them. */
  readonly file: Uint8Array;
}

/** The record of a thing with a library of its own, so nobody has to know the parts of the whole world. */
function fileOf(record: LaidRecord, parts: readonly NewPart[]): Uint8Array {
  const library = new Growing();
  for (const [id, numbers] of parts) library.add(id, numbers);
  const { marks, heads } = library.library;
  const filling = new Filling();
  const { placements } = record;
  filling.add(
    placements === undefined
      ? record
      : withPlacements(record, numbered(placements, library)),
  );
  filling.add(laid({ type: "parts", marks, heads }));
  return filling.whole();
}

/** What the page wants of one build. */
export class Watched {
  readonly #tell: (thing: FinishedThing) => void;
  readonly #stood = new Map<string, Stood[]>();
  readonly #builds = new Map<string, string>();
  readonly #wanted = new Set<string>();
  readonly #finished = new Set<string>();
  readonly #told = new Set<string>();
  #makeAgain: (first: Stood) => void = () => {};

  constructor(tell: (thing: FinishedThing) => void) {
    this.#tell = tell;
  }

  /** Learns what stands where. `makeAgain` makes a thing once more, which is quick, since it was kept. */
  begin(stood: readonly Stood[], makeAgain: (first: Stood) => void): void {
    this.#makeAgain = makeAgain;
    for (const one of stood) {
      const { name } = buildOf(one.thing);
      this.#builds.set(one.thing.entity.id, name);
      const others = this.#stood.get(name) ?? [];
      this.#stood.set(name, others);
      others.push(one);
    }
  }

  /** Takes the ids of the things that the page wants. It may ask again for more. */
  want(ids: readonly string[]): void {
    for (const id of ids) {
      const name = this.#builds.get(id);
      if (name === undefined || this.#wanted.has(name)) continue;
      this.#wanted.add(name);
      if (this.#finished.has(name)) {
        this.#makeAgain((this.#stood.get(name) as Stood[])[0] as Stood);
      }
    }
  }

  /** A thing is finished. `partsOf` gives the shared parts with these names. */
  finish(
    name: string,
    record: LaidRecord,
    partsOf: (names: readonly string[]) => readonly NewPart[],
  ): void {
    this.#finished.add(name);
    if (!this.#wanted.has(name) || this.#told.has(name)) return;
    this.#told.add(name);
    const stood = this.#stood.get(name) ?? [];
    this.#tell({
      stands: stood.map(({ thing, stand }) => ({
        id: thing.entity.id,
        ...stand,
      })),
      file: fileOf(record, partsOf(record.placements?.parts ?? [])),
    });
  }
}
