// Shrubs, from a single young plant in the grass to an old giant with a garden
// at its feet.

import { type Stream, type Vec3, fbm, lerp } from "@gaia/numbers";
import type { Age, Form, Post, Weight } from "../form.ts";
import { PER_MARK } from "../paint/marks.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import type { Turn } from "../paint/turns.ts";
import { berry } from "./berry.ts";
import { broom } from "./broom.ts";
import { careAt } from "./care.ts";
import { cottage, hydrangea } from "./garden.ts";
import type { Grown, Growing, Temper } from "./growing.ts";
import { BUDGET, Held } from "./held.ts";
import { juniper } from "./juniper.ts";
import { lilac } from "./lilac.ts";
import { rose } from "./rose.ts";
import { after, leaned } from "./sow.ts";
import { ROUND } from "./strokes.ts";
import { topiary } from "./topiary.ts";
import { bramble, fern } from "./wild.ts";

const SPECIES = {
  cottage,
  hydrangea,
  rose,
  lilac,
  berry,
  broom,
  fern,
  bramble,
  juniper,
  topiary,
} as const satisfies Readonly<Record<string, (g: Growing) => Grown>>;
type Species = keyof typeof SPECIES;

/** Those that keep their shape however long nobody comes: one is tied to its bower, one is clipped, and one has no wood to bend. */
const UPRIGHT: ReadonlySet<Species> = new Set(["rose", "fern", "topiary"]);

export interface ShrubAsked {
  readonly form: Species;
  readonly bloom: Temper;
  /** From trivial to vital, and from thriving to ruined. */
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
}

/** Half the width of a shrub's leaves at each weight, in meters, and the share of its marks a species plans for. Large shrubs come in under it, so they ask for more leaves. */
const SIZES = [
  { wide: 0.5, fill: 0.88 },
  { wide: 0.78, fill: 0.92 },
  { wide: 1.12, fill: 1 },
  { wide: 1.6, fill: 1.08 },
  { wide: 2.15, fill: 1.12 },
] as const;

/** Years without care bring a shrub down: its middle sinks and its boughs lie out along the ground, toward the angle `a` and as far as `k` says. */
function settle(planter: Held, a: number, k: number): void {
  const sunk = ([x, y, z]: Vec3): Vec3 => {
    const high = Math.max(0, y);
    const px = x + Math.cos(a) * high * k * 0.9;
    const pz = z + Math.sin(a) * high * k * 0.9;
    const fall = 0.35 + 0.65 * fbm(px * 0.9 + 7, pz * 0.9, 2);
    return [px, y - high * k * fall, pz];
  };
  const over = leaned(a, Math.atan(0.9 * k));
  planter.change(({ at }) => {
    if (at.bag === "grass") return at;
    const p = sunk(at.p);
    // A part goes where its place goes, and a long one leans over with it.
    if (at.size <= 0.3) return { ...at, p };
    return { ...at, p, turn: after(over, at.turn as Turn) };
  });
  const { leaves, bloom } = planter.paint.bags;
  for (const { numbers } of [leaves, bloom]) {
    for (let i = 0; i < numbers.length; i += PER_MARK) {
      const p = sunk(numbers.slice(i, i + 3) as unknown as Vec3);
      for (const [axis, x] of p.entries()) numbers[i + axis] = x;
    }
  }
}

export function shrub(
  { form, bloom, weight, age, rand }: ShrubAsked,
  parts: Parts,
): Form {
  const own = rand.fork(form);
  const draw = (): number => own.next();
  const { wide, fill } = SIZES[weight];
  const budget = BUDGET[weight];
  const care = careAt(age);
  const planter = new Held(new Paint(parts));
  const solids: Post[] = [];
  const falls = !UPRIGHT.has(form);
  const { radius, height } = SPECIES[form]({
    planter,
    draw,
    care,
    weight,
    temper: bloom,
    w: wide * own.range(0.88, 1.08) * (falls ? lerp(1, 0.92, care.lean) : 1),
    n: budget * fill,
    solids,
  });
  if (falls) {
    const a = draw() * ROUND;
    const k = 0.3 * care.lean * care.lean;
    if (k > 0.02) settle(planter, a, k);
  }
  planter.trim(budget);
  return { paints: [planter.release()], radius, height, sink: 0.1, solids };
}
