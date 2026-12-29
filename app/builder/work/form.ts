// What a build of the plan is painted as, and what is told of it whatever it is.

import {
  type Age,
  type Form,
  type Placed as Use,
  type Weight,
  hashOf,
} from "@gaia/forms";
import type { Footing } from "@gaia/land";
import type { Ask, WithClose } from "../keep.ts";
import { streamOf } from "@gaia/numbers";
import type { Look, Packing } from "@gaia/pieces";
import type { Build, Placed } from "@gaia/plan";
import type { ClosePiece } from "../close.ts";
import type { LaidRecord } from "../laid.ts";
import type { ThingRecord } from "../records.ts";
import { type Afar, farUses } from "./afar.ts";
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
  readonly records: readonly LaidRecord[];
  readonly close?: ClosePiece;
  readonly afar: Afar;
  readonly parts: readonly NewPart[];
}

/** The same while it is made, before it is kept. */
export type Grown = WithClose<Omit<ThingMade, "close">>;

/** One build as it was painted. */
export class Painted {
  readonly name: string;
  readonly #kind: string;
  readonly #form: Form;
  readonly packing: Omit<Packing, "body">;

  /** `height` is that of the ground under it, for whoever asks. */
  constructor(
    { kind, chosen }: Placed,
    build: Build,
    site: Site,
    height?: Ask,
  ) {
    const { name, seed, weight, age } = build;
    this.name = name;
    this.#kind = kind;
    this.#form = made(
      kind,
      {
        chosen,
        weight: weight as Weight,
        age: age as Age,
        rand: streamOf(seed),
        ...(height && { land: { height } }),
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
    const { solids, lamps = [], chimneys } = this.#form;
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
      ...(chimneys !== undefined && { chimneys }),
    };
  }

  afar(strokes: FarStrokes): Afar {
    return {
      ...this.#stance,
      strokes,
    };
  }
}
