// Stones people heaped, from three balanced ones to a mound with a door.

import type { Age, Weight } from "../form.ts";
import { type Stream, TAU, type Vec3, clamp, fbm, lerp } from "@gaia/numbers";
import { type Mesh, box, lathe, placed, reshaped } from "../mesh.ts";
import { type Group, type Spot, anyway, polar, sunk } from "./group.ts";
import { block, boulder, loaf, plate } from "./shapes.ts";
import {
  type Stone,
  cut,
  highest,
  laid,
  lowest,
  middleOf,
  moved,
  rested,
  tilted,
  turned,
} from "./stone.ts";

/** One on another, each a little smaller, never quite over the middle, on whatever lies there already. */
function balanced(
  r: Stream,
  count: number,
  big: number,
  on: readonly Stone[],
): Stone[] {
  const out: Stone[] = [];
  let k = big;
  let x = 0;
  let z = 0;
  for (let i = 0; i < count; i++) {
    const g = r.fork(`balance ${i}`);
    const size: Vec3 = [
      k * g.range(0.9, 1.1),
      k * g.range(0.3, 0.5),
      k * g.range(0.7, 0.95),
    ];
    const s = anyway(loaf(size, g), g);
    const under = [...on, ...out];
    out.push(
      under.length > 0
        ? rested(moved(s, [x, 0, z]), under, 0, k * 0.17)
        : sunk(s, [x, z], 0.22),
    );
    x += g.range(-0.12, 0.12) * k;
    z += g.range(-0.12, 0.12) * k;
    k *= g.range(0.68, 0.86);
  }
  return out;
}

/** Flat pieces in the grass round about. */
const strewn = (
  r: Stream,
  count: number,
  k: number,
  from: number,
  to: number,
): Stone[] =>
  Array.from({ length: count }, (_, i) => {
    const f = r.fork(`strewn ${i}`);
    const at = polar(f.range(0, TAU), f.range(from, to));
    const size: Vec3 = [
      k * f.range(0.6, 1.1),
      k * f.range(0.25, 0.45),
      k * f.range(0.5, 0.8),
    ];
    return sunk(anyway(plate(size, f, { chips: 3 }), f), at, 0.25);
  });

/** A pile: its foot and height, and how big its stones are. */
interface Pile {
  readonly base: number;
  readonly high: number;
  readonly k: number;
}

/** Rings of flat stones drawing in as they rise. `isKept` drops stones a course has lost. */
function coursed(
  r: Stream,
  { base, high, k }: Pile,
  outline: (t: number) => number,
  isKept: (a: number, t: number) => boolean,
): Stone[] {
  const out: Stone[] = [];
  let y = -0.12;
  for (let c = 0; y < high; c++) {
    const g = r.fork(`ring ${c}`);
    const t = Math.max(0, y / high);
    const wide = base * outline(t);
    const h = k * lerp(0.62, 0.42, t) * g.range(0.9, 1.1);
    const n = Math.max(1, Math.round((TAU * wide) / (k * 1.5)));
    for (let i = 0; i < n; i++) {
      const e = g.fork(`${i}`);
      const a = ((i + g.range(-0.2, 0.2)) / n) * TAU + c * 0.7;
      if (!isKept(a, t)) continue;
      const d = Math.max(0, wide - k * 0.45);
      const size: Vec3 = [
        ((Math.PI * wide) / n) * 1.03 + 0.01,
        h * 0.55,
        k * e.range(0.5, 0.72),
      ];
      const s = block(size, e, { chips: 6, rough: 0.09, round: 0.5 });
      const facing = tilted(s, [1, 0, 0], e.range(-0.04, 0.07));
      const uneven =
        fbm(Math.sin(a) * 1.4 + base * 9, Math.cos(a) * 1.4 + t, 2) - 0.5;
      out.push(
        moved(turned(facing, a + e.range(-0.06, 0.06)), [
          Math.sin(a) * d,
          y + h / 2 + k * 0.7 * uneven,
          Math.cos(a) * d,
        ]),
      );
    }
    y += h;
  }
  return out;
}

/** Stones of every size thrown on a pile until they lie: each on the slope of a heap, tipped as the slope tips it. */
const thrown = (
  r: Stream,
  { base, high, k }: Pile,
  count: number,
  slope: (a: number, t: number) => number,
): Stone[] =>
  Array.from({ length: count }, (_, i) => {
    const g = r.fork(`thrown ${i}`);
    const t = 1 - Math.sqrt(1 - (i + 0.5) / count);
    const a = i * 2.39996 + g.range(-0.3, 0.3);
    const d = base * (1 - t) * slope(a, t);
    const size = k * lerp(1.25, 0.62, t) * g.range(0.6, 1.35);
    const s =
      g.next() < 0.25
        ? plate(
            [size, size * g.range(0.34, 0.5), size * g.range(0.65, 0.9)],
            g,
            { chips: 5 },
          )
        : boulder(
            [size * 0.9, size * g.range(0.45, 0.7), size * g.range(0.6, 0.8)],
            g,
            { round: 0.35, chips: 2 },
          );
    const lying = tilted(
      turned(s, a + g.range(-0.6, 0.6)),
      [Math.cos(a), 0, -Math.sin(a)],
      g.range(0.1, 0.5) * (1 - t * 0.5),
    );
    return moved(lying, [
      Math.sin(a) * d,
      high * t * 0.95 * slope(a + 1, t) - k * 0.1,
      Math.cos(a) * d,
    ]);
  });

/** Four ways to heap stone: a cone, a built tower, a long back, one with its peak to the side. */
type Plan = "cone" | "tower" | "long" | "aside";

/** How a heap is stretched from a round one, how high it is against a cone, and how far its peak lies to the side. */
const PLANS: Readonly<
  Record<
    Plan,
    {
      readonly wide: readonly [x: number, z: number];
      readonly high: number;
      readonly aside: number;
    }
  >
> = {
  cone: { wide: [1, 1], high: 1, aside: 0 },
  tower: { wide: [1, 1], high: 1.05, aside: 0 },
  long: { wide: [1.45, 0.72], high: 0.72, aside: 0 },
  aside: { wide: [1.15, 0.9], high: 0.95, aside: 0.42 },
};

/** How much of its height a heap keeps with age, and how many stones lie about it. */
const KEEPS: Readonly<Record<Age, number>> = {
  0: 1,
  1: 1,
  2: 0.94,
  3: 0.8,
  4: 0.55,
};
const STREWN: Readonly<Record<Age, number>> = {
  0: 3,
  1: 4,
  2: 8,
  3: 14,
  4: 22,
};

interface Heaped {
  readonly stones: readonly Stone[];
  readonly core: Mesh;
}

/** A heap about to be made. */
interface Heap {
  readonly r: Stream;
  readonly age: Age;
  readonly isBig: boolean;
  /** Its radius at the foot, and its height. */
  readonly base: number;
  readonly high: number;
  /** Shifts the noise that makes it uneven. */
  readonly o: number;
}

/** How far a tower has drawn in at a share of its height. */
const towerAt = (t: number): number => 1 - 0.36 * t - 0.22 * t ** 4;

function tower({ r, age, isBig, base, high, o }: Heap, side: number): Heaped {
  const isKept = (a: number, t: number): boolean =>
    age < 3 ||
    t <
      (age === 3 ? 0.86 : 0.62) +
        0.5 * (fbm(Math.sin(a) + o, Math.cos(a), 2) - 0.5) +
        0.34 * -Math.cos(a - side);
  const stones = coursed(
    r.fork("heap"),
    { base, high, k: isBig ? 0.34 : 0.27 },
    towerAt,
    isKept,
  );
  const profile = [
    [base * 0.8, -0.2],
    ...[0.2, 0.4, 0.6, 0.8].map(
      (t) =>
        [
          Math.max(0.03, base * towerAt(t) - 0.24),
          high * t * (age > 2 ? 0.66 : 1),
        ] as const,
    ),
    [0.02, high * (age > 2 ? 0.55 : 0.84)],
  ] as const;
  return { stones, core: lathe(profile, r.fork("dark"), { sides: 14 }) };
}

function pile(
  { r, isBig, base, high, o }: Heap,
  plan: Plan,
  way: number,
): Heaped {
  const [sx, sz] = PLANS[plan].wide;
  const peak = PLANS[plan].aside * base;
  const placedAt = ([x, y, z]: Vec3): Spot => {
    const u = x * sx + peak * clamp(y / high);
    const v = z * sz;
    const c = Math.cos(way);
    const n = Math.sin(way);
    return [u * c + v * n, -u * n + v * c];
  };
  const stones = thrown(
    r.fork("thrown"),
    { base, high: high * 0.94, k: isBig ? 0.36 : 0.27 },
    isBig ? 110 : 66,
    (a, t) => 1 + 0.3 * (fbm(Math.sin(a) + o, Math.cos(a) + t, 2) - 0.5),
  ).map((s) => {
    const m = middleOf(s);
    const [x, z] = placedAt(m);
    return moved(s, [x - m[0], 0, z - m[2]]);
  });
  const profile = [
    [base * 0.8, -0.2],
    [base * 0.46, high * 0.36],
    [0.04, high * 0.76],
  ] as const;
  const core = reshaped(
    lathe(profile, r.fork("dark"), { sides: 12 }),
    (p): Vec3 => {
      const [x, z] = placedAt(p);
      return [x, p[1], z];
    },
  );
  return { stones, core };
}

/** A cap for a cone, no wider than what carries it. */
function capped(r: Stream, isBig: boolean, stones: readonly Stone[]): Stone {
  const f = r.fork("crown");
  const c = isBig ? 0.3 : 0.2;
  const slab = plate([c * 1.15, c * 0.42, c * 0.9], f, { chips: 4 });
  const cap = anyway(slab, f);
  const top = stones.reduce((a, s) => (highest(s) > highest(a) ? s : a));
  const [x, , z] = middleOf(top);
  return rested(moved(cap, [x, 0, z]), stones, 0, c * 0.36);
}

function heaped(isBig: boolean, age: Age, r: Stream): Heaped {
  const plan = r
    .fork("plan")
    .pick<Plan>(
      isBig ? ["cone", "long", "aside", "tower"] : ["cone", "long", "aside"],
    );
  const o = r.range(0, 90);
  const side = r.range(0, TAU);
  const way = r.range(-0.6, 0.6);
  const tall = isBig ? r.range(1.9, 2.5) : r.range(1, 1.35);
  const base = isBig ? 1.55 : 1;
  const high = tall * KEEPS[age] * PLANS[plan].high;
  const heap = { r, age, isBig, base, high, o };
  const { stones, core } =
    plan === "tower" ? tower(heap, side) : pile(heap, plan, way);
  const hasCap = age < 3 && plan === "cone" && r.next() < 0.7;
  const about = strewn(
    r,
    STREWN[age],
    isBig ? 0.3 : 0.24,
    base * 1.02,
    base * 1.6,
  );
  return {
    stones: [
      ...stones,
      ...(hasCap ? [capped(r, isBig, stones)] : []),
      ...about,
    ],
    core,
  };
}

/** The radius of a chambered cairn at its foot, and how far out its door stands. */
const ROUND = 3.55;
const DOOR = ROUND * 0.97;
/** How high the roof of its doorway is, by age. */
const ROOF: Readonly<Record<Age, number>> = {
  0: 1.3,
  1: 1.3,
  2: 1.3,
  3: 1.05,
  4: 0.6,
};
const SUNKEN: Readonly<Record<Age, number>> = {
  0: 0,
  1: 0,
  2: 0,
  3: 0.22,
  4: 0.6,
};

/** A turfed mound, cut away before its door. */
function moundOf(r: Stream, high: number, o: number, age: Age): Mesh {
  const sunken = SUNKEN[age];
  const mound = lathe(
    [
      [ROUND * 1.02, -0.5],
      [ROUND * 0.97, 0],
      [ROUND * 0.86, high * 0.36],
      [ROUND * 0.7, high * 0.64],
      [ROUND * 0.48, high * 0.86],
      [ROUND * 0.25, high * 0.97 * (1 - 0.4 * sunken)],
      [0.02, high * (1 - sunken)],
    ],
    r.fork("mound"),
    { sides: 40, wobble: 0.035, step: 0.3 },
  );
  return reshaped(mound, ([x, y, z]) => {
    const isBeforeDoor = z > 0 && Math.abs(x) < 0.95 && y < 1.55;
    const face = DOOR - 0.9 + Math.max(0, Math.abs(x) - 0.62) * 2.4;
    return [
      x,
      y + 0.14 * (fbm(x + o, z, 2) - 0.5),
      isBeforeDoor ? Math.min(z, face) : z,
    ];
  });
}

const kerbOf = (r: Stream, age: Age): Stone[] =>
  Array.from({ length: 17 }, (_, i) => {
    const f = r.fork(`kerb ${i}`);
    const a = 0.42 + ((i + f.range(-0.15, 0.15)) / 16) * (TAU - 0.84);
    const h = f.range(0.42, 0.8);
    if (f.next() < 0.05 * age) return [];
    const s = block([f.range(0.44, 0.62), h, 0.26], f, {
      chips: 7,
      rough: 0.16,
    });
    const leaning = tilted(s, [1, 0, 0], f.range(-0.2, 0.02));
    const at: Spot = [
      Math.sin(a) * (ROUND + 0.02),
      Math.cos(a) * (ROUND + 0.02),
    ];
    return [sunk(turned(leaning, a), at, 0.2)];
  }).flat();

/** The doorway: two legs with a lintel, a short wall to each side and a doorstep. */
function doorwayOf(f: Stream, age: Age): Stone[] {
  const legs = [-1, 1].map((k) => {
    const s = block([0.27, 1.1, 0.42], f, { chips: 6 });
    const leg = sunk(
      tilted(s, [0, 0, 1], k * 0.04),
      [k * 0.68, DOOR - 0.05],
      0.16,
    );
    return cut(leg, { n: [0, 1, 0], d: 1.42 });
  });
  const beam = block([1.22, 0.24, 0.46], f, { chips: 9 });
  const lintel =
    age === 4
      ? sunk(tilted(beam, [0, 0, 1], 0.42), [0.35, DOOR + 0.3], 0.1)
      : laid(
          moved(beam, [f.range(-0.05, 0.05), 0, DOOR - 0.05]),
          [0, 1, 0],
          1.42,
        );
  const sides = [-1, 1].flatMap((k) =>
    [0, 1].map((i) => {
      const s = block([0.36, 0.62 - i * 0.2, 0.22], f, { chips: 6 });
      return sunk(
        turned(s, k * (0.5 + 0.25 * i)),
        [k * (1.15 + i * 0.5), DOOR + 0.02 - i * 0.12],
        0.2,
      );
    }),
  );
  const doorstep = plate([0.62, 0.09, 0.4], f, { chips: 3 });
  return [...legs, lintel, ...sides, sunk(doorstep, [0, DOOR + 0.45], 0.3)];
}

/** A flat stone on the mound's back, and a few balanced on it. */
function crownOf(
  r: Stream,
  slab: Stone,
  high: number,
  under: readonly Stone[],
): Stone[] {
  const seat = moved(slab, [0, high - lowest(slab) - 0.12, 0]);
  const count = r.pick([1, 2, 3]);
  const lying = [...under, seat];
  return [seat, ...balanced(r.fork("crown"), count, 0.36, lying)];
}
/** A chambered cairn: a turfed mound held in by a kerb, with a low stone door facing the path. */
function chambered(age: Age, r: Stream): Group {
  const high = r.range(1.9, 2.35);
  const o = r.range(0, 90);
  const mound = moundOf(r, high, o, age);
  const f = r.fork("door");
  const stones = [...kerbOf(r, age), ...doorwayOf(f, age)];
  const roof = ROOF[age];
  const dark = placed(
    box(1.3, roof + 0.6, 0.6),
    [0, (roof - 0.6) / 2, DOOR - 0.75],
    0,
  );
  const isCrowned = age < 3 && r.next() < 0.55;
  const slab = { ...plate([0.55, 0.12, 0.45], f), key: 1 };
  return {
    stones: [
      ...stones,
      ...(isCrowned
        ? crownOf(r, slab, high, stones)
        : strewn(r, 6, 0.3, 0.9, 1.4)),
    ],
    moss: 1,
    ivy: 0.6,
    pale: 0.04,
    dark,
    mound,
    front: { at: [0, 0, 4.3], turn: 0 },
  };
}

export function cairn(w: Weight, age: Age, r: Stream): Group {
  if (w === 4) return chambered(age, r);
  const kept = { moss: 1.35, ivy: 0.6, pale: 0.04 };
  if (w > 1) return { ...heaped(w === 3, age, r), ...kept };
  if (w === 0) {
    const count = age === 4 ? 2 : r.pick([3, 4]);
    const about = strewn(r, age > 2 ? 4 : 2, 0.13, 0.28, 0.5);
    return { stones: [...balanced(r, count, 0.24, []), ...about], ...kept };
  }
  const f = r.fork("foot");
  const foot = [0, 1, 2].map((i) => {
    const at = polar(i * 2.1 + f.range(-0.3, 0.3), 0.27);
    const s = boulder([0.35, 0.27, 0.31], f, { round: 0.35 });
    return sunk(anyway(s, f), at, 0.32);
  });
  const count = r.pick([2, 3, 4]) - (age > 2 ? 1 : 0);
  return {
    stones: [
      ...foot,
      ...balanced(r, count, 0.36, foot),
      ...strewn(r, 2 + age * 2, 0.19, 0.55, 0.95),
    ],
    ...kept,
  };
}
