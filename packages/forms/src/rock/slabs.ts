// Bedded rock breaking through the turf: one tilted mass that has parted along its
// beds, so it stands in broad steps, each with a lit top and a shaded edge.

import type { Age, Weight } from "../form.ts";
import {
  type Stream,
  type Vec3,
  add,
  clamp,
  scale,
  totalOf,
  turnY,
  unit,
} from "@gaia/numbers";
import { type Group, type Spot, crumbs, polar, sunk, tipped } from "./group.ts";
import { boulder, plate, sized } from "./shapes.ts";
import {
  type Stone,
  cut,
  highest,
  lowest,
  middleOf,
  moved,
  reachOf,
  split,
  turned,
} from "./stone.ts";

interface Ledge {
  readonly beds: number;
  readonly size: Vec3;
  readonly dip: number;
  readonly turn: number;
  readonly at: Spot;
  /** How far its beds have come apart, 0 to 1. */
  readonly slip: number;
}

/** How thick each bed is: very uneven, one great one and thinner ones over or under it. */
function bedsOf(r: Stream, count: number): readonly number[] {
  const thick = Array.from({ length: count }, () => r.range(0.35, 1) ** 2);
  const whole = totalOf(thick);
  const great = r.pick([...thick.keys()]);
  // What the sum of them all comes to does not change with the great one.
  return thick.map(
    (t, i) => (i === great ? t + whole * 0.7 : t) / (whole * 1.7),
  );
}

/** One ledge. It is a single rock first and is split afterwards, so its beds always belong together. */
function ledge(r: Stream, { beds, size, dip, turn, at, slip }: Ledge): Stone[] {
  const [long, , deep] = size;
  const mass = turned(
    boulder(size, r, { great: 2, round: 0.12, chips: 6 }),
    turn,
  );
  const up = unit(
    turnY([r.range(-0.12, 0.12), Math.cos(dip), -Math.sin(dip)], turn),
  );
  const front = unit(turnY([r.range(-0.3, 0.3), 0.15, 1], turn));
  let rest = sunk({ ...mass, bed: up }, at, 0.36);
  const top = highest(rest);
  const heart = middleOf(rest);

  /** Each bed has broken back a little farther than the one under it, and the loose ones have slid. */
  const brokenBack = (bed: Stone, f: Stream): Stone => {
    const back = cut(bed, {
      n: add(front, [f.range(-0.25, 0.25), 0, f.range(-0.25, 0.25)]),
      d: reachOf(bed, front) - deep * f.range(0.06, 0.24),
    });
    if (f.next() >= 0.3 + slip) return back;
    const turnedBy = f.range(-0.12, 0.12) * (0.4 + slip);
    const slidBy = deep * f.range(-0.05, 0.16) * (0.4 + slip);
    return moved(
      turned(moved(back, scale(heart, -1)), turnedBy),
      add(heart, scale(front, slidBy)),
    );
  };
  const cracked = (bed: Stone, f: Stream): readonly Stone[] => {
    if (f.next() >= 0.35 + slip * 0.4) return [bed];
    const off = turnY([f.range(-0.4, 0.4) * long, 0, 0], turn);
    const way: Vec3 = [1, f.range(-0.1, 0.1), f.range(-0.5, 0.5)];
    const middle = middleOf(bed);
    return split(bed, add(middle, off), turnY(way, turn), 0.02 + 0.1 * slip);
  };

  const thick = bedsOf(r, beds);
  let under = 0;
  const parted = thick.flatMap((share, i) => {
    const f = r.fork(`bed ${i}`);
    let bed = rest;
    if (i < beds - 1) {
      under += share;
      const y = 0.04 + (top - 0.04) * clamp(0.12 + 0.82 * under);
      const facing = add(up, [f.range(-0.12, 0.12), 0, f.range(-0.12, 0.12)]);
      const joint: Vec3 = [heart[0], y, heart[2]];
      [bed, rest] = split(rest, joint, facing, 0.004 + 0.03 * slip);
    }
    return cracked(i > 0 ? brokenBack(bed, f) : bed, f);
  });
  return parted.filter(
    (s) => highest(s) > -0.1 && highest(s) - lowest(s) > 0.02,
  );
}

/** One ledge of a group: how many beds, its size, which way it lies and how far, and its share of the dip. */
interface Lying {
  readonly beds: readonly number[];
  readonly size: Vec3;
  readonly a: number | readonly [low: number, high: number];
  readonly far: number;
  readonly tip?: number;
}

const GROUPS: Readonly<Record<Weight, readonly Lying[]>> = {
  0: [{ beds: [2], size: [0.5, 0.27, 0.36], a: 0, far: 0 }],
  1: [{ beds: [2], size: [0.86, 0.5, 0.62], a: 0, far: 0 }],
  2: [
    { beds: [2, 3], size: [1.35, 0.8, 0.9], a: Math.PI, far: 0.25 },
    { beds: [2], size: [0.8, 0.42, 0.55], a: [-1, 1], far: 1.05 },
  ],
  3: [
    { beds: [3, 4], size: [2.1, 1.35, 1.35], a: Math.PI, far: 0.5 },
    { beds: [2], size: [1.3, 0.75, 0.85], a: [-1.2, -0.5], far: 1.55 },
    { beds: [2], size: [0.9, 0.42, 0.65], a: [0.7, 1.2], far: 1.85, tip: 0.7 },
  ],
  4: [
    { beds: [4, 5], size: [3, 2.1, 1.9], a: Math.PI, far: 0.8, tip: 0.9 },
    { beds: [3], size: [2, 1.25, 1.25], a: [-1.4, -0.8], far: 2.1 },
    { beds: [2], size: [1.5, 0.75, 1], a: [0.6, 1.1], far: 2.6, tip: 0.8 },
    { beds: [2], size: [1, 0.4, 0.7], a: [-0.2, 0.2], far: 3.3, tip: 0.7 },
  ],
};
const NAMES = ["one", "two", "three", "four"] as const;
/** How far a group reaches, by its weight. */
const REACH: Readonly<Record<Weight, number>> = {
  0: 0.5,
  1: 0.95,
  2: 1.6,
  3: 2.5,
  4: 3.8,
};
const SLIPS: Readonly<Record<Age, number>> = {
  0: 0,
  1: 0.06,
  2: 0.25,
  3: 0.55,
  4: 0.85,
};

export function slabs(w: Weight, age: Age, r: Stream): Group {
  const turn = r.range(-0.7, 0.7);
  const dip = r.range(0.14, 0.42);
  const ledges = GROUPS[w].flatMap(({ beds, size, a, far, tip = 1 }, i) => {
    const f = r.fork(NAMES[i] as string);
    const count = beds.length > 1 ? r.pick(beds) : (beds[0] as number);
    const angle = typeof a === "number" ? a : r.range(...a);
    return ledge(f, {
      beds: count,
      size,
      dip: dip * tip,
      turn: turn + f.range(-0.2, 0.2),
      at: polar(turn + angle, far),
      slip: SLIPS[age],
    });
  });
  // What fell lies flat before the broken edge.
  const reach = REACH[w];
  const count = Math.round((w + 1) * (0.3 + age * 0.45));
  const fallen = Array.from({ length: count }, (_, i) => {
    const f = r.fork(`fallen ${i}`);
    const k = reach * f.range(0.1, 0.2) + 0.05;
    const at = polar(turn + f.range(-1, 1), reach * f.range(0.75, 1));
    const size = sized(f, k, clamp(k * 0.4, 0.05, 0.2), k * 0.75);
    return sunk(tipped(plate(size, f, { chips: 2 }), f, 0.04, 0.3), at, 0.24);
  });
  const small = crumbs(r, w + 1, reach * 0.8, reach, 0.1 + 0.04 * w);
  return { stones: [...ledges, ...fallen, ...small], moss: 0.9 };
}
