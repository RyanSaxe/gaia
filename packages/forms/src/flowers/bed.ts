// How flowers are planted. A bed is a long wandering patch with a heavy side,
// never a disc. Its plants stand in a few drifts that rise toward their middles,
// one soft mass of leaves joins their feet, and single seedlings run out into the
// grass.

import { type Vec3, lerp, oneOf, scale, smooth } from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import type { Post, Weight } from "../form.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { rimOf } from "../shrub/boughs.ts";
import { LAWN, type Reach, foot, turf } from "../shrub/foot.ts";
import { type Grown, type Temper, sheaves } from "../shrub/growing.ts";
import { heap } from "../shrub/heap.ts";
import { BUDGET } from "../shrub/held.ts";
import { cane, mat, straps } from "../shrub/low.ts";
import { ROUND } from "../shrub/strokes.ts";
import { CENTERS, type Trio } from "./centers.ts";
import {
  type Kind,
  PLANTINGS,
  type Planted,
  type Planting,
} from "./plantings.ts";
import type { Flowering } from "./stems.ts";
import { haze, rosette, seedlings, shoots } from "./young.ts";

/** The colors of plantings that have none of their own, by temper. */
const HUES: Readonly<Record<Temper, readonly Trio[]>> = {
  warm: [
    [R.rose, R.coral, R.gold],
    [R.coral, R.gold, R.rose],
    [R.gold, R.sun, R.coral],
  ],
  cool: [
    [R.violet, R.sky, R.daisy],
    [R.sky, R.violet, R.rose],
    [R.violet, R.rose, R.sky],
  ],
  pale: [
    [R.daisy, R.sun, R.sky],
    [R.daisy, R.rose, R.sun],
    [R.sun, R.daisy, R.violet],
  ],
};

/** Flowers that sow themselves lie as the wind left them: one dense heart with outliers, a ribbon, a crescent or a scatter. */
const LIES = ["heart", "ribbon", "crescent", "scatter"] as const;
type Lie = (typeof LIES)[number] | "bed";

/** A few plants of one color that stand together. */
interface Drift {
  /** Where it lies along and across the bed, each from -1 to 1. */
  readonly u: number;
  readonly v: number;
  /** How tall it is against the others, and how wide. */
  readonly k: number;
  readonly wide: number;
  /** Whether it is the one in three that differs. */
  readonly isOther: boolean;
}

export interface BedAsked extends Omit<Flowering, "haze"> {
  readonly weight: Weight;
  readonly planting: Planting;
  readonly temper: Temper;
  /** Half its length, in meters. */
  readonly w: number;
  /** Where it adds what a person cannot walk through. */
  readonly solids: Post[];
}

/** How a bed lies on its ground. */
class Shape {
  readonly #w: number;
  readonly #squash: number;
  readonly #bend: number;
  readonly #cos: number;
  readonly #sin: number;

  constructor(
    draw: Draw,
    turn: number,
    lie: Lie,
    { weight, w }: Pick<BedAsked, "weight" | "w">,
  ) {
    this.#w = w;
    this.#squash = squashOf(draw, lie, weight);
    const side = draw() < 0.5 ? -1 : 1;
    const [least, most] = lie === "crescent" ? [1.7, 2.3] : [0.4, 1.3];
    this.#bend = side * lerp(least, most, draw());
    this.#cos = Math.cos(turn);
    this.#sin = Math.sin(turn);
  }

  #on(u: number, across: number): Vec3 {
    return [
      (u * this.#cos - across * this.#sin) * this.#w,
      0,
      (u * this.#sin + across * this.#cos) * this.#w,
    ];
  }

  /** From its own long axis u and short axis v to the ground. */
  spot(u: number, v: number): Vec3 {
    const bent = this.#bend * (u * u - 0.35) * 0.5;
    return this.#on(u, v * this.#squash + bent);
  }

  /** The same past its two ends, where it does not bend any farther. */
  beyond(u: number, v: number): Vec3 {
    return this.#on(u, v * this.#squash + this.#bend * 0.32);
  }
}

/** How narrow a bed is across its length. */
function squashOf(draw: Draw, lie: Lie, weight: Weight): number {
  if (lie === "crescent") return 0.45;
  if (lie === "ribbon") return lerp(0.24, 0.34, draw());
  return weight < 2 ? lerp(0.36, 0.6, draw()) : lerp(0.5, 0.8, draw());
}

/** Drifts at each weight, in a bed that sowed itself and in one that was planted, and how wide they are. */
const LOOSE_DRIFTS = [3, 4, 5, 7, 9] as const;
const DRIFTS = [1, 2, 3, 4, 6] as const;
const DRIFT = [0.95, 1.05, 1, 0.85, 0.72] as const;
const LOOSE_DRIFT = [0.8, 0.75, 0.75, 0.75, 0.8] as const;

function driftsOf(
  draw: Draw,
  lie: Lie,
  weight: Weight,
  isLoose: boolean,
): readonly Drift[] {
  const first = draw() * 99;
  const count = (isLoose ? LOOSE_DRIFTS : DRIFTS)[weight];
  return Array.from({ length: count }, (_, i): Drift => {
    const isOther = i % 3 === 2;
    const a = i * 2.4 + first;
    const far = lie === "scatter" ? 1.25 : 1;
    const o = i > 0 ? lerp(0.45, 0.72, draw()) * far : 0.1;
    if (lie === "ribbon" || lie === "crescent") {
      return {
        u: lerp(-0.9, 0.9, (i + draw()) / count),
        v: wobble(draw, 0.3),
        k: lerp(0.8, 1.15, draw()),
        isOther,
        wide: lerp(0.2, 0.36, draw()),
      };
    }
    if (lie === "heart" && i === 0) {
      return { u: 0.1, v: 0, k: 1.15, isOther: false, wide: 0.52 };
    }
    return {
      u: Math.cos(a) * o * 1.1,
      v: Math.sin(a) * o * 0.75,
      k: lerp(0.9, 1.15, draw()),
      isOther,
      wide:
        lerp(0.3, 0.46, draw()) *
        DRIFT[weight] *
        (isLoose ? LOOSE_DRIFT[weight] : 1),
    };
  });
}

/** How wide the leaf masses of a bed are at each weight, how tall its plants, and how many plants keep it company in front. */
const MASS = [1.25, 1.05, 0.95, 0.8, 0.68] as const;
const TALL = [0.94, 0.97, 1, 1.1, 1.24] as const;
const FRONT = [0, 1, 3, 5, 7] as const;

/** Plantings whose seedlings are short spikes. */
const SPIKES: ReadonlySet<Planting> = new Set([
  "foxgloves",
  "spires",
  "lavender",
  "bluebells",
]);
/** Plantings that never sow a main plant into the lawn. */
const TAME: ReadonlySet<Planting> = new Set(["lilies", "lavender", "irises"]);
/** Plantings of single flowers, which bring the soft touches of color among them. The others get theirs from `haze`. */
const SINGLE: ReadonlySet<Planting> = new Set(["daisies", "poppies"]);

/** Everything about one bed that its planters share. */
interface Bed extends Planted {
  readonly asked: BedAsked;
  readonly kind: Kind;
  readonly shape: Shape;
  readonly drifts: readonly Drift[];
  readonly isLoose: boolean;
  /** The share of its grass in the color of tall grass. */
  readonly ripe: number;
}

function ripeOf({ isWild, isLoose }: Kind): number {
  if (isWild === true) return 0.3;
  return isLoose === true ? 0.05 : 0.02;
}

function bedOf(asked: BedAsked): Bed {
  const { planter, draw, care, weight, planting, temper } = asked;
  const kind: Kind = PLANTINGS[planting];
  const isLoose = kind.isLoose === true;
  const hues = oneOf((kind.hues ?? HUES)[temper], draw);
  const turn = draw() * ROUND;
  const lie = isLoose ? oneOf(LIES, draw) : "bed";
  const shape = new Shape(draw, turn, lie, asked);
  const beside = weight > 2 ? 1 : 2;
  return {
    asked,
    kind,
    planter,
    draw,
    care,
    hues,
    masses: [],
    haze: SINGLE.has(planting) ? beside : 0,
    shape,
    drifts: driftsOf(draw, lie, weight, isLoose),
    isLoose,
    ripe: ripeOf(kind),
  };
}

/** One soft mass of leaves under everything, in low unequal swells that follow the bed. Flowers that sow themselves stand in tufts, with lawn between them. */
function carpet({
  asked: { weight, w },
  planter,
  draw,
  care,
  kind,
  shape,
  drifts,
  masses,
  isLoose,
}: Bed): void {
  const loose = Number(isLoose);
  for (let i = 0; i < (3 + weight * 3) * (1 + 0.8 * loose); i++) {
    const { u, v } = drifts[i % drifts.length] as Drift;
    const off = i < drifts.length ? 0.12 : 0.5;
    const [x, , z] = shape.spot(u + wobble(draw, off), v + wobble(draw, off));
    const wide =
      w * lerp(0.26, 0.42, draw()) * MASS[weight] * (1 - 0.42 * loose);
    const h = kind.carpet * lerp(0.6, 1.25, draw()) * (1 + 0.25 * loose);
    masses.push({
      c: [x, h * 0.25, z],
      r: [wide, h * 0.8, wide * lerp(0.7, 1, draw())],
      tone: wobble(draw, 0.06),
    });
  }
  const [mid, lit] = kind.green;
  heap(planter, draw, [...masses], {
    n: BUDGET[weight] * (isLoose ? 0.24 : 0.2),
    care: { ...care, leaf: lerp(0.75, 1, care.leaf) },
    marks: [MARK.leaves, MARK.birch, MARK.ragged],
    rows: { deep: kind.isWild === true ? R.leaf : R.deep, mid, lit },
    contrast: 0.8,
    slim: 0.4,
    up: 0.6,
    depth: isLoose ? 0.1 : 0.5,
    meet: 0.85,
  });
}

/** Soft touches of color over one plant, by what is planted. */
function hazed(bed: Bed, x: number, z: number, k: number): void {
  const { planting } = bed.asked;
  const { haze: high } = bed.kind;
  if (high === undefined) return;
  const look =
    planting === "lavender"
      ? { n: 8, touch: 0.05, size: 1 }
      : { n: 1, touch: 0.04, size: 0.75 };
  haze(bed, { p: [x, high * k, z], row: bed.hues[0], ...look });
}

/** The main plants, in their drifts. `clear` is how much ground is kept free in the middle. Gives back where they stand. */
function mainPlants(bed: Bed, clear: number): readonly Vec3[] {
  const { asked, draw, care, kind, shape, drifts, masses, isLoose } = bed;
  const { weight, w } = asked;
  const loose = Number(isLoose);
  const count = kind.counts[weight] * lerp(0.62, 1, care.leaf);
  const gap = (0.55 * w) / Math.sqrt(kind.counts[weight]);
  const seats: Vec3[] = [];
  const isTaken = (x: number, z: number): boolean =>
    Math.hypot(x, z) < clear ||
    Math.hypot(x, z) > w * 1.12 ||
    seats.some((q) => Math.hypot(q[0] - x, q[2] - z) < gap);
  for (let t = 0; seats.length < count && t < count * 7; t++) {
    const drift = drifts[t % drifts.length] as Drift;
    const a = draw() * ROUND;
    const o = Math.sqrt(draw()) * 1.25;
    const seat = shape.spot(
      drift.u + Math.cos(a) * o * drift.wide,
      drift.v + Math.sin(a) * o * drift.wide,
    );
    const [x, , z] = seat;
    if (isTaken(x, z)) continue;
    seats.push(seat);
    // Leaves climb with the flowers, so no head hangs over bare ground.
    if (kind.isBare !== true) {
      shoots(bed, {
        x,
        z,
        high: kind.high * lerp(0.62, 0.42, o / 1.25) * (1 + 0.32 * loose),
        row: kind.green[0],
        n: Math.round((BUDGET[weight] * (0.15 + 0.05 * loose)) / count),
        isLoose,
        under: kind.isWild === true ? R.lawn : R.deep,
        rim: smooth(0.45, 1, o / 1.25),
        ripe: bed.ripe,
      });
    }
    if (isLoose) masses.push({ c: [x, 0, z], r: [0.11, 0.2, 0.11] });
    const k =
      lerp(1.08, isLoose ? 0.5 : 0.62, (o / 1.25) ** 1.5) *
      drift.k *
      lerp(0.86, 1.1, draw()) *
      TALL[weight];
    hazed(bed, x, z, k);
    kind.main(bed, { x, z, k, isOther: drift.isOther });
  }
  return seats;
}

/** Flowers that sow themselves have no rim. Grass stands among them and thins out into the lawn. */
function amongGrass(
  { asked: { w }, planter, draw, care, ripe }: Bed,
  seats: readonly Vec3[],
): void {
  for (let i = 0; i < (36 + 80 * w) / 5.3; i++) {
    const [x, , z] = oneOf(seats, draw);
    const a = draw() * ROUND;
    const o = 0.3 * draw() * (0.6 + 0.7 * w);
    turf(planter, draw, {
      x: x + Math.cos(a) * o,
      z: z + Math.sin(a) * o,
      long:
        lerp(0.09, 0.26, draw()) *
        (1.1 - 0.5 * draw() * (o / 0.3)) *
        (1 + 0.5 * care.wild),
      full: 1,
      tone: LAWN - 0.05 + wobble(draw, 0.05),
      dry: 0.16 * care.wild,
      ripe,
    });
  }
  for (let i = 0; i < 12 + 30 * w; i++) {
    const [x, , z] = oneOf(seats, draw);
    const s = lerp(0.03, 0.055, draw());
    planter.paint.bags.grass.add({
      p: [x + 0.05 + wobble(draw, 0.22), 0.02, z - 0.05 + wobble(draw, 0.22)],
      n: UP,
      dir: [draw() - 0.5, 0, draw() - 0.5],
      w: s * 1.4,
      h: s,
      mark: oneOf([MARK.leaves, MARK.birch], draw),
      row: R.lawn,
      tone: LAWN - 0.11 + wobble(draw, 0.04),
      face: 0,
      lift: 0.006,
      flex: 0,
      seed: draw(),
    });
  }
}

/** Seedlings that ran out into the lawn. */
function strays(bed: Bed, reach: Reach): void {
  const { asked, planter, draw, care, kind, hues, ripe } = bed;
  const { weight, w, planting } = asked;
  for (let i = 0; i < 1 + weight * 1.5; i++) {
    const a = draw() * ROUND;
    const o = Math.min(reach(a) + lerp(0.08, 0.3, draw()), w * 1.2);
    const [x, z] = [Math.cos(a) * o, Math.sin(a) * o];
    if (draw() < 0.6 && !TAME.has(planting)) {
      kind.main(bed, { x, z, k: 0.6, isOther: false });
      const high = kind.high * 0.36;
      const [row] = kind.green;
      shoots(bed, { x, z, high, row, n: 12, rim: 0.8, ripe });
      continue;
    }
    mat(planter, draw, {
      x,
      z,
      w: 0.17,
      row: hues[1],
      near: hues[1],
      flowers: care.bloom,
      n: 26,
      high: 0.06,
    });
  }
}

/** And their children, farther out on both ends of the bed: a company here and a few there, smaller the farther they went. Small beds are often neighbors in one drift, and these are what joins them. */
function children(bed: Bed): void {
  const { asked, planter, draw, kind, hues, shape, ripe } = bed;
  const { w, planting } = asked;
  for (let i = 0; i < 5; i++) {
    const o = lerp(0.95, 2.1, Math.sqrt(draw())) * Math.min(1, 1.25 / w + 0.2);
    const u = (i % 2 === 0 ? 1 : -1) * (o + wobble(draw, 0.3));
    const v = wobble(draw, 1.3) * 0.6 + wobble(draw, 0.5);
    const far = smooth(0.9, 2.1, o);
    const p = shape.beyond(u, v);
    const most = (w + 1) * lerp(0.75, 1, draw());
    const [x, , z] = scale(p, Math.min(1, most / Math.hypot(p[0], p[2])));
    seedlings(bed, {
      x,
      z,
      high:
        lerp(0.75, 0.42, far) *
        Math.min(0.5, kind.high) *
        lerp(0.85, 1.05, draw()),
      row: hues[0],
      near: hues[1],
      isSpike: SPIKES.has(planting),
      green: kind.green[0],
    });
    turf(planter, draw, {
      x: x + wobble(draw, 0.4),
      z: z + wobble(draw, 0.4),
      long: lerp(0.2, 0.12, far) * lerp(0.7, 1.2, draw()),
      full: 0.4,
      tone: LAWN - 0.03,
      ripe,
    });
  }
}

/** Low company along the sunny edge, in the bed's second and third colors. */
function front(bed: Bed, reach: Reach): void {
  const { asked, planter, draw, care, hues } = bed;
  const { weight, w } = asked;
  const [main, near, accent] = hues;
  const toSun = Math.atan2(SUNUP[2], SUNUP[0]);
  for (let i = 0; i < FRONT[weight]; i++) {
    const a = toSun + (i - weight / 2) * 0.62 + wobble(draw, 0.5);
    const o = Math.min(reach(a) * lerp(0.8, 1.02, draw()), w * 1.02);
    const [x, z] = [Math.cos(a) * o, Math.sin(a) * o];
    const kind = draw();
    if (kind < 0.6) {
      mat(planter, draw, {
        x,
        z,
        w: lerp(0.26, 0.42, draw()),
        row: draw() < 0.5 ? near : accent,
        near: main,
        flowers: care.bloom,
        n: 85,
      });
    } else if (kind < 0.8) {
      const fan = { x, z, long: 0.34, n: 12, wide: 0.016, dry: care.dry };
      straps(planter, draw, fan);
    } else rosette(bed, x, z, 0.24);
  }
}

/** What nobody pulled out. */
function overgrown(bed: Bed, reach: Reach): void {
  const { asked, planter, draw, care, kind } = bed;
  const { weight, w } = asked;
  if (care.wild > 0.3) {
    const many = care.wild ** 2 * (1 + 5 * w);
    const tall = Math.min(1, 0.4 + kind.high * 0.5);
    sheaves(
      asked,
      reach,
      many,
      () => lerp(0.35, 0.62, draw()) * tall * (0.7 + 0.15 * weight),
    );
  }
  if (care.wild <= 0.7) return;
  // How many canes come is drawn anew after each of them.
  for (let i = 0; i < Math.round(care.wild * w * 2.6 * draw() + w * 0.8); i++) {
    const a = draw() * ROUND;
    const o = reach(a) * draw();
    cane(planter, draw, {
      p: [Math.cos(a) * o, 0, Math.sin(a) * o],
      dir: [wobble(draw, 2), 1.3, wobble(draw, 2)],
      long: lerp(0.6, 1.1, draw()) * (0.35 + 0.42 * w),
      leaves: 0.9,
      flowers: 0.4,
    });
  }
}

/** Plants a whole bed round the origin. */
export function plantBed(asked: BedAsked): Grown {
  const { planter, draw, care, weight, planting, w, solids } = asked;
  const bed = bedOf(asked);
  const { kind, hues, masses, isLoose, ripe } = bed;
  // An old and important bed has grown up round something somebody set there.
  const center =
    weight === 4
      ? oneOf(CENTERS[planting], draw)({ planter, draw, care, hues, solids })
      : { radius: 0, height: 0 };
  carpet(bed);
  const seats = mainPlants(bed, center.radius);
  if (isLoose) amongGrass(bed, seats);
  const reach = rimOf(masses, { y: 0.02, most: w * 1.5 });
  strays(bed, reach);
  if (care.leaf > 0.7) children(bed);
  if (kind.isWild !== true) front(bed, reach);
  overgrown(bed, reach);
  const loose = Number(isLoose);
  foot(planter, draw, {
    reach: (a) => Math.max(0.12, reach(a)),
    n: 34 + 48 * w,
    wild: care.wild,
    creep: kind.green[0],
    tall: 0.13,
    high: 0.24 - 0.12 * loose,
    shade: 0.55 - 0.3 * loose,
    ripe,
  });
  return { radius: w * 1.12, height: Math.max(kind.high, center.height) };
}
