// What a build of the plan is painted as, and what is told of it whatever it is.

import {
  type Age,
  type Form,
  type Placed as Use,
  type Weight,
  hashOf,
} from "@gaia/forms";
import { type Footing, groundUnder } from "@gaia/land";
import { streamOf } from "@gaia/numbers";
import type { Look, Packing } from "@gaia/pieces";
import { type Placed, buildOf } from "@gaia/plan";
import type { ClumpsRecord, NearRecord, ThingRecord } from "../records.ts";
import { type Afar, farUses, sharedStrokes } from "./afar.ts";
import type { FarStrokes } from "./looks.ts";
import { made } from "./makers.ts";
import type { NewPart, Site } from "./site.ts";

export interface ThingOrder {
  readonly type: "thing";
  /** The first of the things that share the build. */
  readonly thing: Placed;
  readonly footing: Footing;
}

export interface ThingMade {
  readonly record: ThingRecord;
  readonly near?: NearRecord;
  readonly clumps: readonly ClumpsRecord[];
  readonly afar: Afar;
  readonly parts: readonly NewPart[];
}

/** One build as it was painted. */
export class Painted {
  readonly name: string;
  readonly #kind: string;
  readonly #form: Form;
  readonly packing: Omit<Packing, "body">;

  constructor({ thing, footing }: ThingOrder, site: Site) {
    const { kind, chosen, stature } = thing;
    const { name, seed, weight, age } = buildOf(thing);
    // A house stands only once, so it can know the ground it stands on.
    const land =
      stature === "walls" ? groundUnder(site.land, thing, footing) : undefined;
    this.name = name;
    this.#kind = kind;
    this.#form = made(
      kind,
      {
        chosen,
        weight: weight as Weight,
        age: age as Age,
        rand: streamOf(seed),
        ...(land && { land }),
      },
      site.parts,
    );
    this.packing = { seed: hashOf(seed), factsFor: site.factsFor };
  }

  get paints(): Form["paints"] {
    return this.#form.paints;
  }

  /** The parts of it that are seen from afar. */
  get uses(): readonly Use[] {
    return farUses(this.paints.flatMap(({ placed }) => placed));
  }

  get #stance(): Pick<Afar, "front" | "drape"> {
    const { front, drape } = this.#form;
    return {
      front: front?.turn ?? 0,
      ...(drape !== undefined && { drape }),
    };
  }

  record(look: Look, isSoftNear = false): ThingRecord {
    const { low, high } = look;
    const { solids, lamps = [] } = this.#form;
    const reach = (a: 0 | 2): number =>
      Math.max(Math.abs(low[a]), Math.abs(high[a]));
    return {
      type: "thing",
      build: this.name,
      kind: this.#kind,
      radius: Math.max(1, Math.hypot(reach(0), reach(2))),
      height: Math.max(1, high[1] - Math.min(0, low[1])),
      ...this.#stance,
      look,
      isSoftNear,
      solids,
      lamps,
    };
  }

  afar(strokes: FarStrokes): Afar {
    return {
      ...this.#stance,
      strokes: strokes.map(([bag, marks]) => [bag, sharedStrokes(marks)]),
    };
  }
}
