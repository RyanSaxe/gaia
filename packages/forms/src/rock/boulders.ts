// Field and river boulders: one doorstep stone, a stone with its young, a family,
// a great split boulder, a tor.

import type { Age, Weight } from "../form.ts";
import { type Stream, TAU, type Vec3, scale, unit } from "@gaia/numbers";
import { frosted } from "./frost.ts";
import {
  type Group,
  type Spot,
  anyway,
  crumbs,
  leaned,
  levelAxis,
  polar,
  sunk,
} from "./group.ts";
import { type Rough, boulder, hump, plate, sized } from "./shapes.ts";
import {
  type Stone,
  cut,
  highest,
  middleOf,
  moved,
  reachOf,
  split,
  tilted,
  turned,
} from "./stone.ts";

/** Stones, and the clefts between them. */
interface Heap {
  readonly stones: readonly Stone[];
  readonly clefts: readonly Vec3[];
}

/** A boulder of about this size, turned any way. */
function set(
  r: Stream,
  name: string,
  [w, h, d]: Vec3,
  at: Spot,
  share: number,
  rough: Rough = {},
): Stone {
  const f = r.fork(name);
  return sunk(anyway(boulder(sized(f, w, h, d), f, rough), f), at, share);
}

/** The middle a group is laid out round: which way it looks, and draws of its own for each name. */
class Middle {
  constructor(
    readonly r: Stream,
    readonly turn: number,
    /** How far a named draw may stray. */
    readonly stray: number,
  ) {}

  at(a: number, d: number): Spot {
    return polar(this.turn + a, d);
  }

  any(name: string, stray = this.stray): number {
    return this.r.fork(name).range(-stray, stray);
  }
}

/** Small stones that trail off to one side of a great one, smaller and deeper the farther they lie. */
const trailing = (
  r: Stream,
  turn: number,
  count: number,
  from: number,
  k: number,
): Stone[] =>
  Array.from({ length: count }, (_, i) => {
    const f = r.fork(`trail ${i}`);
    const t = (i + f.next()) / count;
    const big = k * (1 - 0.55 * t) * f.range(0.7, 1.1);
    const size: Vec3 = [big, big * f.range(0.5, 0.7), big * f.range(0.7, 0.95)];
    const s = anyway(hump(size, f), f);
    const a = turn + f.range(-0.75, 0.75);
    return sunk(s, polar(a, from * (1 + 0.55 * t)), 0.4);
  });

/** A great stone and its nearest, at scale `k`. */
class Chief {
  readonly #middle: Middle;
  readonly #k: number;
  /** Draws for the shape of the whole. */
  readonly #f: Stream;

  constructor(middle: Middle, k: number, f: Stream) {
    this.#middle = middle;
    this.#k = k;
    this.#f = f;
  }

  put(
    name: string,
    [w, h, d]: Vec3,
    turn: number,
    at: Spot,
    share = 0.36,
  ): Stone {
    const k = this.#k;
    const g = this.#middle.r.fork(name);
    const about = (l: number): number => l * k * g.range(0.88, 1.12);
    const size: Vec3 = [about(w), about(h), about(d)];
    return sunk(turned(hump(size, g), turn), at, share);
  }

  back(): Heap {
    const { turn } = this.#middle;
    const one = this.put("one", [1.5, 0.82, 0.95], turn, [0, 0]);
    const at = this.#middle.at(this.#f.pick([0.5, 2.6]), 1.25 * this.#k);
    const beside = turn + this.#middle.any("t2", 1);
    return {
      stones: [one, this.put("two", [0.7, 0.52, 0.55], beside, at)],
      clefts: [],
    };
  }

  split(): Heap {
    const middle = this.#middle;
    const { turn } = middle;
    const k = this.#k;
    const f = this.#f;
    const whole = this.put("one", [1.35, 0.95, 1], turn, [0, 0]);
    const n = unit([
      Math.cos(turn) + middle.any("a"),
      middle.any("b", 0.15),
      -Math.sin(turn) + middle.any("c"),
    ]);
    const m = middleOf(whole);
    const x = f.range(-0.3, 0.3) * k;
    const gap = f.range(0.07, 0.13) * k + 0.03;
    const [stay, go] = split(
      whole,
      [m[0] + n[0] * x, m[1], m[2] + n[2] * x],
      n,
      gap,
    );
    const half = moved(go, [n[0] * gap, -0.06 * k, n[2] * gap]);
    const at = middle.at(middle.any("p"), 1.2 * k);
    return {
      stones: [
        stay,
        leaned(half, n, f.range(0.05, 0.16), [m[0], 0, m[2]]),
        this.put("two", [0.55, 0.42, 0.45], turn + 1, at),
      ],
      clefts: [[m[0] + n[0] * x, 0.5 * k, m[2] + n[2] * x]],
    };
  }

  lean(): Heap {
    const middle = this.#middle;
    const { turn } = middle;
    const k = this.#k;
    const way: Vec3 = [Math.sin(turn), 0, Math.cos(turn)];
    const behind = middle.at(Math.PI, 0.45 * k);
    const back = this.put("one", [1, 0.95, 0.85], turn, behind);
    const slab = plate([1.15 * k, 0.3 * k, 0.85 * k], middle.r.fork("slab"), {
      sides: 6,
      chips: 7,
      wear: 0.03 * k,
    });
    const leaning = tilted(
      turned(slab, turn),
      [-way[2], 0, way[0]],
      -this.#f.range(0.8, 1.1),
    );
    return {
      stones: [back, sunk(leaning, middle.at(0, 0.6 * k), 0.34)],
      clefts: [[way[0] * 0.15 * k, 0.55 * k, way[2] * 0.15 * k]],
    };
  }

  shelf(): Heap {
    const middle = this.#middle;
    const { turn } = middle;
    const k = this.#k;
    const g = middle.r.fork("shelf");
    const behind = middle.at(Math.PI, 0.4 * k);
    const wall = this.put("one", [1.35, 1, 0.7], turn, behind);
    const slab = plate([1.25 * k, 0.4 * k, 0.75 * k], g, {
      sides: 7,
      chips: 6,
      wear: 0.035 * k,
    });
    const lying = turned(slab, turn + g.range(-0.25, 0.25));
    const at = middle.at(middle.any("s"), 0.55 * k);
    return {
      stones: [wall, sunk(lying, at, 0.36)],
      clefts: [[0, 0.42 * k, 0]],
    };
  }

  family(): Heap {
    const middle = this.#middle;
    const { turn } = middle;
    const k = this.#k;
    const two = middle.at(2.2 + middle.any("two"), 0.75 * k);
    const three = middle.at(4 + middle.any("three"), 0.95 * k);
    return {
      stones: [
        this.put("one", [1, 0.85, 0.85], turn, middle.at(0, 0.35 * k)),
        this.put("two", [0.75, 0.6, 0.62], turn + 1, two),
        this.put("three", [0.55, 0.4, 0.5], turn + 2, three),
      ],
      clefts: [],
    };
  }
}

/** One stone or a few that belong together, as big as they matter. */
function gathering(middle: Middle, w: 0 | 1 | 2 | 3, age: Age): Heap {
  const { r, turn } = middle;
  const k = ([0.36, 0.62, 1, 1.5] as const)[w];
  const f = r.fork("chief shape");
  const chief = new Chief(middle, k, f);
  const { stones, clefts } =
    chief[
      r
        .fork("chief")
        .pick(
          w === 0
            ? (["family", "back", "lean", "family"] as const)
            : (["back", "split", "lean", "shelf", "family", "back"] as const),
        )
    ]();
  // A great stone has kin about it, and with importance the company grows.
  const kin: Stone[] = [];
  if (w > 1) {
    const at = middle.at(2.5 + middle.any("kin"), (w > 2 ? 1.55 : 1.4) * k);
    kin.push(chief.put("kin", [0.72, 0.5, 0.58], turn + 2, at, 0.4));
  }
  if (w > 2) {
    const at = middle.at(4.3 + middle.any("kin 2"), 1.5 * k);
    kin.push(chief.put("kin 2", [0.6, 0.55, 0.5], turn + 4, at, 0.4));
  }
  const small = trailing(
    r,
    turn + f.range(0.6, 5.6),
    2 + w + (age > 1 ? 1 : 0),
    1.35 * k,
    (w === 0 ? 0.38 : 0.3) * k,
  );
  return { stones: [...stones, ...kin, ...small], clefts };
}

/** Parts a tor along one of its joints. */
function jointed(
  s: Stone,
  k: number,
  gap: number,
  f: Stream,
  turn: number,
): readonly [Stone, Stone] {
  const g = f.fork(`joint ${k}`);
  const a = turn + (k === 1 ? 1.4 : 0) + g.range(-0.35, 0.35);
  const m = middleOf(s);
  const at: Vec3 = [
    m[0] + g.pick([-1, 1]) * g.range(0.35, 0.8),
    m[1],
    m[2] + g.pick([-1, 1]) * g.range(0.2, 0.6),
  ];
  return split(s, at, [Math.sin(a), g.range(-0.12, 0.12), Math.cos(a)], gap);
}

/** A capstone that has slid keeps to what carries it, and tilts about the height where it lies. */
function slid(
  cap: Stone,
  g: Stream,
  age: Age,
  lie: number,
  under: readonly Stone[],
): Stone {
  const m = middleOf(cap);
  const away = polar(g.range(0, TAU), g.range(0.05, 0.22) + 0.06 * age);
  const off = moved(cap, [away[0] - m[0], -0.03, away[1] - m[2]]);
  const askew = turned(off, g.range(-0.1, 0.1) * (1 + age * 0.4));
  const lying = tilted(askew, levelAxis(g), 0.012 * age, [0, lie, 0]);
  const rims = Array.from({ length: 8 }, (_, j) => {
    const n: Vec3 = [Math.sin(j * 0.785), 0, Math.cos(j * 0.785)];
    const carried = Math.max(...under.map((s) => reachOf(s, n)));
    return { n, d: carried - 0.18 * lie };
  });
  return cut(moved(lying, [m[0], 0, m[2]]), ...rims);
}

/**
 * A tor: one hill of stone that has opened along its joints, so great blocks
 * stand shoulder to shoulder with dark clefts between them and a capstone or two
 * still lying where it always lay.
 */
function tor(middle: Middle, age: Age): Heap {
  const { r, turn } = middle;
  const f = r.fork("tor");
  const about = (l: number): number => l * f.range(0.9, 1.1);
  const size: Vec3 = [about(2.7), about(2.35), about(2.05)];
  const mass = boulder(size, f, { great: 4, round: 0.4, chips: 8 });
  const whole = sunk(turned(mass, turn), [0, 0], 0.24);
  const hill = cut(whole, {
    n: [f.range(-0.3, 0.3), 1, f.range(-0.3, 0.3)],
    d: highest(whole) * f.range(0.78, 0.9),
  });
  const wide = 0.05 + 0.05 * age;
  const lie = f.range(0.52, 0.7) * highest(hill);
  const bed: Vec3 = [f.range(-0.3, 0.3), 1, f.range(-0.3, 0.3)];
  const [low, cap] = split(hill, [0, lie, 0], bed, 0.01);
  const [left, right] = jointed(low, 0, wide, f, turn);
  const feet =
    f.next() < 0.6
      ? [...jointed(left, 1, wide * 0.8, f, turn), right]
      : [left, right];
  const parted = (): readonly Stone[] => {
    const g = f.fork("cap joint");
    const way: Vec3 = [
      Math.sin(g.range(0, TAU)),
      0.1,
      Math.cos(g.range(0, TAU)),
    ];
    return split(cap, middleOf(cap), way, wide * 1.4);
  };
  const caps = age >= 4 ? [cap] : parted();
  const beside = (
    name: string,
    extents: Vec3,
    [a, stray]: readonly [a: number, stray: string],
    d: number,
    rough?: Rough,
  ): Stone =>
    set(r, name, extents, middle.at(a + middle.any(stray), d), 0.42, rough);
  return {
    stones: [
      ...feet,
      ...caps.map((s, i) => slid(s, f.fork(`cap ${i}`), age, lie, feet)),
      set(
        r,
        "shoulder",
        [1.5, 1.35, 1.25],
        middle.at(middle.any("s"), 2.3),
        0.4,
      ),
      beside("flank", [1.15, 0.85, 1], [2.4, "f"], 2.5),
      beside("toe", [0.95, 0.6, 0.8], [4.2, "t"], 2.7),
      ...[0, 1, 2].map((i) =>
        beside(`side ${i}`, [0.85, 0.8, 0.7], [i * 2.1, `side ${i}`], 3.1),
      ),
      ...crumbs(r, 6, 3.3, 4, 0.36),
    ],
    clefts: [],
  };
}

/** Breaks the first stone of a heap where frost has had it for long. */
function weathered(
  { stones, clefts }: Heap,
  r: Stream,
  age: Age,
): { readonly heap: Heap; readonly opened: readonly Vec3[] } {
  const [first, ...others] = stones as readonly [Stone, ...Stone[]];
  const broken = frosted(first, r.fork("frost"), age);
  return {
    heap: { stones: [...broken.stones, ...others], clefts },
    opened: broken.clefts,
  };
}

export function boulders(w: Weight, age: Age, r: Stream): Group {
  const middle = new Middle(r, r.range(0, TAU), 0.35);
  if (w === 4) return { ...tor(middle, age), ivy: 0.4 };
  const whole = gathering(middle, w, age);
  if (age < 3) return { ...whole, ivy: 0.4 };
  const { heap, opened } = weathered(whole, r, age);
  return {
    stones: heap.stones,
    clefts: [...opened, ...heap.clefts],
    ivy: 0.4,
  };
}

/** Rounded as water and moss leave a stone. */
const SOFT: Rough = { great: 1, round: 0.7 };

/** A ring of stones, each its size and how far out it lies. The next is always `step` farther round. */
interface Ring {
  readonly from: number;
  readonly step: number;
  readonly stray: number;
  readonly stones: readonly (readonly [size: Vec3, far: number])[];
}

const THREE: Ring = {
  from: 0,
  step: 2.2,
  stray: 0.4,
  stones: [
    [[0.62, 0.5, 0.52], 0.25],
    [[0.45, 0.32, 0.4], 0.55],
    [[0.32, 0.26, 0.3], 0.68],
  ],
};
const SIX: Ring = {
  from: 0,
  step: 2.4,
  stray: 0.4,
  stones: [
    [[0.95, 0.8, 0.8], 0.3],
    [[0.72, 0.55, 0.6], 0.85],
    [[0.6, 0.36, 0.55], 1],
    [[0.5, 0.4, 0.42], 1.05],
    [[0.4, 0.26, 0.36], 1.3],
    [[0.34, 0.24, 0.3], 1.35],
  ],
};
const ROUND_THE_GREAT: Ring = {
  from: 0.5,
  step: 1.05,
  stray: 0.25,
  stones: [
    [[0.8, 0.55, 0.65], 1.7],
    [[0.7, 0.42, 0.6], 1.9],
    [[0.55, 0.4, 0.45], 1.85],
    [[0.5, 0.3, 0.42], 2.05],
    [[0.4, 0.28, 0.36], 2.2],
    [[0.45, 0.4, 0.4], 2],
  ],
};

const ringOf = (
  middle: Middle,
  { from, step, stray, stones }: Ring,
  k: number,
): Stone[] =>
  stones.map(([size, far], i) => {
    const name = `${i}`;
    const at = middle.at(i * step + from + middle.any(name, stray), far * k);
    return set(middle.r, name, scale(size, k), at, 0.42, SOFT);
  });

/** One great back of stone with a cleft through it, and a second that leans against its flank, among smaller ones. */
function greatBacks(middle: Middle, k: number, age: Age): Heap {
  const { r, turn } = middle;
  const tall: Rough = { great: 5, round: 0.45, chips: 18 };
  const f = r.fork("great");
  const size: Vec3 = [1.75 * k, 1.75 * k, 1.35 * k];
  const back = set(r, "back", size, middle.at(0, 0.25 * k), 0.4, tall);
  const { stones, clefts } =
    age > 2 ? frosted(back, f, age) : { stones: [back], clefts: [] };
  const flank = boulder(sized(f, 0.5 * k, 1.5 * k, 1.05 * k), f, tall);
  const leaning = tilted(
    turned(flank, turn + Math.PI / 2),
    [Math.cos(turn + 2), 0, -Math.sin(turn + 2)],
    -f.range(0.35, 0.6),
  );
  return {
    stones: [
      ...stones,
      sunk(leaning, middle.at(2, 1.55 * k), 0.3),
      ...ringOf(middle, ROUND_THE_GREAT, k),
    ],
    clefts,
  };
}

function mossyHeap(middle: Middle, w: Weight, age: Age): Heap {
  const { r } = middle;
  if (w === 0) {
    const one = set(r, "one", [0.5, 0.34, 0.42], [0, 0], 0.4, SOFT);
    return { stones: [one], clefts: [] };
  }
  if (w > 2) return greatBacks(middle, w === 3 ? 1 : 1.5, age);
  const whole = {
    stones: ringOf(middle, w === 1 ? THREE : SIX, 1),
    clefts: [],
  };
  if (age < 3) return whole;
  const { heap, opened } = weathered(whole, r, age);
  return { stones: heap.stones, clefts: opened };
}

/** Stones of a damp wood, low and round, that moss has made into pillows. The great ones lean together over a dark hollow. */
export function mossy(w: Weight, age: Age, r: Stream): Group {
  const middle = new Middle(r, r.range(0, TAU), 0.4);
  return { ...mossyHeap(middle, w, age), moss: 1.8, ferns: 3 };
}
