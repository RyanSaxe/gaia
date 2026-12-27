// How the land looks where good or poor code stands: whole and green, dry, or
// failed. It follows from the scores of the code alone, so a place is as dry on
// arrival as on the map.

import { clamp, fbm, smooth } from "@gaia/numbers";
import {
  type Box,
  type Files,
  type Plan,
  type Placed,
  boxAbout,
  type Notes,
  drawerOf,
  filed,
  wholeness,
} from "@gaia/plan";
import type { LandPlan } from "./relief/land.ts";

export { wholeness };

/** How a thing is kept, from 0 ruined to 4 thriving, cut from how whole it looks, so it always agrees with the land it stands on. */
export const keptStep = (quality: number): number =>
  [0.001, 0.25, 0.81, 1].filter((least) => wholeness(quality) >= least).length;

/** How far a thing speaks, and how far the land of one region runs into that of the next, in meters. */
const REACH = 17;
const BORDER = 11;
/** How far the weathered ground round a weak or ruined thing reaches beyond its foot, in meters. */
const RUIN = 14;
const HOME_RUIN = 18;
/** How far beyond its walls a house is weathered as one thing with its yard, in meters. */
const HOME = 3.2;
/** The score of land outside every region. No code speaks for it, so it is green. */
const OPEN = 0.86;
/** Meters between the points where care is worked out, at the most. */
const STEP = 3.5;

/** The quality the land shows, on a grid over the world, and the houses near a place. */
export interface CareMap {
  readonly n: number;
  /** The points along each side of the land as it was at first, and the width in meters that they covered. */
  readonly first: number;
  readonly span: number;
  readonly quality: Float64Array;
  /** How loudly the land itself speaks among what stands on it: as loudly as half of all things are spoken to. */
  readonly voice: number;
  readonly houses: Files;
}

/** How loudly a thing speaks for its land. A home or landmark speaks ten times as loudly as a tree or a rock does, and what is important speaks louder. What is poor speaks up to eleven times as loudly as what is sound: a mean over a whole neighborhood hides its worst part, and a bad corner of a good project should be a dead corner. */
const voiceOf = ({ stature, entity }: Placed): number =>
  (stature === "walls" ? 10 : 1) *
  Math.max(0.2, entity.importance) *
  (1 + 10 * smooth(0.66, 0.44, entity.quality));

/** Spreads what lies on a grid of n by n over `s` cells. What would leave the grid stays at its rim. */
function spread(from: Float64Array, n: number, s: number): Float64Array {
  const reach = Math.min(n - 1, Math.ceil(3.5 * s));
  const falloff = Float64Array.from({ length: reach + 1 }, (_, i) =>
    Math.exp((-i * i) / (2 * s * s)),
  );
  const first = falloff[0] as number;
  const all = falloff.reduce((a, b) => a + 2 * b, -first);
  const spill = (
    out: Float64Array,
    v: number,
    line: number,
    i: number,
    along: number,
  ): void => {
    for (let d = -reach; d <= reach; d++) {
      const at = line + clamp(i + d, 0, n - 1) * along;
      out[at] =
        (out[at] as number) + (v * (falloff[Math.abs(d)] as number)) / all;
    }
  };
  let was = from;
  for (const [along, across] of [
    [1, n],
    [n, 1],
  ] as const) {
    const out = new Float64Array(n * n);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const v = was[j * across + i * along] as number;
        if (v !== 0) spill(out, v, j * across, i, along);
      }
    }
    was = out;
  }
  return was;
}

/** The score of each point's own region. */
function regionScores(
  { regions, ground: { grid } }: Pick<Plan, "regions" | "ground">,
  n: number,
  middle: (i: number) => number,
): Float64Array {
  const cell = (i: number): number =>
    Math.floor((middle(i) - grid.min) / grid.step);
  return Float64Array.from({ length: n * n }, (_, k) => {
    const a = cell(k % n);
    const b = cell(Math.floor(k / n));
    if (a < 0 || b < 0 || a >= grid.n || b >= grid.n) return OPEN;
    return regions[grid.region[b * grid.n + a] as number]?.quality ?? OPEN;
  });
}

/** Measures how cared for the land is. The voice of the land follows from all of it at once, so `settled` may hold on to that of the land before. */
export function careOf(
  plan: Plan,
  settled = (voice: number): number => voice,
): CareMap {
  const { placed, size, drawn = size } = plan;
  const span = drawn * 1.15;
  const first = Math.ceil(span / STEP);
  // Where the land has become wider, points come on every side, and none of the old ones moves.
  const won = Math.ceil((((size - drawn) * 1.15) / 2 / span) * first);
  const n = first + 2 * won;
  const cell = (v: number): number =>
    clamp(Math.floor((v / span + 0.5) * first) + won, 0, n - 1);
  const middle = (i: number): number => ((i - won + 0.5) / first - 0.5) * span;
  const at = (t: Placed): number => cell(t.z) * n + cell(t.x);
  const weight = new Float64Array(n * n);
  const told = new Float64Array(n * n);
  for (const t of placed) {
    const w = voiceOf(t);
    const i = at(t);
    weight[i] = (weight[i] as number) + w;
    told[i] = (told[i] as number) + w * t.entity.quality;
  }
  const good = spread(told, n, REACH / STEP);
  const much = spread(weight, n, REACH / STEP);
  const land = spread(regionScores(plan, n, middle), n, BORDER / STEP);
  const near = placed
    .map((t) => much[at(t)] as number)
    .toSorted((a, b) => a - b);
  const voice = settled(Math.max(1e-9, 0.55 * (near[near.length >> 1] ?? 1)));
  const quality = land.map(
    (q, i) => ((good[i] as number) + q * voice) / ((much[i] as number) + voice),
  );
  // Weak and ruined things are too small a share of a healthy neighborhood to be heard through its mean, so they stamp the ground round themselves clearly.
  for (const { x, z, foot, stature, entity } of placed) {
    const bad = smooth(0.58, 0.44, entity.quality);
    if (bad <= 0) continue;
    const reach = stature === "walls" ? HOME_RUIN : RUIN;
    const far = foot + reach * (0.45 + 0.55 * bad);
    for (let j = cell(z - far); j <= cell(z + far); j++) {
      for (let i = cell(x - far); i <= cell(x + far); i++) {
        const off = Math.hypot(middle(i) - x, middle(j) - z);
        const k = j * n + i;
        const own = quality[k] as number;
        const by = smooth(far, foot + 0.25 * reach, off);
        quality[k] = Math.min(own, own + (entity.quality - own) * bad * by);
      }
    }
  }
  return {
    n,
    first,
    span,
    quality,
    voice,
    houses: filed(32, housesOf(plan).map(yardBox)),
  };
}

const yardBox = ({ x, z, foot }: Placed): Box => boxAbout(x, z, foot + HOME);

export const isHouse = ({ stature }: Placed): boolean => stature === "walls";
const housesOf = ({ placed }: Pick<Plan, "placed">): Placed[] =>
  placed.filter(isHouse);

/** 0 fresh green, 0.5 a dry summer, 1 land that has failed. Only good code stands on fresh green. The green of ordinary code has some straw in it, and near ruin the land fails. `broad` and `fine` are two noises from 0 to 1 that break the edge into tongues and tufts. */
function drynessOf(quality: number, broad = 0.5, fine = 0.5): number {
  const own = wholeness(quality);
  const whole =
    own +
    ((broad - 0.5) * 0.4 + (fine - 0.5) * 0.32) *
      smooth(0, 0.12, own) *
      smooth(1, 0.85, own);
  return 0.5 * clamp(1 - whole) + 0.5 * smooth(0.32, 0.04, whole);
}

/** The two parts of dryness: how much of the green is straw, and how far the land has failed. */
export const strawIn = (dry: number): number => clamp(2 * dry);
export const deadIn = (dry: number): number => clamp(2 * dry - 1);

interface Care {
  /** The quality the land shows: that of its region, and near a thing more and more that of the thing. */
  readonly quality: (x: number, z: number) => number;
  /** How dry it is, 0 to 1. Outside the world nobody's code lies, so the land there is green. */
  readonly dryness: (x: number, z: number) => number;
}

export function careFrom(
  plan: Pick<LandPlan, "placed" | "size" | "seed">,
  { n, first, span, quality: map, houses: files }: CareMap,
  notes: Notes,
): Care {
  const { size } = plan;
  const s = plan.seed % 911;
  const houses = housesOf(plan);
  const drawerAt = drawerOf(files, notes);
  const won = (n - first) / 2;
  const inside = (v: number): number =>
    clamp((v / span + 0.5) * first - 0.5, -won, n - won - 1.001);
  const quality = (x: number, z: number): number => {
    notes.at(x, z);
    const u = inside(x);
    const v = inside(z);
    const i = Math.floor(u);
    const j = Math.floor(v);
    const f = u - i;
    const g = v - j;
    const q = (j + won) * n + i + won;
    const at = (k: number): number => map[q + k] as number;
    return (
      (at(0) * (1 - f) + at(1) * f) * (1 - g) +
      (at(n) * (1 - f) + at(n + 1) * f) * g
    );
  };
  /** A house weathers as a whole, by its own quality. The land's tufts and tongues begin at the edge of its yard. */
  const settled = (dry: number, x: number, z: number): number => {
    const drawer = drawerAt(x, z);
    let out = dry;
    for (
      let k = files.starts[drawer] as number;
      k < (files.starts[drawer + 1] as number);
      k++
    ) {
      const t = houses[files.things[k] as number] as Placed;
      const off = Math.hypot(t.x - x, t.z - z);
      out +=
        (drynessOf(t.entity.quality) - out) *
        smooth(t.foot + HOME, t.foot + 0.3, off);
    }
    return out;
  };
  /** Where it is half dry a third noise, seven meters wide, parts straw from green, so the edge is tufts of both and never one dull color between. Dry land keeps tufts of living grass, or a whole hill is one flat yellow, and dead land keeps passages of straw, or it is one flat gray. */
  const parted = (dry: number, x: number, z: number): number => {
    const by = (fbm(x / 7 + s, z / 7 + 13, 3) - 0.5) * 3;
    const kept = smooth(0.53, 0.68, fbm(x / 11 + 57, z / 8 + s, 3));
    const straw = strawIn(dry);
    const dead = deadIn(dry);
    return (
      0.5 *
        clamp(straw + by * straw * (1 - straw)) *
        (1 - 0.6 * kept * (1 - dead)) +
      0.5 * clamp(dead + by * dead * (1 - dead)) * (1 - 0.7 * kept)
    );
  };
  return {
    quality,
    dryness: (x, z): number => {
      const broad = fbm(x / 90 + s, z / 90 + 31, 4);
      const fine = fbm(x / 26 + 7, z / 26 + s, 4);
      const dry = parted(drynessOf(quality(x, z), broad, fine), x, z);
      const out = Math.max(Math.abs(x), Math.abs(z));
      return settled(dry, x, z) * smooth(size / 2 + 30, size / 2 - 30, out);
    },
  };
}
