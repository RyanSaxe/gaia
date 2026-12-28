// Who makes which kind of thing. A new kind is one more line here.

import {
  type Age,
  type CivicForm,
  type FlowersAsked,
  type Form,
  GARDEN_STYLES,
  type GardenThing,
  type HomeAsked,
  type LandmarkAsked,
  type Parts,
  type RockAsked,
  type ShrubAsked,
  type TreeAsked,
  type WayfindingKind,
  type Weight,
  type YardNatureKind,
  archivePavilion,
  bellTower,
  boathouse,
  civic,
  dock,
  flowers,
  garden,
  granary,
  greenhouse,
  home,
  landmark,
  lighthouse,
  observatory,
  pilings,
  plotWindmill,
  rock,
  sailboat,
  shrub,
  tree,
  watermill,
  wayfinding,
  weir,
  workshop,
  yardNature,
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

const WORKING: Readonly<
  Record<
    string,
    (
      asked: {
        readonly weight: Weight;
        readonly age: Age;
        readonly rand: Stream;
        readonly land?: NonNullable<HomeAsked["land"]>;
      },
      parts: Parts,
    ) => Form
  >
> = {
  watermill,
  greenhouse,
  lighthouse,
  observatory,
  workshop,
  granary,
  windmill: plotWindmill,
  "bell-tower": bellTower,
  archive: archivePavilion,
};

const makeWorking: Maker = ({ chosen, weight, age, rand, land }, parts) => {
  const kind = chosen["kind"] ?? "workshop";
  const build = WORKING[kind];
  if (build === undefined) throw new Error(`Nobody makes a working ${kind}.`);
  return build(
    { weight, age, rand, ...(land === undefined ? {} : { land }) },
    parts,
  );
};

const makeCivic: Maker = ({ chosen, weight, age, rand }, parts) =>
  civic(
    { form: (chosen["kind"] ?? "gazebo") as CivicForm, weight, age, rand },
    parts,
  );

const WATERFRONT: Readonly<
  Record<
    string,
    (
      asked: {
        readonly weight: Weight;
        readonly age: Age;
        readonly seed: number;
      },
      parts: Parts,
    ) => Form
  >
> = {
  dock,
  boathouse,
  weir,
  sailboat,
  pilings,
};

const makeWaterfront: Maker = ({ chosen, weight, age, rand }, parts) => {
  const kind = chosen["kind"] ?? "dock";
  const build = WATERFRONT[kind];
  if (build === undefined) {
    throw new Error(`Nobody makes a waterfront ${kind}.`);
  }
  const seed = Math.floor(rand.next() * 1e6);
  return build({ weight, age, seed }, parts);
};

const makeWayfinding: Maker = ({ chosen, weight, age, rand }, parts) =>
  wayfinding(
    {
      form: (chosen["kind"] ?? "milestone") as WayfindingKind,
      weight,
      age,
      rand,
    },
    parts,
  );

const makeYardNature =
  (fallback: YardNatureKind): Maker =>
  ({ chosen, weight, age, rand }, parts) =>
    yardNature(
      {
        form: (chosen["kind"] ?? fallback) as YardNatureKind,
        weight,
        age,
        rand,
      },
      parts,
    );

/** The things of a garden pick a deterministic visual style from their family. */
const inGarden =
  (thing: GardenThing): Maker =>
  ({ age, rand }, parts) => {
    const styles = GARDEN_STYLES[thing];
    const pick = Math.floor(rand.fork("style").next() * styles.length);
    const style = styles[pick] ?? "classic";
    return garden({ thing, style, age, rand }, parts);
  };

const MAKERS: Readonly<Record<string, Maker>> = {
  civic: makeCivic,
  flowers: by<FlowersAsked>(flowers),
  home: by<HomeAsked>(home),
  landmark: by<LandmarkAsked>(landmark),
  rock: by<RockAsked>(rock),
  shrub: by<ShrubAsked>(shrub),
  tree: by<TreeAsked>(tree),
  waterfront: makeWaterfront,
  wayfinding: makeWayfinding,
  wilding: makeYardNature("chalk-outcrop"),
  working: makeWorking,
  yardcraft: makeYardNature("pergola"),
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
