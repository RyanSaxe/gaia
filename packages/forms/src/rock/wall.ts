// Dry-stone work: a heap that marks a corner, a stub, a length with its coping, a
// wall with a stile, a fold with a gateway.

import type { Age, Weight } from "../form.ts";
import {
  type Stream,
  TAU,
  type Vec3,
  clamp,
  fbm,
  lerp,
  smooth,
} from "@gaia/numbers";
import {
  type Mesh,
  type Spline,
  box,
  merged,
  placed,
  spline,
} from "../mesh.ts";
import {
  type Group,
  type Spot,
  anyway,
  lowestTop,
  sunk,
  tipped,
} from "./group.ts";
import { block, boulder, hump, pillar, plate } from "./shapes.ts";
import {
  type Stone,
  cut,
  laid,
  middleOf,
  moved,
  rested,
  tilted,
  turned,
} from "./stone.ts";

type Coping = "edge" | "flat" | "none";

interface Run {
  readonly line: readonly Vec3[];
  readonly high: number;
  readonly thick: number;
  /** About how long its stones are. */
  readonly stone: number;
  /** The share of its height left standing, by meters along it. */
  readonly left: (d: number, long: number) => number;
  readonly cope: Coping;
}

/** The top of a stone that nothing lies on. */
interface Top {
  readonly d: number;
  readonly y: number;
  readonly isRuined: boolean;
}

/** Where the coping begins, how long its stones are as a share of the wall's, and how far each stands from the last. */
const COPINGS = {
  flat: { from: 0, least: 0.9, most: 1.6, step: 1.02 },
  edge: { from: 0.08, least: 0.26, most: 0.46, step: 1 },
} as const;

/** One stretch of wall, laid in courses. Stones run through its whole thickness, larger at the foot, and break joint. */
class Laying {
  readonly stones: Stone[] = [];
  /** The shade between its stones. */
  readonly dark: Mesh[] = [];
  readonly #tops: Top[] = [];
  readonly #run: Run;
  readonly #along: Spline;
  readonly #r: Stream;

  constructor(run: Run, r: Stream) {
    this.#run = run;
    this.#along = spline(run.line);
    this.#r = r;
    this.#lay();
    if (run.cope !== "none") this.#cope(run.cope);
  }

  /** A place along the wall and the way it runs there. */
  #spot(d: number): { readonly at: Vec3; readonly turn: number } {
    const t = d / this.#along.length;
    const way = this.#along.way(t);
    return { at: this.#along.at(t), turn: Math.atan2(-way[2], way[0]) };
  }

  #lay(): void {
    const { high, stone } = this.#run;
    const courses = Math.max(2, Math.round(high / (stone * 0.52)));
    let y = -0.3;
    let under: readonly Spot[] = [];
    for (let c = 0; y < high; c++) {
      const f = this.#r.fork(`course ${c}`);
      const up = clamp(y / high);
      const usual = c === 0 ? 0.42 : (lerp(1.15, 0.8, up) * high) / courses;
      const h = usual * f.range(0.9, 1.12);
      under = this.#course(f, { y, h, up, under: c === 0 ? null : under });
      y += h;
    }
  }

  /** Lays one course and gives the stretches it covers. A stone lies only where the course below carries most of it. */
  #course(
    f: Stream,
    {
      y,
      h,
      up,
      under,
    }: {
      readonly y: number;
      readonly h: number;
      readonly up: number;
      /** Null for the first course, which the ground carries. */
      readonly under: readonly Spot[] | null;
    },
  ): readonly Spot[] {
    const { high, thick, stone, left } = this.#run;
    const long = this.#along.length;
    const here: Spot[] = [];
    const isCarried = ([a, b]: Spot): boolean =>
      under === null ||
      under.reduce(
        (sum, [p, q]) => sum + Math.max(0, Math.min(b, q) - Math.max(a, p)),
        0,
      ) >
        0.8 * (b - a);
    let d = -f.range(0, 0.6) * stone;
    let last = -1;
    while (d < long) {
      const l = stone * lerp(1.35, 0.8, up) * f.range(0.65, 1.5);
      const m = clamp(d + l / 2, 0.12, long - 0.05);
      d += l;
      const stand = high * left(m, long);
      const reach: Spot = [m - l * 0.5, m + l * 0.5];
      const isGone = under !== null && y + h * 0.6 > stand;
      if (isGone || !isCarried(reach)) {
        last = -1;
        continue;
      }
      here.push(reach);
      const { at, turn } = this.#spot(m);
      const t = thick * lerp(1.12, 0.78, up) * f.range(0.92, 1.1);
      const tall = h * f.range(0.94, 1.12);
      const size: Vec3 = [l * 0.53, tall * 0.54, t * 0.5];
      const s = tilted(
        block(size, f, { chips: 8, rough: 0.15 }),
        [0, 0, 1],
        f.range(-0.05, 0.05),
      );
      this.stones.push(
        moved(turned(s, turn + f.range(-0.07, 0.07)), [
          at[0],
          y + h / 2 + f.range(-0.012, 0.012),
          at[2],
        ]),
      );
      if (y > 0 && last > 0) this.#shade(last, m, [y, h, t]);
      last = m;
      if (y + h * 1.6 > stand) {
        this.#tops.push({ d: m, y: y + h, isRuined: stand < high * 0.93 });
      }
    }
    return here;
  }

  #shade(from: number, to: number, [y, h, t]: Vec3): void {
    const { at, turn } = this.#spot((from + to) / 2);
    const joint = box((to - from) * 0.8, h * 0.94, t * 0.6);
    this.dark.push(placed(joint, [at[0], y + h / 2, at[2]], turn));
  }

  /** The top of the wall at a place, or nothing where it has come down. */
  #topAt(d: number): number | undefined {
    const near = this.#tops.filter(
      (t) => Math.abs(t.d - d) < this.#run.stone * 0.8,
    );
    if (near.length === 0 || near.some((t) => t.isRuined)) return undefined;
    return Math.max(...near.map((t) => t.y));
  }

  /** Flat stones set on edge, leaning on each other like books on a shelf, or long slabs laid flat. */
  #cope(style: "edge" | "flat"): void {
    const { high, thick, stone } = this.#run;
    const { from, least, most, step } = COPINGS[style];
    const f = this.#r.fork("cope");
    const lean = f.range(0.1, 0.3) * f.pick([-1, 1]);
    const long = this.#along.length;
    /** One coping stone, how far it leans and how high over the wall its middle lies. */
    const slab = (l: number): readonly [Stone, by: number, up: number] => {
      const size: Vec3 = [
        l * 0.52,
        0.055 + 0.03 * high,
        thick * f.range(0.46, 0.54),
      ];
      const s = block(size, f, { chips: 4, rough: 0.06 });
      return [s, f.range(-0.03, 0.03), 0.045 + 0.02 * high];
    };
    const book = (
      l: number,
      k: number,
    ): readonly [Stone, by: number, up: number] => {
      const size: Vec3 = [l * 0.56, k, thick * f.range(0.42, 0.52)];
      const s = block(size, f, { chips: 4, rough: 0.12 });
      return [s, lean + f.range(-0.1, 0.1), k * 0.7];
    };
    for (let d = from; d < long - 0.05;) {
      const l = stone * f.range(least, most);
      const m = Math.min(long - 0.05, d + l / 2);
      d += l * step;
      const top = this.#topAt(m);
      if (top === undefined || f.next() < 0.04) continue;
      const { at, turn } = this.#spot(m);
      const k = stone * f.range(0.28, 0.4);
      const [s, by, up] = style === "flat" ? slab(l) : book(l, k);
      const facing = turned(
        tilted(s, [0, 0, 1], by),
        turn + f.range(-0.05, 0.05),
      );
      this.stones.push(moved(facing, [at[0], top + up, at[2]]));
    }
  }
}

/** How far a wall slumps with age, how deep the breach in it goes and how wide it is. */
const WEAR: Readonly<
  Record<Age, { readonly slump: number; readonly breach: number }>
> = {
  0: { slump: 0, breach: 0 },
  1: { slump: 0.04, breach: 0 },
  2: { slump: 0.16, breach: 0.16 },
  3: { slump: 0.45, breach: 0.24 },
  4: { slump: 0.72, breach: 0.34 },
};

interface Stretch {
  readonly high: number;
  readonly thick: number;
  readonly stone: number;
  readonly cope?: Coping;
  /** A share of its height, by how far along it is. */
  readonly shape?: (u: number) => number;
  /** Whether it runs down into the turf at its start and its end. */
  readonly open?: readonly [start: boolean, end: boolean];
}

/** A wall and all that belongs to it. */
class Works {
  readonly stones: Stone[] = [];
  readonly dark: Mesh[] = [];
  /** Which hand the whole is laid out to. */
  readonly flip: number;
  /** Where along it a breach has opened, 0 to 1. */
  readonly breach: number;
  readonly o: number;
  readonly turn: number;
  readonly #cope: Coping;
  readonly #age: Age;
  readonly #isLow: boolean;
  readonly #r: Stream;

  constructor(isLow: boolean, age: Age, r: Stream) {
    this.#age = age;
    this.#isLow = isLow;
    this.#r = r;
    this.o = r.range(0, 90);
    this.flip = r.pick([-1, 1]);
    this.turn = r.range(-0.3, 0.3);
    this.breach = r.range(0.25, 0.75);
    this.#cope = r
      .fork("cope style")
      .pick<Coping>(["edge", "flat", "none", "edge"]);
  }

  /** A point of the plan, turned as the whole is. */
  way(x: number, z: number): Vec3 {
    const c = Math.cos(this.turn);
    const n = Math.sin(this.turn);
    return [x * c + z * n, 0, -x * n + z * c];
  }

  spot(x: number, z: number): Spot {
    const [a, , b] = this.way(x, z);
    return [a, b];
  }

  /** Its top: whole when kept, slumping with age, and gone altogether where it was breached. */
  #left(d: number, long: number): number {
    const age = this.#age;
    const { slump, breach } = WEAR[age];
    const off = Math.abs(d / long - this.breach);
    const gap =
      age < 2 ? 0 : (0.4 + 0.6 * smooth(1, 4, age)) * smooth(breach, 0.02, off);
    const uneven = fbm(d * 0.7 + this.o, 3, 2);
    return clamp(1 - slump * 1.1 * uneven - gap * 0.85, 0.12, 1);
  }

  run(
    name: string,
    line: readonly Vec3[],
    {
      high,
      thick,
      stone,
      cope = this.#cope,
      shape = (): number => 1,
      open = [true, true],
    }: Stretch,
  ): void {
    /** Low walls run down into the turf at both ends. */
    const ends = (d: number, long: number): number => {
      const near = Math.min(open[0] ? d : 9, open[1] ? long - d : 9);
      return this.#isLow ? clamp(0.42 + (1.3 * near) / high) : 1;
    };
    const left = (d: number, long: number): number =>
      this.#left(d, long) * shape(d / long) * ends(d, long);
    const laying = new Laying(
      { line, high, thick, stone, left, cope: this.#age < 4 ? cope : "none" },
      this.#r.fork(name),
    );
    this.stones.push(...laying.stones);
    this.dark.push(...laying.dark);
  }

  /** Stones that have come down about a place. Some lie on others. */
  spill(count: number, big: number, about: Vec3, wide: number): void {
    for (let i = 0; i < count; i++) {
      const f = this.#r.fork(`spill ${i}`);
      const a = f.range(0, TAU);
      const d = wide * Math.sqrt(f.next());
      const size: Vec3 = [
        big * f.range(0.6, 1.2),
        big * f.range(0.35, 0.6),
        big * f.range(0.5, 0.85),
      ];
      const s = tipped(anyway(block(size, f, { chips: 6 }), f), f, 0.05, 0.5);
      const x = about[0] + Math.sin(a) * d;
      const z = about[2] + Math.cos(a) * d;
      const near = this.stones.filter((other) => {
        const m = middleOf(other);
        return Math.hypot(m[0] - x, m[2] - z) < big * 3 && m[1] < 0.5;
      });
      const isOn = near.length > 0 && f.next() < 0.5;
      this.stones.push(
        isOn
          ? rested(moved(s, [x, 0, z]), near, -0.05, 0.03)
          : sunk(s, [x, z], 0.22),
      );
    }
  }
}

/** All that is left of a wall somebody laid here: two courses, a few stones long, going down into the turf. */
function remnant(works: Works, age: Age, r: Stream): void {
  const { flip } = works;
  const f = r.fork("rest");
  const long = f.range(0.5, 0.66);
  works.run(
    "rest",
    [
      works.way(-long, 0.04 * flip),
      works.way(0, -0.03 * flip),
      works.way(long, 0.05 * flip),
    ],
    {
      high: 0.34,
      thick: 0.3,
      stone: 0.3,
      shape: (u) => (u < f.range(0.3, 0.5) && age > 0 ? 0.5 : 1),
      cope: "none",
    },
  );
  works.spill(age, 0.12, works.way(f.range(-0.3, 0.5), 0.34), 0.24);
  // It ran out against a field stone, which is why this much of it still stands.
  const end = works.spot(-long - 0.12, 0.05 * flip);
  const field = anyway(hump([0.36, 0.34, 0.3], f), f);
  works.stones.push(sunk(field, end, 0.34));
}

function stub(works: Works, age: Age, r: Stream): void {
  const b = r.fork("bow").range(-0.25, 0.25);
  works.run(
    "stub",
    [works.way(-0.95, b), works.way(0, -b * 0.6), works.way(0.95, b)],
    { high: r.fork("high").range(0.55, 0.78), thick: 0.4, stone: 0.34 },
  );
  const about = works.way(lerp(-0.8, 0.8, works.breach), 0.38);
  works.spill(2 * age, 0.16, about, 0.4);
}

/** The height a wall keeps as it steps down. */
function steppedAt(u: number): number {
  if (u < 0.36) return 1;
  return u < 0.68 ? 0.74 : 0.48;
}

const SPILLS: Readonly<
  Record<Age, readonly [w2: number, w3: number, w4: number]>
> = {
  0: [0, 0, 0],
  1: [2, 2, 3],
  2: [5, 6, 7],
  3: [8, 12, 13],
  4: [12, 18, 20],
};

/** The same patience, spent four ways: a bow round a corner of a field, a run that steps down, one end built into a boulder, a gap stopped with a hurdle stone. */
function stretch(works: Works, age: Age, r: Stream): void {
  const { flip } = works;
  const way = works.way.bind(works);
  const f = r.fork("plan");
  const plan = f.pick(["bow", "stepped", "boulder", "gap"] as const);
  const high = f.range(0.75, 0.98);
  const long = f.range(1.35, 1.75);
  const stone = 0.34;
  if (plan === "bow") {
    const line = [-1, -0.5, 0, 0.5, 1].map((u) =>
      way(
        Math.sin(u * 1.15) * long * 0.95,
        flip * (0.62 - Math.cos(u * 1.15) * 1.05),
      ),
    );
    works.run("length", line, { high, thick: 0.48, stone });
  } else if (plan === "stepped") {
    works.run(
      "length",
      [way(-long, 0.12 * flip), way(0, -0.1 * flip), way(long, 0.08 * flip)],
      { high: high * 1.08, thick: 0.5, stone: 0.35, shape: steppedAt },
    );
  } else if (plan === "boulder") {
    works.run(
      "length",
      [way(-long * 0.55, 0), way(0.3, -0.12 * flip), way(long, 0.1 * flip)],
      { high: high * 0.9, thick: 0.48, stone },
    );
    const s = boulder([0.68, 0.82, 0.6], f, {
      great: 5,
      round: 0.14,
      chips: 6,
    });
    works.stones.push(sunk(anyway(s, f), works.spot(-long * 0.72, 0), 0.32));
  } else {
    works.run(
      "length",
      [way(-long, 0.06 * flip), way(-long * 0.6, 0), way(-0.32, 0)],
      { high, thick: 0.5, stone, open: [true, false] },
    );
    works.run(
      "rest",
      [way(0.42, 0), way(long * 0.7, 0), way(long, 0.1 * flip)],
      {
        high: high * f.range(0.75, 1),
        thick: 0.5,
        stone,
        open: [false, true],
      },
    );
    const hurdle = tilted(
      plate([0.34, 0.08, 0.36], f, { sides: 6 }),
      [1, 0, 0],
      Math.PI / 2 - 0.05 - 0.09 * age,
    );
    const at = works.spot(0.05, 0);
    works.stones.push(sunk(turned(hurdle, works.turn), at, 0.2));
  }
  const about = way(lerp(-1.2, 1.2, works.breach), 0.45);
  works.spill(SPILLS[age][0], 0.2, about, 0.6);
}

/** A corner in an old wall, with a stile: long stones left sticking out as steps. */
function corner(works: Works, age: Age, r: Stream): void {
  const { flip, turn } = works;
  const way = works.way.bind(works);
  works.run(
    "long",
    [
      way(-2.4, 0.9 * flip),
      way(-1, 0.72 * flip),
      way(0.3, 0.8 * flip),
      way(1.5, 0.95 * flip),
    ],
    { high: 1.25, thick: 0.6, stone: 0.5 },
  );
  works.run(
    "short",
    [way(1.55, 0.95 * flip), way(1.72, -0.2 * flip), way(1.6, -1.6 * flip)],
    { high: 1.15, thick: 0.58, stone: 0.48 },
  );
  const f = r.fork("stile");
  const steps = age < 4 ? 4 : 0;
  for (let i = 0; i < steps; i++) {
    const [x, z] = works.spot(-1.5 + i * 0.36, 0.76 * flip);
    const s = block([0.17, 0.075, 0.62], f, { chips: 3 });
    works.stones.push(
      moved(turned(s, turn + f.range(-0.05, 0.05)), [x, 0.2 + i * 0.27, z]),
    );
  }
  const post = pillar([0.27, 0.9, 0.25], r.fork("post"), { taper: 0.06 });
  works.stones.push(sunk(post, works.spot(1.62, -1.95 * flip), 0.16));
  const about = way(lerp(-2, 1.2, works.breach), 0.3 * flip);
  works.spill(SPILLS[age][1], 0.24, about, 0.95);
}

/** A fold: a ring of wall with one gateway between two tall stones. */
function fold(works: Works, age: Age, r: Stream): void {
  const wide = 3.45;
  const gate = 0.34;
  const ring = Array.from({ length: 13 }, (_, i): Vec3 => {
    const a = lerp(gate, TAU - gate, i / 12);
    const uneven = fbm(Math.sin(a) + works.o, Math.cos(a), 2) - 0.5;
    const k = wide * (1 + 0.09 * uneven * 2);
    return [Math.sin(a) * k, 0, Math.cos(a) * k * 0.94];
  });
  works.run("ring", ring, { high: 1.22, thick: 0.62, stone: 0.62 });
  const posts = [-1, 1].map((k) => {
    const f = r.fork(`post ${k}`);
    const a = k * (gate - 0.05);
    const s = pillar([0.32, f.range(0.95, 1.12), 0.28], f, { taper: 0.06 });
    const lean = age > 2 ? f.range(0.05, 0.05 * age) : f.range(-0.03, 0.03);
    return sunk(
      tilted(s, [1, 0, k], lean),
      [Math.sin(a) * wide, Math.cos(a) * wide * 0.95],
      0.16,
    );
  });
  const hasLintel = r.next() < 0.6;
  const f = r.fork("lintel");
  const beam = block([1.55, 0.17, 0.3], f, { chips: 8 });
  if (hasLintel && age <= 2) {
    const top = lowestTop(posts) - 0.1;
    const over = moved(beam, [0, 0, wide * 0.95 * Math.cos(gate - 0.05)]);
    works.stones.push(
      ...posts.map((s) => cut(s, { n: [0, 1, 0], d: top })),
      laid(over, [0, 1, 0], top),
    );
  } else {
    const fallen = tilted(turned(beam, 0.6), [0, 0, 1], 0.12);
    works.stones.push(
      ...posts,
      ...(hasLintel ? [sunk(fallen, [0.5, wide + 0.35], 0.2)] : []),
    );
  }
  const about = ring[Math.round(works.breach * 12)] as Vec3;
  works.spill(SPILLS[age][2], 0.26, about, 1);
  const inner = boulder([0.55, 0.4, 0.45], r.fork("inner"));
  const at: Spot = [r.range(-1.2, 1.2), r.range(-1.4, 0.4)];
  works.stones.push(sunk(inner, at, 0.4));
}

const LAYOUTS = { 0: remnant, 1: stub, 2: stretch, 3: corner, 4: fold };

export function wall(w: Weight, age: Age, r: Stream): Group {
  const works = new Works(w < 3, age, r);
  LAYOUTS[w](works, age, r);
  const { stones, dark } = works;
  return {
    stones,
    ...(dark.length > 0 ? { core: merged(dark) } : {}),
    moss: 1.25,
    ivy: 0.85,
    ...(w === 4 ? { front: { at: [0, 0, 3.9], turn: 0 } } : {}),
  };
}
