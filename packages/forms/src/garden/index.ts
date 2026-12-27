// What a household leaves out and grows in its garden. Each stands on its own,
// for one piece of the code that lives in the house.

import { type Stream, drawsFrom } from "@gaia/numbers";
import type { Age, Form } from "../form.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import { appleTree } from "./apple.ts";
import {
  barrowHarvest,
  barrowPlanter,
  benchArbor,
  benchStone,
  hivesRoofed,
  hivesSkeps,
  woodpileRoofed,
  woodpileRoundstack,
} from "./variants-work.ts";
import {
  appleBlossom,
  appleHarvest,
  vegetablesHerb,
  vegetablesPumpkin,
  washingQuilt,
  washingSheets,
  wellHipped,
  wellPump,
} from "./variants-yard.ts";
import { vegetables } from "./vegetables.ts";
import { washing } from "./washing.ts";
import { well } from "./well.ts";
import { barrow, bench, hives, woodpile } from "./work.ts";
import { Site, type Yard } from "./yard.ts";

type PropPainter = (yard: Yard, seed: number) => void;

/** How each is painted, the ground and the height it is given, and half the width of what stops a person. Some reach a little past what they are given. */
const THINGS = {
  hives: {
    paint: hives,
    variants: { classic: hives, roofed: hivesRoofed, skeps: hivesSkeps },
    radius: 1.1,
    height: 1.1,
    stops: 0.6,
  },
  well: {
    paint: well,
    variants: { classic: well, hipped: wellHipped, pump: wellPump },
    radius: 1,
    height: 2.4,
    stops: 0.75,
  },
  bench: {
    paint: bench,
    variants: { classic: bench, stone: benchStone, arbor: benchArbor },
    radius: 0.85,
    height: 0.9,
    stops: 0.45,
  },
  washing: {
    paint: washing,
    variants: { classic: washing, quilt: washingQuilt, sheets: washingSheets },
    radius: 1.75,
    height: 2,
    stops: 0.2,
  },
  vegetables: {
    paint: vegetables,
    variants: {
      classic: vegetables,
      pumpkin: vegetablesPumpkin,
      herb: vegetablesHerb,
    },
    radius: 1.7,
    height: 1,
    stops: 0.2,
  },
  woodpile: {
    paint: woodpile,
    variants: {
      classic: woodpile,
      roofed: woodpileRoofed,
      roundstack: woodpileRoundstack,
    },
    radius: 1,
    height: 1.2,
    stops: 0.6,
  },
  barrow: {
    paint: barrow,
    variants: {
      classic: barrow,
      harvest: barrowHarvest,
      planter: barrowPlanter,
    },
    radius: 0.8,
    height: 0.9,
    stops: 0.35,
  },
  apple: {
    paint: appleTree,
    variants: {
      classic: appleTree,
      harvest: appleHarvest,
      blossom: appleBlossom,
    },
    radius: 1.7,
    height: 3.4,
    stops: 0.2,
  },
} as const satisfies Readonly<
  Record<
    string,
    Readonly<Record<"radius" | "height" | "stops", number>> & {
      readonly paint: PropPainter;
      readonly variants: Readonly<Record<string, PropPainter>>;
    }
  >
>;

export type GardenThing = keyof typeof THINGS;

/** All visual style names offered for each garden prop (default is always "classic"). */
export const GARDEN_STYLES = {
  hives: ["classic", "roofed", "skeps"],
  well: ["classic", "hipped", "pump"],
  bench: ["classic", "stone", "arbor"],
  washing: ["classic", "quilt", "sheets"],
  vegetables: ["classic", "pumpkin", "herb"],
  woodpile: ["classic", "roofed", "roundstack"],
  barrow: ["classic", "harvest", "planter"],
  apple: ["classic", "harvest", "blossom"],
} as const satisfies Readonly<Record<GardenThing, readonly string[]>>;

export type GardenStyle = (typeof GARDEN_STYLES)[GardenThing][number];

export interface GardenAsked {
  readonly thing: GardenThing;
  /** Optional visual variant; omitted or "classic" preserves byte-identical default geometry. */
  readonly style?: GardenStyle;
  /** From thriving to ruined. */
  readonly age: Age;
  readonly rand: Stream;
}

export function garden(
  { thing, style, age, rand }: GardenAsked,
  parts: Parts,
): Form {
  const entry = THINGS[thing];
  const { radius, height, stops } = entry;
  const variants = entry.variants as Readonly<Record<string, PropPainter>>;
  const paint =
    style === undefined || style === "classic"
      ? entry.paint
      : (variants[style] ?? entry.paint);
  const seed = Math.floor(rand.next() * 1e6);
  const [firm, loose] = [
    new Site(new Paint(parts)),
    new Site(new Paint(parts)),
  ];
  const yard: Yard = {
    parts,
    firm,
    loose,
    draw: drawsFrom(seed),
    height: () => 0,
    age,
    seed: seed % 100,
    detail: 0,
  };
  paint(yard, seed);
  const actualHeight = thing === "bench" && style === "arbor" ? 2.2 : height;
  return {
    paints: [firm.paint, loose.paint],
    radius,
    height: actualHeight,
    sink: thing === "vegetables" ? 0.35 : 0.15,
    solids: [{ at: [0, 0, 0], radius: stops, height: 1 }],
  };
}
