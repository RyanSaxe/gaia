// How a chosen block becomes a thing in the world: how it looks, which exact build
// stands there, and how the ground of a place leans what stands on it.

import type { Block, Choice, Leaning, Near, Seat, Stature } from "./blocks.ts";
import type { RegionChosen } from "./character.ts";
import { restsOf, toldOf } from "./choosing.ts";
import { ecologyLean } from "./ecology.ts";
import type { Facts } from "./facts.ts";
import { type Asked, type Evidence, scoresOf } from "./ideas.ts";
import { ASKED_IN, type Judge, type Question, decide } from "./judge.ts";
import { GENERIC_SEGMENTS } from "./lands.ts";
import type { Coded } from "./model.ts";
import { cents } from "./numbers.ts";
import { type Seeds, chanceIn } from "./seeds.ts";
import { careOf, importanceOf, qualityOf } from "./steps.ts";
import { type DistrictKitChosen, districtChoiceLeaning } from "./vision.ts";
import { type Gathering, type Placed, bornAs } from "./world.ts";

type Woodland = RegionChosen["woodland"];

/** A thing that has its place, before its look is chosen. */
export interface Standing extends Coded {
  readonly block: Block;
  readonly seat: Seat;
  /** The house whose garden it stands in, by the id of its entity. */
  readonly keeper?: string;
  readonly x: number;
  readonly z: number;
  readonly turn: number;
  readonly scale: number;
  readonly foot: number;
  readonly reach: number;
}

/** Where a thing stands: meters to water, the nearest wall and the nearest way, and what gathers there. */
export interface Setting {
  readonly water: number;
  readonly home: number;
  readonly way: number;
  readonly gathering: Gathering;
  readonly woodland: Woodland;
}

/** The region a thing stands in. */
export interface Country {
  readonly index: number;
  readonly name?: string;
  readonly seed: number;
  readonly palette: string;
  readonly chosen: RegionChosen;
  /** What is told of the whole region. */
  readonly told: Question["told"];
  readonly rests: Question["rests"];
  /** Settled architectural & ecological kit for this district. */
  readonly kit?: DistrictKitChosen;
  /** Whether the district itself holds water (brook, pool, marsh). */
  readonly hasWater?: boolean;
}

const BESIDE: Readonly<Record<Near, string>> = {
  water: "by the water",
  garden: "at the walls of a house",
  path: "beside a path",
  wood: "in a wood",
  pines: "among pines",
  orchard: "in an orchard",
};

function nearby(s: Setting): Near[] {
  const grove = s.gathering === "grove";
  const holds: readonly (readonly [Near, boolean])[] = [
    ["water", s.water < 12],
    ["garden", s.home < 9],
    ["path", s.way < 5],
    ["wood", grove && (s.woodland === "old-wood" || s.woodland === "copses")],
    ["pines", grove && s.woodland === "pine-stand"],
    ["orchard", s.gathering === "orchard"],
  ];
  return holds.filter(([, here]) => here).map(([near]) => near);
}

/** Blocks whose curated district kits already guarantee cohesion, so individual instances vary cleanly within the kit instead of cloning one prop. */
const ENSEMBLE_BLOCKS = new Set([
  "wilding",
  "yardcraft",
  "wayfinding",
  "civic",
  "working",
]);

/** How much a thing goes its own way in its choice number `i`. Things of one place mostly agree, so a grove is one or two kinds of tree with a few strangers in it. */
function ownWay({ block, entity }: Standing, i: number): number {
  if (block.copies === 0) return 0.8;
  if (ENSEMBLE_BLOCKS.has(block.id) && i === 0) return 0.9;
  const isTree = block.body.stature === "crown";
  // A failing one has a story of its own.
  if (isTree && i < 2 && entity.quality < 0.55) return 1.5;
  if (i > 0) return 0.12;
  return isTree ? 0.75 : 0.25;
}

function leaningNear(
  choice: Choice,
  near: readonly Near[],
): Record<string, number> {
  const lean: Record<string, number> = { ...choice.often };
  for (const beside of near) {
    for (const [option, by] of Object.entries(choice.near?.[beside] ?? {})) {
      lean[option] = (lean[option] ?? 0) + by;
    }
  }
  return lean;
}

function leaningForChoice(
  choice: Choice,
  near: readonly Near[],
  country: Country,
  blockId: string,
  choiceName: string,
  seat: Seat,
  waterDist: number,
): Record<string, number> {
  const lean = leaningNear(choice, near);
  for (const [opt, by] of Object.entries(
    ecologyLean(
      blockId,
      choiceName,
      country.chosen,
      country.palette,
      near,
      seat,
      waterDist,
    ),
  )) {
    lean[opt] = (lean[opt] ?? 0) + by;
  }
  if (country.kit === undefined) return lean;
  const kitLean = districtChoiceLeaning(
    country.kit,
    blockId,
    choiceName,
    Object.keys(choice.options),
    near.includes("water"),
    country.hasWater === true,
  );
  for (const [opt, by] of Object.entries(kitLean)) {
    lean[opt] = by <= -90 ? -99 : (lean[opt] ?? 0) + by;
  }
  return lean;
}

function districtNoteFor(country: Country): Record<string, string> {
  if (country.kit === undefined) return {};
  return {
    ...(country.name === undefined ? {} : { district: country.name }),
    "district vernacular": country.kit.vernacular,
    "district ecology": country.kit.ecology,
    "district civic theme": country.kit.civicTheme,
  };
}

function mergeLeaning(
  base: Record<string, number>,
  extra: Leaning | undefined,
): Record<string, number> {
  if (extra === undefined) return base;
  for (const [opt, by] of Object.entries(extra)) {
    base[opt] = (base[opt] ?? 0) + by;
  }
  return base;
}

function entityForPlacement(
  thing: Standing,
  country: Country,
): Placed["entity"] {
  const { entity } = thing;
  const shouldRename =
    thing.seat === "heart" &&
    country.name !== undefined &&
    entity.of === "directory" &&
    GENERIC_SEGMENTS.has(entity.name.toLowerCase());
  return shouldRename ? { ...entity, name: country.name } : entity;
}

/** Answers what the block leaves open, and names the exact build. */
export function placedAs(
  thing: Standing,
  says: Evidence,
  country: Country,
  setting: Setting,
  judge: Judge,
  seeds: Seeds,
  extraLean?: Readonly<Record<string, Leaning>>,
): Placed {
  const { block, entity } = thing;
  const near = nearby(setting);
  const told = {
    ...(thing.seat === "heart"
      ? country.told
      : { ...toldOf(thing.facts), ...careOf(entity) }),
    ...districtNoteFor(country),
    stands: near.map((n) => BESIDE[n]).join(", ") || "in the open",
  };
  const countrySway = ENSEMBLE_BLOCKS.has(block.id) ? 0.22 : 0.55;
  const fileSway = ENSEMBLE_BLOCKS.has(block.id) ? 0.35 : 0.45;
  const swayOf = (i: number): Asked["sway"] => [
    [country.seed, countrySway],
    [seeds(`file:${entity.file ?? entity.directory}`), fileSway],
    [seeds(bornAs(entity)), ownWay(thing, i)],
  ];
  const answers = Object.entries(block.choices).map(
    ([name, choice], i): [string, string] => [
      name,
      decide(
        judge,
        {
          about: entity.id,
          name: `${block.id}.${name}`,
          round: ASKED_IN.looks,
          given: block.says,
          ask: choice.ask,
          options: choice.options,
          told,
          rests: thing.seat === "heart" ? country.rests : restsOf(thing.facts),
          guess: scoresOf(choice, { says, sway: swayOf(i) }),
        },
        mergeLeaning(
          leaningForChoice(
            choice,
            near,
            country,
            block.id,
            name,
            thing.seat,
            setting.water,
          ),
          extraLean?.[name],
        ),
      ),
    ],
  );
  const own = seeds(bornAs(entity));
  const seed =
    block.copies === 0
      ? own
      : Math.floor(chanceIn(own, "build") * block.copies);
  return {
    entity: entityForPlacement(thing, country),
    kind: block.id,
    seat: thing.seat,
    stature: block.body.stature,
    foot: cents(thing.foot),
    reach: cents(thing.reach),
    ...(thing.keeper === undefined ? {} : { keeper: thing.keeper }),
    region: country.index,
    chosen: Object.fromEntries(answers),
    build: [
      block.id,
      importanceOf(entity),
      qualityOf(entity),
      ...answers.map(([name, answer]) => `${name}=${answer}`),
      seed,
    ].join("|"),
    x: thing.x,
    z: thing.z,
    turn: thing.turn,
    scale: thing.scale,
  };
}

type Gains<K extends string> = Partial<Readonly<Record<K, number>>>;

/** How a region's woodland leans the ways its files gather. */
const WOODS: Readonly<Record<Woodland, Gains<Gathering>>> = {
  "old-wood": { grove: 1.4, stones: 0.2 },
  "pine-stand": { grove: 1.1, stones: 0.7 },
  copses: { grove: 0.7, hedge: 0.4, drift: 0.2 },
  orchard: { orchard: 1.3, garden: 0.3 },
  "lone-trees": { drift: 0.7, stones: 0.5, hedge: 0.3 },
  open: { drift: 1.2, hedge: 0.3, garden: 0.2 },
};
/** What stands in the middle of a place says how the rest gathers round it. */
const ROUND: Readonly<Record<Stature, Gains<Gathering>>> = {
  walls: { garden: 1.5, drift: -0.6, stones: -0.8 },
  crown: { grove: 0.3, garden: -3 },
  full: { hedge: 0.9, garden: -3 },
  hard: { stones: 1.1, garden: -3 },
  low: { drift: 0.8, garden: -3 },
};
/** Many small things that only hold values make a meadow and no wood. */
const MEADOW: Gains<Gathering> = { drift: 2.2, grove: -2, orchard: -2 };

export function gatheringLean(
  stature: Stature,
  facts: Facts,
  woodland: Woodland,
): Record<Gathering, number> {
  const lean = {
    garden: 0,
    grove: 0,
    hedge: 0,
    stones: 0,
    orchard: 0,
    drift: 0,
  };
  const { keeps, tells } = facts.traits;
  const isMeadow = facts.parts > 0 && keeps + tells > 0.6;
  for (const gains of [
    WOODS[woodland],
    ROUND[stature],
    isMeadow ? MEADOW : {},
  ]) {
    for (const [gathering, by] of Object.entries(gains)) {
      lean[gathering as Gathering] += by;
    }
  }
  return lean;
}

/** How tall a place stands, as what each stature gains there: a grove is trees with a sunny edge, a garden keeps its walls clear under shrubs and beds, and a drift is low with a mark here and there. */
const TALL: Readonly<Record<Gathering, Gains<Stature>>> = {
  garden: { crown: -0.55, full: 0.75, hard: 0.3, low: 0.45 },
  grove: { crown: 1.1, full: 0.15, hard: -0.2, low: -0.5 },
  hedge: { crown: -0.7, full: 1.7, hard: -0.4 },
  stones: { crown: -0.8, full: -0.1, hard: 2 },
  orchard: { crown: 1.1, full: -0.1, hard: -0.7 },
  drift: { crown: -1.5, full: -0.6, hard: -0.4, low: 1.2 },
};
const WOODED: Readonly<Record<Woodland, number>> = {
  "old-wood": 0.6,
  "pine-stand": 0.5,
  copses: -0.15,
  orchard: -0.1,
  "lone-trees": -1.1,
  open: -1.8,
};
export const tallIn = (
  gathering: Gathering,
  woodland: Woodland,
): Partial<Record<Stature, number>> => ({
  ...TALL[gathering],
  crown: (TALL[gathering].crown ?? 0) + WOODED[woodland],
});
