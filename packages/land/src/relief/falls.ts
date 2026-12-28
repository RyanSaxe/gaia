// Where a brook goes over a brink: the rock it falls over, how the brink parts it
// into tongues, and the white water. Only here is there foam.

import { MARK, type Mark, type Paint, R } from "@gaia/forms";
import {
  type Vec3,
  along,
  clamp,
  drawsFrom,
  lerp,
  mix,
  noise,
  oneOf,
  smooth,
  sub,
  totalOf,
} from "@gaia/numbers";
import { type Reach, isBrink } from "@gaia/plan";
import type { Land } from "./land.ts";
import {
  type Corner,
  type Face,
  type StoneKind,
  type Triangle,
  rockOn,
} from "./rock.ts";
import type { Standing } from "./bushes.ts";
import { type Draw, UP, boulder } from "./stones.ts";
import { type Bank, type Water, openness } from "./sheets.ts";

/** Drops below this height are rendered as organic mossy boulder rapids rather than rigid cascade walls. */
export const CASCADE_DROP = 0.72;

/** A brink between two points of a brook. */
export interface Brink {
  /** The point just past it. */
  readonly i: number;
  readonly x: number;
  readonly z: number;
  readonly top: number;
  readonly drop: number;
  /** Half its width. */
  readonly half: number;
  /** The way the water goes. */
  readonly turn: number;
}

/** Every place where a brook goes over a brink. */
export const brinksOn = (brook: readonly Reach[]): Brink[] =>
  brook.flatMap((b, i) => {
    const a = brook[i - 1];
    if (a === undefined || !isBrink(a, b)) return [];
    return [
      {
        i,
        x: (a.x + b.x) / 2,
        z: (a.z + b.z) / 2,
        top: a.level,
        drop: a.level - b.level,
        half: Math.min(a.half, b.half) * 1.02,
        turn: Math.atan2(b.x - a.x, b.z - a.z),
      },
    ];
  });

/** One tongue of falling water. */
export interface Tongue {
  /** Its two sides, in meters from the middle of the brink. */
  readonly u0: number;
  readonly u1: number;
  /** How much sooner or later it leaves the brink than others, and from how much lower. */
  readonly on: number;
  readonly low: number;
  /** The share of the drop where a ledge catches it, or 0, and how far that stands out. */
  readonly ledge: number;
  readonly reach: number;
}

function tonguesAcross(half: number, draw: Draw): number {
  if (half < 0.5) return 1;
  if (half < 0.85) return 2;
  return (half < 1.5 ? 2 : 3) + Math.trunc(draw() * 2);
}

/** How a brink parts the water: one to four tongues, none like the next, with a wet stone standing between. */
export function tonguesOf({ x, z, half, drop }: Brink): Tongue[] {
  const draw = drawsFrom(Math.trunc(Math.abs(x * 131.7 + z * 977.3) * 10));
  const n = tonguesAcross(half, draw);
  const wide = Array.from(
    { length: n },
    () => 0.35 + 1.1 * draw() * draw() + 0.2 * draw(),
  );
  const gap = n > 1 ? Math.min(0.55, 0.36 * half) : 0;
  const all = totalOf(wide);
  const room = 2 * half - gap * (n - 1);
  const isStepped = drop > 0.6 && draw() < 0.75;
  let at = -half;
  return wide.map((w) => {
    const u0 = at;
    const u1 = at + (room * w) / all;
    at = u1 + gap;
    return {
      u0,
      u1,
      on: 0.6 * (draw() - 0.4),
      low: 0.16 * draw(),
      ledge: isStepped && draw() < 0.8 ? 0.3 + 0.36 * draw() : 0,
      reach: 0.22 + 0.3 * draw(),
    };
  });
}

/** Wet stone in a fall, and the stone of its banks. */
const WET: StoneKind = {
  tone: -0.24,
  bed: 0.6,
  size: 0.5,
  sharp: 0.72,
  green: 0.42,
  isWet: true,
};
const BANKS: StoneKind = {
  tone: -0.16,
  bed: 0.7,
  size: 0.62,
  sharp: 0.82,
  green: 0.65,
};

/** The ways down a fall and across it. */
const waysOf = ({
  turn,
}: Brink): { readonly way: Vec3; readonly over: Vec3 } => {
  const way: Vec3 = [Math.sin(turn), 0, Math.cos(turn)];
  return { way, over: [way[2], 0, -way[0]] };
};

/** What a place across a brook holds at a fall. */
interface Across {
  /** How much of it is bank, 0 to 1, and how much a stone between two tongues. */
  readonly bank: number;
  readonly between: number;
  readonly tongue: Tongue | undefined;
  /** How far the step has bent downstream there, 0 to 1. */
  readonly bend: number;
}

/** The step that a brook falls over, `u` meters across and `v` meters downstream of the brink. */
class Step {
  readonly #land: Land;
  readonly #f: Brink;
  readonly #tongues: readonly Tongue[];
  readonly #way: Vec3;
  readonly #over: Vec3;
  /** Half its width with the banks, and the height of its foot. */
  readonly end: number;
  readonly foot: number;

  constructor(land: Land, f: Brink, tongues: readonly Tongue[]) {
    this.#land = land;
    this.#f = f;
    this.#tongues = tongues;
    const { way, over } = waysOf(f);
    this.#way = way;
    this.#over = over;
    this.end = f.half + 1.9;
    this.foot = f.top - f.drop;
  }

  #on(u: number, v: number): readonly [x: number, z: number] {
    return [
      this.#f.x + this.#over[0] * u + this.#way[0] * v,
      this.#f.z + this.#over[2] * u + this.#way[2] * v,
    ];
  }

  #across(u: number): Across {
    const { half } = this.#f;
    const a = Math.abs(u);
    const bank = smooth(half - 0.15, half + 0.25, a);
    const tongue = this.#tongues.findLast((t) => u >= t.u0 && u <= t.u1);
    return {
      bank,
      tongue,
      between: tongue === undefined && bank < 1 ? 1 - bank : 0,
      bend: smooth(half - 0.1, this.end, a),
    };
  }

  /** The height of its lip. At its ends it goes down into the land before it, or it would stand there like the end of a wall. */
  topAt(u: number): number {
    const { x, z, top } = this.#f;
    const { bank, between, bend } = this.#across(u);
    const ground = (v: number): number => this.#land.height(...this.#on(u, v));
    const rise = 0.12 * (noise(u * 1.9 + x, z) - 0.3);
    const lip =
      top -
      0.1 +
      between * (0.2 + rise) +
      bank * Math.max(0.12, Math.min(0.6, ground(-0.7) + 0.24 + rise - top));
    if (bend <= 0.3) return lip;
    const low = Math.min(lip, ground(1.5 * bend + 0.4) - 0.25);
    return lerp(lip, low, smooth(0.3, 0.95, bend));
  }

  /** How far out its face stands: curved organically like a horseshoe boulder sill instead of a straight concrete weir. */
  frontAt(u: number, y: number): number {
    const { top, drop, half } = this.#f;
    const { tongue: t, bend } = this.#across(u);
    const down = (top - y) / drop;
    const isUnder = t !== undefined && t.ledge > 0 && down > t.ledge;
    const mid = 1 - clamp(Math.abs(u) / Math.max(0.5, half)) ** 2;
    const bow =
      -0.45 * mid + 0.16 * (noise(u * 1.4 + this.#f.x, this.#f.z) - 0.5);
    return (
      bow +
      1.35 * bend +
      0.24 * Math.max(0, down) +
      (t === undefined ? 0.08 : t.on + (isUnder ? t.reach : 0))
    );
  }

  faceAt(u: number, v: number): Face {
    const { bank, between, bend } = this.#across(u);
    const [x, z] = this.#on(u, v);
    const turn = -Math.sign(u) * 0.75 * bend;
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const { end, foot } = this;
    return {
      x,
      z,
      lo: foot,
      hi: this.topAt(u),
      kind: bank > 0.5 ? BANKS : WET,
      ox: this.#way[0] * c + this.#over[0] * s,
      oz: this.#way[2] * c + this.#over[2] * s,
      rock: smooth(end, end - 1, Math.abs(u)),
      turf: 0,
      isCrag: false,
      out: 0.25 * between + 0.1 * bank - (bank + between < 0.5 ? 0.16 : 0),
    };
  }
}

/** Scattered rounded mossy boulders across a gentle brook rapid (drops below CASCADE_DROP). */
function rapidStonesOn(site: Standing, f: Brink): void {
  const draw = drawsFrom(Math.round(Math.abs(f.x * 131 + f.z * 977)) + 17);
  const { way, over } = waysOf(f);
  const midY = f.top - f.drop * 0.5;
  const count = Math.max(3, Math.round(f.half * 2.4));
  for (let k = 0; k < count; k++) {
    const share = count === 1 ? 0 : (k / (count - 1)) * 2 - 1;
    const u = share * f.half * 0.92 + (draw() - 0.5) * 0.35;
    // Stagger downstream in an organic arc so stones read as natural rapids, never a straight wall.
    const v = -0.35 * (1 - share * share) + (draw() - 0.5) * 0.75;
    const size =
      lerp(0.18, 0.34, draw()) * (Math.abs(share) > 0.65 ? 1.25 : 0.9);
    const bx = f.x + over[0] * u + way[0] * v;
    const bz = f.z + over[2] * u + way[2] * v;
    boulder(site, draw, {
      x: bx,
      z: bz,
      size,
      tone: -0.14 - 0.06 * draw(),
      row: R.stone,
      floor: midY - size * 0.45,
    });
  }
}

/** The rock a brook falls over: scattered mossy boulders on gentle rapids, or a curved natural rock sill on steep falls. */
export function stepOn(
  site: Standing,
  f: Brink,
  tongues: readonly Tongue[],
): void {
  if (f.drop < CASCADE_DROP) {
    rapidStonesOn(site, f);
    return;
  }
  const { fine, land } = site;
  const step = new Step(land, f, tongues);
  const { end, foot } = step;
  const many = Math.round(end * ([4, 3, 1.6][fine] as number));
  const high = [0.32, 0.4, 0.8][fine] as number;
  const rows = Math.max(3, Math.round(f.drop / high) + 2);
  const at: Corner[] = [];
  for (let k = 0; k <= rows; k++) {
    for (let c = 0; c <= many; c++) {
      const u = (c / many) * 2 * end - end;
      const y =
        k === 0
          ? step.topAt(u) - 0.05
          : lerp(step.topAt(u), foot - 0.5, (k - 1) / (rows - 1));
      at.push([u, y, k === 0 ? -1.1 : step.frontAt(u, y)]);
    }
  }
  const triangles: Triangle[] = [];
  for (let k = 0; k < rows; k++) {
    for (let c = 0; c < many; c++) {
      const q = k * (many + 1) + c;
      const [a, b, l, d] = [q, q + 1, q + many + 1, q + many + 2].map(
        (i) => at[i],
      ) as [Corner, Corner, Corner, Corner];
      triangles.push([true, a, l, b], [true, b, l, d]);
    }
  }
  rockOn(site, {
    faceAt: (u, _, v) => step.faceAt(u, v),
    triangles,
    scale: 1,
    isLand: false,
    long: [0.42, 0.85, 2.2][fine] as number,
    seed: Math.round(f.x * 131 + f.z * 977),
  });
}

/** How water goes from the level of the pool over the lip and down, as meters out and the share of the drop. */
type Lip = readonly (readonly [out: number, down: number])[];
const SHEER: Lip = [
  [-0.42, -0.004],
  [-0.2, 0],
  [-0.05, 0.012],
  [0.05, 0.05],
  [0.12, 0.12],
  [0.18, 0.24],
  [0.24, 0.42],
  [0.29, 0.66],
  [0.33, 1.04],
];

/** Where a ledge catches it, it runs over that and leaps again. */
const lipOf = ({ ledge: q, reach: d }: Tongue): Lip =>
  q > 0
    ? [
        [-0.42, -0.004],
        [-0.2, 0],
        [-0.05, 0.012],
        [0.05, 0.05],
        [0.11, 0.3 * q],
        [0.15, 0.62 * q],
        [0.19, q],
        [0.19 + 0.55 * d, q + 0.02],
        [0.19 + d, q + 0.06],
        [0.26 + d, lerp(q, 1, 0.35)],
        [0.31 + d, lerp(q, 1, 0.68)],
        [0.34 + d, 1.04],
      ]
    : SHEER;

function outAt(lip: Lip, q: number): number {
  for (let k = 1; k < lip.length; k++) {
    const [b, to] = lip[k] as Lip[number];
    if (q > to) continue;
    const [a, from] = lip[k - 1] as Lip[number];
    return lerp(a, b, (q - from) / (to - from));
  }
  return (lip.at(-1) as Lip[number])[0];
}

/** One tongue of a fall while it is painted. `q` is the share of the drop. */
class Falling {
  readonly #f: Brink;
  readonly #t: Tongue;
  readonly lip: Lip;
  readonly way: Vec3;
  readonly over: Vec3;

  constructor(f: Brink, t: Tongue) {
    this.#f = f;
    this.#t = t;
    this.lip = lipOf(t);
    const { way, over } = waysOf(f);
    this.way = way;
    this.over = over;
  }

  /** The place of the water `u` meters across. */
  at(u: number, q: number): Vec3 {
    const { x, z, top, drop } = this.#f;
    const t = this.#t;
    const d = outAt(this.lip, q);
    const rough = noise(u * 3.1 + x, z) - 0.5;
    const y =
      top -
      drop * q -
      (t.low + 0.1 * rough) * smooth(-0.02, 0.1, q) * smooth(1, 0.6, q);
    return along(
      along([x, y, z], this.over, u),
      this.way,
      d + (t.on + 0.34 * rough) * smooth(-0.25, 0.1, d),
    );
  }

  /** Meters across at a share `e` of its width, -1 to 1. It narrows as it gathers over the lip and frays wider toward its foot. */
  across(e: number, q: number): number {
    const { u0, u1 } = this.#t;
    const { x, drop } = this.#f;
    const middle = (u0 + u1) / 2;
    const w =
      ((u1 - u0) / 2) *
      lerp(1, 0.95, smooth(0, 0.15, q)) *
      lerp(0.92, 1.12, smooth(0.15, 1, q));
    // Below the stone the two sides close behind it.
    const frayed = noise(q * drop * 3.1 + e * 7 + x, u0 * 5) - 0.5;
    return middle + e * w + 0.18 * smooth(0, 0.2, q) * frayed * 2;
  }

  /** The sheet of clear water, white only where it strikes a ledge or the pool, and never quite white at the sides. */
  sheet(sky: Bank): Water {
    const { lip, way } = this;
    const { ledge } = this.#t;
    const n = 6;
    const positions: number[] = [];
    const normals: number[] = [];
    const mixed: number[] = [];
    const flow: number[] = [];
    const index: number[] = [];
    for (const [k, [, q]] of lip.entries()) {
      const [v0, q0] = lip[Math.max(0, k - 1)] as Lip[number];
      const [v1, q1] = lip[Math.min(lip.length - 1, k + 1)] as Lip[number];
      const dv = v1 - v0;
      const dy = (q1 - q0) * this.#f.drop;
      const l = Math.hypot(dv, dy);
      const struck =
        ledge > 0 ? 0.55 * smooth(0.12, 0.02, Math.abs(q - ledge - 0.04)) : 0;
      const white =
        0.2 * smooth(0, 0.05, q) * smooth(0.4, 0.12, q) +
        0.16 * smooth(0.05, 0.3, q) +
        0.7 * smooth(0.72, 1, q) +
        struck;
      const speed = lerp(0.3, 1, smooth(0, 0.2, q));
      for (let c = 0; c <= n; c++) {
        const e = (c / n) * 2 - 1;
        const p = this.at(this.across(e, q), q);
        positions.push(p[0], p[1] + 0.006, p[2]);
        normals.push((way[0] * dy) / l, dv / l, (way[2] * dy) / l);
        mixed.push(
          white *
            lerp(1, 0.55, e * e) *
            (0.75 + 0.5 * noise(p[0] * 5 + p[2] * 5, q * 2)),
        );
        flow.push(way[0] * speed, way[2] * speed);
        if (k === 0 || c === n) continue;
        const i = k * (n + 1) + c;
        index.push(i - n - 1, i - n, i, i - n, i + 1, i);
      }
    }
    const held = sky.map((v) => v * 0.15) as unknown as Bank;
    const count = mixed.length;
    return {
      mesh: { positions, normals, index },
      depth: Array.from({ length: count }, () => 0.32),
      ao: Array.from({ length: count }, () => openness(sky[0] * 0.15)),
      bank: Array.from({ length: count }, () => held).flat(),
      mix: mixed,
      flow,
    };
  }

  /** A touch that runs down it, `long` shares of the drop from `q`. */
  #run(
    e: number,
    q: number,
    long: number,
  ): Pick<Mark, "p" | "w"> & {
    readonly dir: Vec3;
  } {
    const end = Math.min(1, q + long);
    const a = this.at(this.across(e, q), q);
    const b = this.at(this.across(e, end), end);
    const dir = sub(b, a);
    return { p: mix(a, b, 0.5), dir, w: farOf(dir) / 2 };
  }

  /** Fine threads from the very lip, then broad soft falls of white that gather lower down. */
  threads({ bags }: Paint, draw: Draw): void {
    const { u0, u1, ledge } = this.#t;
    const { drop } = this.#f;
    const broad = u1 - u0;
    const n: Vec3 = [this.way[0] * 0.6, 0.8, this.way[2] * 0.6];
    for (let i = 0; i < 34 * broad * (0.6 + drop); i++) {
      const q = draw() < 0.25 ? 0.02 + 0.05 * draw() : 0.9 * draw();
      const long = 0.16 + 0.34 * draw();
      bags.solids.add({
        ...this.#run((draw() * 2 - 1) * 0.94, q, long),
        n,
        h: (0.004 + 0.008 * draw()) * lerp(0.8, 2, q),
        mark: MARK.streak,
        row: R.foam,
        tone: -0.05 + 0.12 * draw(),
        face: 0.6,
        lift: 0.03,
        seed: draw(),
      });
    }
    for (let i = 0; i < 18 * broad * (0.6 + drop); i++) {
      const q =
        ledge > 0 && draw() < 0.45
          ? ledge + 0.02 + 0.16 * draw()
          : 0.55 + 0.37 * Math.sqrt(draw());
      const run = this.#run((draw() * 2 - 1) * 0.8, q, 0.2 + 0.3 * draw());
      bags.stains.add({
        ...run,
        w: run.w * 1.25,
        n,
        h: Math.min(broad * 0.3, (0.04 + 0.09 * draw()) * lerp(0.7, 1.5, q)),
        mark: MARK.dab,
        row: R.foam,
        tone: -0.04 + 0.14 * draw(),
        face: 0.6,
        lift: 0.04,
        seed: draw(),
      });
    }
  }

  /** The white water where it strikes the pool. */
  boil({ bags }: Paint, draw: Draw): void {
    const { top, drop } = this.#f;
    const { way, over } = this;
    const broad = this.#t.u1 - this.#t.u0;
    const big = Math.min(1.7, 0.35 + drop * 0.6);
    const wide = (drop + 0.4) * 0.5;
    const foot = top - drop;
    /** A place at its foot, so far out from the fall. */
    const struck = (most: number, out: number): Vec3 => {
      const e = (draw() * 2 - 1) * most;
      return along(this.at(this.across(e, 1), 1), way, out);
    };
    for (let i = 0; i < 34 * broad * big; i++) {
      const v = draw() ** 1.7;
      const w = lerp(0.36, 0.16, v) * big * (0.6 + 0.6 * draw());
      const [x, , z] = struck(lerp(0.95, 1.3, v), 0.02 + 1.9 * v * wide);
      bags.stains.add({
        p: [x, foot + 0.04 + 0.26 * big * (1 - v) ** 4 * draw(), z],
        n: UP,
        dir: [way[0] + draw() - 0.5, 0, way[2] + draw() - 0.5],
        w,
        h: w * 0.62,
        mark: MARK.puff,
        row: R.foam,
        tone: 0.05 * (1 - v) - 0.03,
        face: 0.35 * (1 - v),
        lift: 0.03,
        seed: draw(),
      });
    }
    for (let i = 0; i < 30 * broad * big; i++) {
      const v = draw() ** 1.9;
      const w = lerp(0.055, 0.022, v) * (0.6 + 0.8 * draw());
      const [x, , z] = struck(lerp(1, 1.5, v), 0.05 + 2.4 * v * wide);
      bags.solids.add({
        p: [x, foot + 0.03 + 0.2 * big * (1 - v) ** 4 * draw(), z],
        n: UP,
        dir: [
          over[0] + (draw() - 0.5) * way[0],
          0,
          over[2] + (draw() - 0.5) * way[2],
        ],
        w: w * 1.5,
        h: w * 0.7,
        mark: oneOf([MARK.clump, MARK.blot3, MARK.dots], draw),
        row: R.foam,
        tone: 0.06 * (1 - v),
        face: 0.4 * (1 - v),
        lift: 0.03,
        seed: draw(),
      });
    }
  }
}

const farOf = ([x, y, z]: Vec3): number => Math.sqrt(x * x + y * y + z * z);

/** Soft broken whitewater glints weaving between boulders on a gentle rapid (no opaque rectangular foam bar). */
function rapidRipples(paint: Paint, draw: Draw, f: Brink): void {
  const { way, over } = waysOf(f);
  const strength = smooth(0.28, CASCADE_DROP, f.drop);
  const y = f.top - f.drop * 0.45;
  const count = Math.max(4, Math.round(f.half * 8 * (0.4 + 0.6 * strength)));
  for (let i = 0; i < count; i++) {
    const u = (draw() * 2 - 1) * f.half * 0.85;
    const v = (draw() - 0.3) * 1.1;
    const x = f.x + over[0] * u + way[0] * v;
    const z = f.z + over[2] * u + way[2] * v;
    paint.bags.solids.add({
      p: [x, y + 0.02, z],
      n: UP,
      dir: [way[0] + (draw() - 0.5) * 0.35, 0, way[2] + (draw() - 0.5) * 0.35],
      w: lerp(0.16, 0.34, draw()),
      h: lerp(0.012, 0.024, draw()),
      mark: MARK.streak,
      row: R.foam,
      tone: -0.06 + 0.08 * draw(),
      face: 0.22 * strength,
      lift: 0.018,
      seed: draw(),
    });
  }
}

/** Water going over a brink: soft ripples between boulders on gentle rapids, or full multi-tongue falls on steep drops. */
export function fallOn(paint: Paint, draw: Draw, f: Brink, sky: Bank): Water[] {
  if (f.drop < CASCADE_DROP) {
    rapidRipples(paint, draw, f);
    return [];
  }
  return tonguesOf(f).map((tongue) => {
    const falling = new Falling(f, tongue);
    falling.threads(paint, draw);
    falling.boil(paint, draw);
    return falling.sheet(sky);
  });
}
