// Which volumes make up a home, how they lean on one another, and where its door,
// porch, chimneys and dormers are.

import type { Stream } from "@gaia/numbers";
import type { Weight } from "../form.ts";
import {
  type Door,
  type Dormers,
  Draft,
  type Glass,
  type Porch,
  type Stack,
} from "./draft.ts";
import { frontHip } from "./gathered.ts";
import { GROWTHS, type Growth } from "./growths.ts";
import { cottage, hut } from "./small.ts";
import type { Tradition } from "./traditions.ts";
import type { Volume } from "./volumes.ts";

/** In meters, in the home's own space. It faces +z, and its floor lies at 0. */
export interface HomePlan {
  readonly weight: Weight;
  /** The one it began with first. */
  readonly volumes: readonly Volume[];
  readonly door: Door;
  readonly porch: Porch | undefined;
  readonly stacks: readonly Stack[];
  readonly dormers: readonly Dormers[];
  /** Whether a hut is tall enough for a loft with a hatch. */
  readonly hasLoft: boolean;
}

export function planHome(
  rand: Stream,
  weight: Weight,
  growth: Growth,
  tradition: Tradition,
): HomePlan {
  const draw = rand.fork("shape");
  const m = rand.fork("hand").next() < 0.5 ? -1 : 1;
  const d = new Draft(tradition, weight, m, draw);
  if (weight === 0) hut(d, growth);
  else {
    if (weight === 1) cottage(d, growth);
    else draw.pick(GROWTHS[growth])(d);
    if (d.glass !== undefined) extend(d, d.glass);
    d.center();
  }
  const { volumes, door, porch, stacks, dormers, hasLoft } = d;
  return { weight, volumes, door, porch, stacks, dormers, hasLoft };
}

/** What generations add to a great house: a hall as big as the first one, joined to it by a lower range, and a glasshouse on a warm wall. */
function extend(d: Draft, glass: Glass): void {
  const { t, one, main } = d;
  const isLeft = glass.u > 0;
  const us = d.volumes.flatMap((v) => cornersOf(v, d.m));
  const edge = isLeft ? Math.min(...us) : Math.max(...us);
  const from = (a: number, b: number): readonly [number, number] =>
    isLeft ? [edge - b, edge - a] : [edge + a, edge + b];
  const gap = d.range(1.8, 3);
  const wide = d.range(4.4, 5.4);
  const front = d.range(0.4, 2.4);
  const back = -d.range(6.4, 8);
  const h = one + (d.flip() ? 0 : -0.25);
  d.along("range", from(-0.6, gap + 0.4), [-1.1, -5.3], h, {
    hipIn: 0,
    hipOut: 0,
    pitch: 0.95,
  });
  const tall = d.low || d.flip() ? main : main - t.floor * 0.45;
  const hall = d.across("hall", from(gap, gap + wide), [front, back], tall, {
    pitch: 1.08,
    hipFront: frontHip(d, 0.4),
  });
  d.stack(hall, 0, -hall.l * d.range(0.05, 0.25));
  d.dormer(hall, isLeft ? "in" : "out", 2, 0.5);
  if (d.flip(0.6)) {
    const u = isLeft ? edge - gap - 0.1 : edge + gap + 0.1;
    d.raised("stair", [u, -5.6], 1.15, hall.h + t.floor * 0.55);
  }
  d.lean("glass", [glass.u, glass.z], glass.fall, [2.1, 3.8], 2.75, {
    skin: "glass",
    thick: 0.05,
    ov: 0.12,
    oz: 0.05,
    h: 2,
    rise: 0.75,
  });
}

/** How far the corners of a volume lie toward the side the home grew to. Summed in this order, for the sums that center a house round otherwise, and all that is painted later follows from these. */
function cornersOf(v: Volume, m: number): number[] {
  if (v.round) return [m * v.x - v.radius, m * v.x + v.radius];
  const { elements: e } = v.frame;
  return [-1, 1].flatMap((a) =>
    [-1, 1].map(
      (b) => m * (v.x + e[0] * (v.cx + (a * v.w) / 2) + (e[8] * b * v.l) / 2),
    ),
  );
}
