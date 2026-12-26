// Who makes which kind of thing. A new kind is one more line here.

import {
  type Age,
  type FlowersAsked,
  type Form,
  type GardenAsked,
  type HomeAsked,
  type LandmarkAsked,
  type Parts,
  type RockAsked,
  type ShrubAsked,
  type TreeAsked,
  type Weight,
  flowers,
  garden,
  home,
  landmark,
  rock,
  shrub,
  tree,
} from "@gaia/forms";
import type { Stream } from "@gaia/numbers";
import type { Placed } from "@gaia/plan";

/** What a maker is told of a thing. */
interface Asked {
  /** The options that were chosen for it, by the names the plan's catalog gives them. */
  readonly chosen: Placed["chosen"];
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
  /** The land under a house, which stands only once. */
  readonly land?: HomeAsked["land"];
}

type Maker = (asked: Asked, parts: Parts) => Form;

/** A maker whose choices are those of the catalog under the same names. */
const by =
  <Own>(make: (asked: Own, parts: Parts) => Form): Maker =>
  ({ chosen, ...asked }, parts) =>
    make({ ...chosen, ...asked } as Own, parts);

/** The things of a garden have nothing to choose. */
const inGarden =
  (thing: GardenAsked["thing"]): Maker =>
  ({ age, rand }, parts) =>
    garden({ thing, age, rand }, parts);

const MAKERS: Readonly<Record<string, Maker>> = {
  flowers: by<FlowersAsked>(flowers),
  home: by<HomeAsked>(home),
  landmark: by<LandmarkAsked>(landmark),
  rock: by<RockAsked>(rock),
  shrub: by<ShrubAsked>(shrub),
  tree: by<TreeAsked>(tree),
  apple: inGarden("apple"),
  barrow: inGarden("barrow"),
  bench: inGarden("bench"),
  hives: inGarden("hives"),
  vegetables: inGarden("vegetables"),
  washing: inGarden("washing"),
  well: inGarden("well"),
  woodpile: inGarden("woodpile"),
};

export function made(kind: string, asked: Asked, parts: Parts): Form {
  const maker = MAKERS[kind];
  if (maker === undefined) throw new Error(`Nobody makes a ${kind}.`);
  return maker(asked, parts);
}
