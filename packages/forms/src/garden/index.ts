// What a household leaves out and grows in its garden. Each stands on its own,
// for one piece of the code that lives in the house.

import { type Stream, drawsFrom } from "@gaia/numbers";
import type { Age, Form } from "../form.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import { appleTree } from "./apple.ts";
import { vegetables } from "./vegetables.ts";
import { washing } from "./washing.ts";
import { well } from "./well.ts";
import { barrow, bench, hives, woodpile } from "./work.ts";
import { Site, type Yard } from "./yard.ts";

/** How each is painted, the ground and the height it is given, and half the width of what stops a person. Some reach a little past what they are given. */
const THINGS = {
  hives: { paint: hives, radius: 1.1, height: 1.1, stops: 0.6 },
  well: { paint: well, radius: 1, height: 2.4, stops: 0.75 },
  bench: { paint: bench, radius: 0.85, height: 0.9, stops: 0.45 },
  washing: { paint: washing, radius: 1.75, height: 2, stops: 0.2 },
  vegetables: { paint: vegetables, radius: 1.7, height: 1, stops: 0.2 },
  woodpile: { paint: woodpile, radius: 1, height: 1.2, stops: 0.6 },
  barrow: { paint: barrow, radius: 0.8, height: 0.9, stops: 0.35 },
  apple: { paint: appleTree, radius: 1.7, height: 3.4, stops: 0.2 },
} as const satisfies Readonly<
  Record<
    string,
    Readonly<Record<"radius" | "height" | "stops", number>> & {
      readonly paint: (yard: Yard, seed: number) => void;
    }
  >
>;

export interface GardenAsked {
  readonly thing: keyof typeof THINGS;
  /** From thriving to ruined. */
  readonly age: Age;
  readonly rand: Stream;
}

export function garden({ thing, age, rand }: GardenAsked, parts: Parts): Form {
  const { paint, radius, height, stops } = THINGS[thing];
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
  return {
    paints: [firm.paint, loose.paint],
    radius,
    height,
    sink: 0.05,
    solids: [{ at: [0, 0, 0], radius: stops, height: 1 }],
  };
}
