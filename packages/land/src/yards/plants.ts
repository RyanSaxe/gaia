// What a household plants, and what is left of it when nobody does. Neighbors in a
// company share a kind and a color, so a bed reads as a few broad drifts and not as
// confetti.

import {
  type Flowering,
  R,
  type Site,
  type Yard as Garden,
  beds,
  blossom,
  bunch,
  careAt,
  daisy,
  foxglove,
  iris,
  poppy,
  shoots,
  spire,
  stand,
  wilds,
  wobble,
  yardBush,
} from "@gaia/forms";
import { type Vec3, add, drawsFrom, lerp, noise, oneOf } from "@gaia/numbers";
import type { Draw } from "../relief/stones.ts";
import type { Plant, Spot } from "./yard.ts";

/** Colors one household likes together: for tall plants, a second for tall and low ones, for low ones, and a surprise. */
type Taste = readonly [
  tall: number,
  second: number,
  low: number,
  surprise: number,
];
const TASTES: readonly Taste[] = [
  [R.rose, R.violet, R.daisy, R.sky],
  [R.violet, R.rose, R.sky, R.daisy],
  [R.gold, R.coral, R.daisy, R.violet],
  [R.rose, R.gold, R.daisy, R.violet],
  [R.sky, R.daisy, R.violet, R.gold],
  [R.coral, R.rose, R.gold, R.sky],
];

const TALL = [
  "foxglove",
  "spire",
  "roses",
  "spire",
  "hydrangea",
  "iris",
  "foxglove",
  "roses",
] as const;
const LOW = [
  "lavender",
  "mat",
  "roses",
  "daisies",
  "mat",
  "lavender",
  "poppies",
  "hosta",
] as const;
type Kind = (typeof TALL)[number] | (typeof LOW)[number];

/** By the age of a yard, from thriving to ruined: the share of its plants that have given way to weeds, and how tall the others grow. */
const NEGLECT = [0, 0.03, 0.68, 0.85, 0.95] as const;
const GROWN = [1.1, 0.95, 0.85, 0.85, 0.8] as const;

type Bloom = (site: Site, draw: Draw, p: Vec3, d: Vec3) => void;

/** Loose sprays of small flowers. */
const sprays =
  (row: number, size: number): Bloom =>
  (site, draw, p, d) =>
    bunch(site, draw, { p, d, row, size, many: 5, wide: 0.09, eye: R.sun });

/** One broad head of florets. */
const head =
  (row: number): Bloom =>
  (site, draw, p) => {
    const s = lerp(0.065, 0.095, draw());
    const tone = wobble(draw, 0.08);
    for (let i = 0; i < 13; i++) {
      const y = lerp(-0.2, 1, (i + draw()) / 13);
      const a = i * 2.4;
      const q = Math.sqrt(1 - y * y);
      const n: Vec3 = [Math.cos(a) * q, y, Math.sin(a) * q];
      blossom(site, draw, {
        p: add(p, [n[0] * s, n[1] * s * 0.7, n[2] * s]),
        n,
        size: 0.03,
        row,
        tone: tone + 0.07 * y - 0.06,
      });
    }
  };

/** One place of a bed while it is planted. */
interface Planting {
  readonly garden: Garden;
  readonly plot: beds.Plot;
  readonly ground: beds.Ground;
  readonly plant: Plant;
  /** The dice of this plant, and those that it shares with its company. */
  readonly draw: Draw;
  readonly shared: Draw;
  readonly row: number;
  readonly taste: Taste;
  readonly grown: number;
}

/** What grows at a place of a clump: how tall it is against the others. */
type Grows = (of: Flowering, x: number, z: number, high: number) => void;

/** Several plants of one kind that rise out of a few shoots. */
function clump(
  { garden, plant, draw }: Planting,
  [many, spread, feet]: readonly [many: number, spread: number, feet: number],
  grows: Grows,
): void {
  const { firm, parts, height, age } = garden;
  const { x, z, back } = plant;
  const at: Vec3 = [x, height(x, z), z];
  stand(firm.paint, parts, at, draw() * 6.28, (planter) => {
    const of: Flowering = { planter, draw, care: careAt(age) };
    for (let i = 0; i < feet; i++) {
      shoots(of, {
        x: wobble(draw, spread * 2),
        z: wobble(draw, spread * 2),
        high: 0.34 * (back > 0.5 ? 1.4 : 0.8),
        n: 5,
      });
    }
    for (let i = 0; i < many; i++) {
      const a = i * 2.4 + 1;
      const o = spread * Math.sqrt(i / many);
      const high = 1 - 0.32 * (i / many) + wobble(draw, 0.14);
      grows(of, Math.cos(a) * o, Math.sin(a) * o, high);
    }
  });
}

/** A rose or a hydrangea. */
function bushOf(
  { garden, plant: { x, z, seed }, grown }: Planting,
  [w, h]: readonly [w: number, h: number],
  blooms: number,
  bloom: Bloom,
  row?: number,
): void {
  const { bloom: share } = careAt(garden.age);
  yardBush(garden, {
    x,
    z,
    w: w * grown,
    h: h * grown,
    seed,
    ...(row === undefined ? {} : { row }),
    blooms: Math.round(blooms * share + 1),
    bloom,
  });
}

const PLANTS: Readonly<Record<Kind, (of: Planting) => void>> = {
  foxglove: (of) => {
    const { row, grown } = of;
    clump(of, [Math.round(4 * fewer(of)), 0.36, 5], (into, x, z, high) =>
      foxglove(into, {
        x,
        z,
        high: 1.05 * high * grown,
        row: row === R.gold ? R.rose : row,
      }),
    );
  },
  spire: (of) => {
    const { row, grown } = of;
    const tall = row === R.gold ? 0.85 : 1.05;
    const hasEyes = row === R.sky || row === R.violet;
    clump(of, [Math.round(5 * fewer(of)), 0.36, 7], (into, x, z, high) =>
      spire(into, { x, z, high: tall * high * grown, row, hasEyes }),
    );
  },
  iris: (of) =>
    clump(of, [4, 0.32, 5], (into, x, z, high) =>
      iris(into, {
        x,
        z,
        high: 0.78 * high * of.grown,
        row: oneOf([R.violet, R.violet, R.sky], of.draw),
      }),
    ),
  roses: (of) => {
    const isBack = of.plant.back > 0.5;
    const leaf = oneOf([R.leaf, R.ivy, R.leaf], of.shared);
    const size = isBack ? ([0.46, 0.74] as const) : ([0.36, 0.42] as const);
    bushOf(of, size, isBack ? 9 : 7, sprays(of.row, 0.029), leaf);
  },
  hydrangea: (of) => {
    const row = oneOf([R.sky, R.violet, R.rose], of.shared);
    bushOf(of, [0.5, 0.68], 8, head(row));
  },
  lavender: ({ plot, draw, ground, plant: { x, z }, grown, shared }) =>
    beds.lavender(plot, draw, ground, {
      x,
      z,
      w: 0.36 * grown,
      h: 0.42 * grown,
      n: 15,
      row: oneOf([R.violet, R.violet, R.sky], shared),
    }),
  daisies: (of) =>
    clump(of, [9, 0.34, 6], (into, x, z, high) =>
      daisy(into, { x, z, high: 0.42 * high * of.grown, row: R.daisy }),
    ),
  poppies: (of) => {
    const row = of.taste[0] === R.gold ? R.coral : of.row;
    clump(of, [6, 0.34, 6], (into, x, z, high) =>
      poppy(into, { x, z, high: 0.46 * high * of.grown, row }),
    );
  },
  hosta: ({ plot, draw, ground, plant: { x, z }, grown }) =>
    beds.hosta(plot, draw, ground, { x, z, n: 13, size: 0.95 * grown }),
  mat: ({ plot, draw, ground, plant: { x, z }, grown, row }) =>
    beds.mat(plot, draw, ground, {
      x,
      z,
      w: 0.52 * grown,
      n: 110,
      flowers: 80,
      row,
      h: 0.13,
    }),
};

/** Along a fence there are fewer in a clump. */
const fewer = ({ plant }: Planting): number => (plant.by === "edge" ? 0.8 : 1);

/** What has come in where a plant was. */
function weedOver(garden: Garden, { x, z, back }: Plant, draw: Draw): void {
  if (draw() >= 0.62) return;
  const isBack = back > 0.5;
  const k = lerp(0.45, 0.85, draw()) * (isBack ? 1.15 : 0.75);
  const low = ["hay", "nettles", "hay"] as const;
  wilds(garden, x, z, k, isBack ? undefined : oneOf(low, draw));
}

/** Plants the beds of a yard. */
export function plantBeds(
  garden: Garden,
  ground: beds.Ground,
  plants: readonly Plant[],
  seed: number,
): void {
  const { age, firm } = garden;
  const plot = new beds.Plot(firm.paint);
  const taste = TASTES[seed % TASTES.length] as Taste;
  for (const plant of plants) {
    const draw = drawsFrom(plant.seed + 1);
    const shared = drawsFrom(plant.company * 131 + seed);
    shared();
    const kind = shared();
    const hue = shared();
    if (draw() < NEGLECT[age]) {
      weedOver(garden, plant, draw);
      continue;
    }
    const isBack = plant.back > 0.5;
    const usual = taste[isBack ? 0 : 2];
    const other = hue < 0.85 ? taste[1] : taste[3];
    const own = (isBack ? TALL : LOW)[Math.trunc(kind * 8)] as Kind;
    PLANTS[own]({
      garden,
      plot,
      ground,
      plant,
      draw,
      shared,
      row: hue < 0.45 ? usual : other,
      taste,
      grown: lerp(0.85, 1.15, draw()) * GROWN[age],
    });
  }
  plot.done();
}

/** How large the bushes at the ends of an edge have grown, by the age of the yard. */
const SHAGGY = [1, 1, 1.05, 1.2, 1.25] as const;

/** A shrub that ties a corner down: lilac, rose, box or a shaggy evergreen. It is never one round ball: a tall heart with lower shoulders leaning on it. */
export function cornerBush(garden: Garden, { x, z, size, seed }: Spot): void {
  const { age } = garden;
  const draw = drawsFrom(seed + 4);
  const k = size * SHAGGY[age];
  const h = lerp(0.8, 1.35, noise(seed % 61, 3)) * k;
  const row = oneOf([R.violet, R.rose, R.daisy, R.coral, undefined], draw);
  const leaf = oneOf([R.leaf, R.ivy, R.leaf], draw);
  const full = row === undefined ? 0 : careAt(age).bloom;
  const look = { row: leaf, bloom: sprays(row ?? R.daisy, 0.033) };
  const a = draw() * 6.28;
  const blooms = Math.round(8 * full);
  yardBush(garden, { ...look, x, z, w: 0.46 * k, h, seed, blooms });
  const shoulders = [a, a + lerp(1.8, 3.4, draw())];
  for (const [i, e] of shoulders.entries()) {
    if (i > 0 && size <= 1) continue;
    yardBush(garden, {
      ...look,
      x: x + Math.cos(e) * 0.46 * k,
      z: z + Math.sin(e) * 0.46 * k,
      w: lerp(0.32, 0.42, draw()) * k,
      h: h * lerp(0.45, 0.72, draw()),
      seed: seed + 9 + i,
      blooms: Math.round(5 * full),
    });
  }
  if (age > 2) wilds(garden, x + wobble(draw, 1), z + wobble(draw, 1), 0.9);
}
