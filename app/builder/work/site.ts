// What one thread knows of the world it helps to build.

import { Parts } from "@gaia/forms";
import {
  type MeasuredLand,
  type Paints,
  type Readings,
  landOf,
  paintsOf,
  readingsOf,
} from "@gaia/land";
import { type Country, RAMPS, rampsAt } from "@gaia/palettes";
import { Notebook, READ, type Read } from "@gaia/plan";
import {
  type Blend,
  type Library,
  type PackedPart,
  type PartFacts,
  type Ramp,
  type Use,
  factsOf,
  packLibrary,
} from "@gaia/pieces";
import { digestOf } from "../digest.ts";
import { shared } from "./memory.ts";
import { paletteNumber } from "./palettes.ts";
import type { Ask, Keep } from "../keep.ts";
import type { WorldData } from "../world.ts";

/** Marks of a shared part, as painted. */
export type NewPart = readonly [id: string, numbers: Float32Array];

/** Panes and lamps shine by themselves. */
const GLOWS: ReadonlySet<string> = new Set([
  "glass",
  "glassHigh",
  "glassLow",
  "lamp",
  "room",
]);
const USUAL: Country = "garden";

/** The ramps in daylight. A shape for afar mixes the color of a slim thing into what it lies on by these. */
export const DAYLIGHT: readonly Ramp[] = RAMPS.map((name) => ({
  colors: rampsAt(USUAL, "noon")[name].map((hex) => [
    (hex >> 16) & 255,
    (hex >> 8) & 255,
    hex & 255,
  ]),
  glows: GLOWS.has(name),
}));

/** What is told of a packed part, in the sizes it was painted in. */
const asPainted = ({
  marks,
  radius,
  blade,
  levels,
  shrink,
}: PackedPart): PartFacts => ({
  marks,
  radius: radius * shrink,
  blade: blade * shrink,
  levels,
  shrink,
});

interface UsedLibrary {
  readonly library: Library;
  readonly numbers: ReadonlyMap<string, number>;
  readonly factsFor: (use: Use) => PartFacts;
}

export class Site {
  readonly plan: WorldData["plan"];
  readonly land: MeasuredLand;
  readonly parts = new Parts();
  /** The pieces that were made before. */
  readonly keep: Keep;
  #paints: Paints | undefined;
  readonly #notes = new Notebook();
  readonly #readings: Readings;
  /** Names what every piece of the ground is made from. */
  readonly #all: string;
  readonly #said = new Map<number, number>();
  readonly #told = new Set<string>();
  readonly #learned = new Map<string, ArrayLike<number>>();
  readonly #facts = new Map<string, PartFacts>();

  constructor({ plan, held }: WorldData, keep: Keep) {
    this.keep = keep;
    this.plan = plan;
    this.land = landOf(plan, held, this.#notes);
    this.#readings = readingsOf(landOf(plan, held));
    this.#all = digestOf(this.#readings.all);
  }

  /** A piece of the ground. It is kept with a checksum of everything that it has read of the land, and is used again where all of that says the same. `from` is what else it depends on. */
  ground<Made extends { readonly parts: readonly NewPart[] }>(
    from: readonly unknown[],
    make: () => Made,
  ): Made {
    const made = this.keep.piece(
      ["ground", this.#all, ...from],
      (ask) =>
        this.#notes.of(
          (what, number) => void ask(READ.indexOf(what), number),
          make,
        ),
      this.#checksum,
    );
    return { ...made, parts: this.untold(made.parts) };
  }

  /** Tells what can be read of the land by a number, which is another one if any of it changes. */
  readonly #checksum: Ask = (what, number) => {
    const key = number * READ.length + what;
    const had = this.#said.get(key);
    if (had !== undefined) return had;
    const told = this.#readings.of(READ[what] as Read, number);
    const own = Number.parseInt(digestOf(told).slice(0, 12), 16);
    this.#said.set(key, own);
    return own;
  };

  /** Paints the land. */
  get paints(): Paints {
    return (this.#paints ??= paintsOf(this.land, this.parts));
  }

  /** Takes parts that other threads have painted. */
  learn(parts: readonly NewPart[]): void {
    for (const [id, numbers] of parts) this.#learned.set(id, numbers);
  }

  #painted(id: string): ArrayLike<number> {
    const numbers = this.parts.all.get(id) ?? this.#learned.get(id);
    if (numbers === undefined) throw new Error(`Nobody has painted ${id}.`);
    return numbers;
  }

  /** A small library of just the parts that are used. */
  libraryFor(uses: readonly Use[]): UsedLibrary {
    const ids = new Set(uses.map(({ id }) => id));
    const library = packLibrary(
      new Map([...ids].map((id) => [id, this.#painted(id)])),
    );
    const numbers = new Map(
      [...library.parts].map(([id, { number }]) => [id, number]),
    );
    return {
      library,
      numbers,
      factsFor: ({ id }): PartFacts =>
        asPainted(library.parts.get(id) as PackedPart),
    };
  }

  /** The parts that were used since it was last asked, as painted. */
  justUsed(): NewPart[] {
    return this.parts
      .justUsed()
      .map(([id, numbers]) => [id, Float32Array.from(numbers)]);
  }

  /** Those of some parts that this thread hasn't told of yet, in memory that all threads share. */
  untold(parts: readonly NewPart[]): NewPart[] {
    const fresh = parts.filter(([id]) => !this.#told.has(id));
    for (const [id] of fresh) this.#told.add(id);
    return fresh.map(([id, numbers]) => [id, shared(numbers)]);
  }

  readonly factsFor = ({ id }: Pick<Use, "id">): PartFacts => {
    const had = this.#facts.get(id);
    if (had !== undefined) return had;
    const facts = factsOf(this.#painted(id));
    this.#facts.set(id, facts);
    return facts;
  };

  readonly blendAt = (x: number, z: number): Blend => {
    const { a, b, weight } = this.land.paletteMixAt(x, z);
    return [paletteNumber(a), paletteNumber(b), weight];
  };
}
