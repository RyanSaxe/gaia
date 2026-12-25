// Flower beds, from one self-sown clump in the grass to an old layered bed that
// grew up round something somebody set there.

import type { Stream } from "@gaia/numbers";
import type { Age, Form, Post, Weight } from "../form.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import { careAt } from "../shrub/care.ts";
import type { Temper } from "../shrub/growing.ts";
import { BUDGET, Held } from "../shrub/held.ts";
import { plantBed } from "./bed.ts";
import type { Planting } from "./plantings.ts";

export interface FlowersAsked {
  readonly planting: Planting;
  readonly mood: Temper;
  /** From trivial to vital, and from thriving to ruined. */
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
}

/** Half the length of a bed at each weight, in meters. */
const WIDE = [0.62, 0.84, 1.08, 1.44, 1.82] as const;

export function flowers(
  { planting, mood, weight, age, rand }: FlowersAsked,
  parts: Parts,
): Form {
  const own = rand.fork(planting);
  const planter = new Held(new Paint(parts));
  const solids: Post[] = [];
  const { radius, height } = plantBed({
    planter,
    draw: () => own.next(),
    care: careAt(age),
    weight,
    planting,
    temper: mood,
    w: WIDE[weight] * own.range(0.9, 1.08),
    solids,
  });
  planter.trim(BUDGET[weight]);
  return { paints: [planter.release()], radius, height, sink: 0.08, solids };
}
