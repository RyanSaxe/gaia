// Low stones a stride apart, worn flat by feet and round by water. They never
// stand up: what makes them a place is the way they lead.

import type { Age, Weight } from "../form.ts";
import { type Stream, TAU } from "@gaia/numbers";
import {
  type Group,
  type Spot,
  anyway,
  crumbs,
  levelAxis,
  polar,
  sunk,
  tipped,
} from "./group.ts";
import { boulder, pillar, plate } from "./shapes.ts";
import { type Stone, highest, moved, tilted } from "./stone.ts";

/** One worn stone with its top `up` meters above the turf, thick enough to go down into it. */
function flat(
  r: Stream,
  wide: number,
  [x, z]: Spot,
  up: number,
  tip: number,
): Stone {
  const s = plate(
    [
      wide * r.range(0.9, 1.25),
      Math.max(0.1, up) * 0.5 + 0.09,
      wide * r.range(0.72, 0.98),
    ],
    r,
    { sides: r.pick([6, 7, 8]), chips: 2, round: 0.5 },
  );
  const lying = tipped(anyway(s, r), r, 0, tip);
  return moved(lying, [x, up - highest(lying), z]);
}

/** A way that starts at a place and bends as it goes. */
interface Leading {
  readonly from: Spot;
  readonly heading: number;
  readonly count: number;
  readonly wide: number;
  readonly bend: number;
}

/** Where a way ends, and how it is headed there. */
interface End {
  readonly at: Spot;
  readonly heading: number;
}

/** How likely frost has taken a stone, by age. */
const LOST: Readonly<Record<Age, number>> = {
  0: 0,
  1: 0,
  2: 0.06,
  3: 0.16,
  4: 0.28,
};
const HEIGHT: Readonly<Record<Weight, number>> = {
  0: 0.6,
  1: 0.85,
  2: 1,
  3: 1.1,
  4: 1.2,
};

/** Lays stones and keeps what they have in common. */
class Layer {
  readonly stones: Stone[] = [];
  /** Meters each stone of a way lies higher than the last. */
  rise: number;
  readonly tip: number;
  readonly #w: Weight;
  readonly #age: Age;
  readonly #r: Stream;

  constructor(w: Weight, age: Age, r: Stream) {
    this.#w = w;
    this.#age = age;
    this.#r = r;
    this.rise = r.pick([0, 0.03, 0.05, 0.07]);
    this.tip = 0.02 + 0.045 * age;
  }

  up(f: Stream, i = 0): number {
    return (
      (f.range(0.1, 0.17) + this.rise * i) *
      (1 - 0.1 * this.#age) *
      HEIGHT[this.#w]
    );
  }

  isLost(f: Stream, share = 1): boolean {
    return f.next() <= LOST[this.#age] * share;
  }

  /** Stones along a bending way, each a short stride from the last and, on some ways, a little higher. Frost has tipped some and the turf has closed over others. */
  lead(name: string, { from, heading, count, wide, bend }: Leading): End {
    const g = this.#r.fork(name);
    let [x, z] = from;
    let a = heading;
    for (let i = 0; i < count; i++) {
      const f = g.fork(`${i}`);
      const k = wide * f.range(0.85, 1.18);
      if (i === 0 || !this.isLost(f)) {
        const at: Spot = [x + f.range(-0.05, 0.05), z + f.range(-0.05, 0.05)];
        this.stones.push(flat(f, k, at, this.up(f, i), this.tip));
      }
      if (f.next() < 0.45) {
        const s = f.pick([-1, 1]);
        const at: Spot = [
          x + s * Math.cos(a) * k * 1.35,
          z - s * Math.sin(a) * k * 1.35,
        ];
        const by = f.fork("by");
        const up = this.up(f) * 0.7;
        this.stones.push(flat(by, k * 0.4, at, up, this.tip * 1.5));
      }
      a += bend * f.range(0.7, 1.3);
      const stride = wide * 1.95;
      x += Math.sin(a) * stride;
      z += Math.cos(a) * stride;
    }
    return { at: [x, z], heading: a };
  }

  /** A rock that lies beside a way. */
  rest(name: string, size: number, high: number, at: Spot): void {
    const f = this.#r.fork(name);
    const s = boulder([size, high, size * 0.8], f, { round: 0.2, great: 4 });
    this.stones.push(sunk(anyway(s, f), at, 0.36));
  }
}

/** What a way leads to, and what lies about its end. */
interface Goal {
  readonly layer: Layer;
  readonly isBig: boolean;
  readonly age: Age;
  /** Draws for what stands at the end. */
  readonly f: Stream;
  readonly wide: number;
  /** A place beside the end, `d` meters to the side and `on` meters farther. */
  readonly by: (d: number, on: number) => Spot;
}

/** Up to a broad stone one can stand on. */
function stair({ layer, isBig, f, wide, by }: Goal): void {
  const k = isBig ? 1.4 : 1;
  const top = by(0, wide * 0.7);
  const up = layer.up(f, (isBig ? 5 : 4) + 0.2);
  layer.stones.push(flat(f, wide * 1.7, top, up, layer.tip * 0.5));
  layer.rest("beside", 0.62 * k, 0.5 * k, by(wide * 1.9, 0.1));
  layer.rest("under", 0.4 * k, 0.3 * k, by(-wide * 1.7, -wide));
}

/** Past an old way mark. */
function mark({ layer, isBig, age, f, wide, by }: Goal): void {
  const post = pillar([0.27, isBig ? 0.95 : 0.68, 0.18], f, { chips: 6 });
  const lean = 0.04 + 0.07 * age;
  const s = sunk(tilted(anyway(post, f), levelAxis(f), lean), [0, 0], 0.16);
  const [x, z] = by(wide * 1.6, 0);
  layer.stones.push(moved(s, [x, 0, z]));
  layer.rest("foot", 0.34, 0.24, by(wide * 2.1, 0.35));
}

/** Between two rocks that have always been there. */
function between({ layer, isBig, f, wide, by }: Goal): void {
  const k = isBig ? 1.35 : 1;
  for (const hand of [-1, 1]) {
    const size = f.range(0.55, 0.8) * k;
    const high = f.range(0.5, 0.8) * k;
    const at = by(hand * wide * 2.1, -wide * f.range(0.2, 1.2));
    layer.rest(`by ${hand}`, size, high, at);
  }
}

const GOALS = { stair, mark, between };

/** A way that leads to something. */
function leadTo(
  layer: Layer,
  isBig: boolean,
  age: Age,
  r: Stream,
  { turn, bend }: { readonly turn: number; readonly bend: number },
): void {
  const plan = r
    .fork("plan")
    .pick(["stair", "mark", "between", "stair"] as const);
  const wide = isBig ? 0.56 : 0.44;
  const f = r.fork("end");
  if (plan === "stair") layer.rise = isBig ? 0.17 : 0.14;
  else layer.rise = r.pick([0, 0.03, 0.05]);
  const { at, heading } = layer.lead("way", {
    from: polar(turn + Math.PI, isBig ? 2.1 : 1.2),
    heading: turn - bend * 1.6,
    count: isBig ? 5 : 4,
    wide,
    bend: bend * 0.85,
  });
  const side = f.pick([-1, 1]);
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const by = (d: number, on: number): Spot => [
    at[0] + sin * on + side * cos * d,
    at[1] + cos * on - side * sin * d,
  ];
  GOALS[plan]({ layer, isBig, age, f, wide, by });
  if (isBig && r.next() < 0.5) {
    layer.lead("side", {
      from: polar(turn + 1.4, 1.1),
      heading: turn + 1.5,
      count: 2,
      wide: 0.46,
      bend: -bend,
    });
  }
}

/** Where ways meet, a floor of great worn stones about one low table. */
function meeting(
  layer: Layer,
  age: Age,
  r: Stream,
  { turn, bend }: { readonly turn: number; readonly bend: number },
): void {
  const { stones, tip } = layer;
  stones.push(
    flat(r.fork("table"), 1.25, [0, 0], 0.55 - 0.04 * age, tip * 0.4),
  );
  for (let i = 0; i < 9; i++) {
    const g = r.fork(`floor ${i}`);
    const a = turn + ((i + g.range(-0.2, 0.2)) / 9) * TAU;
    if (layer.isLost(g, 0.7)) continue;
    const wide = g.range(0.5, 0.66);
    const at = polar(a, g.range(1.8, 1.98));
    stones.push(flat(g, wide, at, layer.up(g, 1), tip));
  }
  for (let i = 0; i < 3; i++) {
    const a = turn + i * 2.1 + r.fork(`turn ${i}`).range(-0.3, 0.3);
    const from = polar(a, 2.75);
    layer.lead(`way ${i}`, { from, heading: a, count: 2, wide: 0.52, bend });
  }
  for (const k of [-1, 1]) {
    const g = r.fork(`post ${k}`);
    const [x, z] = polar(turn + k * 0.24, 3.1);
    const post = pillar([0.3, g.range(0.75, 1), 0.22], g, { chips: 6 });
    const lean = 0.03 + 0.06 * age;
    const s = sunk(tilted(post, levelAxis(g), lean), [0, 0], 0.16);
    stones.push(moved(s, [x, 0, z]));
  }
  layer.rest("seat", 0.8, 0.55, polar(turn + 1, 3.05));
  layer.rest("other", 0.6, 0.42, polar(turn + 3.2, 3.2));
  layer.rest("small", 0.4, 0.3, polar(turn + 1.35, 3.8));
}

export function steps(w: Weight, age: Age, r: Stream): Group {
  const layer = new Layer(w, age, r);
  const turn = r.range(0, TAU);
  const bend = r.pick([-1, 1]) * r.range(0.18, 0.45);
  const way = { turn, bend };
  if (w === 4) meeting(layer, age, r, way);
  else if (w > 1) leadTo(layer, w === 3, age, r, way);
  else {
    layer.lead("way", {
      from: polar(turn + Math.PI, w === 0 ? 0.4 : 0.72),
      heading: turn - bend,
      count: 3,
      wide: w === 0 ? 0.23 : 0.36,
      bend,
    });
  }
  const small = crumbs(
    r,
    2 + 2 * w,
    0.35 + 0.5 * w,
    0.5 + 0.8 * w,
    0.09 + 0.02 * w,
  );
  return {
    stones: [...layer.stones, ...small],
    moss: 0.75,
    ferns: 0.8,
    pale: 0.05,
  };
}
