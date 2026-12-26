// Leaves over boughs, as a painter would lay them: broad dark marks deep between
// the boughs, then tufts a hand wide, each lit on its own sunny side, on boughs
// that shade each other.

import {
  type Vec3,
  add,
  along,
  clamp,
  cross,
  dot,
  fbm,
  lerp,
  noise,
  oneOf,
  scale,
  smooth,
  totalOf,
} from "@gaia/numbers";
import {
  type Draw,
  UP,
  gapOf,
  squareTo,
  strayed,
  wobble,
} from "../beds/chance.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { TINT } from "../paint/paint.ts";
import { normalized, turned } from "../paint/turns.ts";
import { type Bough, outOf, topOf } from "./boughs.ts";
import { type Care, careAt } from "./care.ts";
import { LAWN } from "./foot.ts";
import {
  type Planter,
  type Stroke,
  lit,
  nearest,
  nearestFew,
  plan,
  sheet,
  turnTo,
  yawed,
} from "./sow.ts";
import {
  ROUND,
  TRUE,
  anyWay,
  arch,
  leaf,
  placeOn,
  runOn,
  stalk,
} from "./strokes.ts";

/** How dark or light a leaf is for the light that reaches its place. */
const valued = (contrast: number, light: number): number =>
  contrast * lerp(-0.155, 0.11, light);

/** What the tufts of one heap have in common. */
interface Look {
  /** Leaves on a twig, how narrow they are, and how large against the usual. */
  readonly twig: number;
  readonly slim: number;
  readonly fine: number;
  /** Brush shapes of the soft mark that carries the light. */
  readonly soft: readonly number[];
  readonly contrast: number;
  /** How deep its dark touches lie, how many there are, and their ramp. */
  readonly depth: number;
  readonly darks: number;
  readonly deep: number;
  readonly isDying: boolean;
}

/** A tuft faces y, and its twig leans toward x by one of these angles. */
const LEANS = Array.from({ length: 21 }, (_, i) =>
  lerp(0.05, 1.5, (i + 0.5) / 21),
);
/** How much light the place of a tuft has. */
const LIGHTS = [0.17, 0.48, 0.8] as const;

/** One tuft, painted a meter wide: a broad dark touch deep behind it, a soft mark that carries the light of the place, a dark touch or two under that, and a twig of leaves in pairs. A dying one has only the first of these and its twig. */
function tuftPlan(draw: Draw, variant: number, look: Look): readonly Stroke[] {
  const { twig, slim, fine, soft, contrast, depth, darks, deep, isDying } =
    look;
  const light = LIGHTS[variant % 3] as number;
  const sunny = Math.floor(variant / 3) % 2 === 0 ? -1 : 1;
  const lean = LEANS[Math.floor(variant / 6)] as number;
  const { leaves } = sheet();
  const grow: Vec3 = [Math.sin(lean), Math.cos(lean), 0];
  const reach = lerp(0.85, 1.15, draw());
  const e = lerp(0.66, 0.82, draw());
  const touch = { n: UP, face: 0.5, seed: 0.5, row: TINT };
  leaves.add({
    ...touch,
    p: [0, -0.42, 0],
    dir: anyWay(draw),
    w: e,
    h: e * 0.8,
    mark: oneOf([MARK.ragged, MARK.leaves], draw),
    tone: -0.06,
    flex: 0.006,
  });
  if (!isDying) {
    leaves.add({
      ...touch,
      p: [0, 0.2 * (light * 1.6 - 0.5) - 0.12, 0.13 * sunny],
      dir: anyWay(draw),
      w: e * 0.72,
      h: e * 0.6,
      mark: oneOf(soft, draw),
      tone: -0.03,
      flex: 0.008,
    });
    const own = valued(contrast, light);
    for (let i = 0; i < darks; i++) {
      const w = lerp(0.8, 1.05, draw());
      leaves.add({
        ...touch,
        p: [
          wobble(draw, 0.7),
          -lerp(0.7, 1.5, draw()) * (0.3 + depth),
          wobble(draw, 0.7),
        ],
        dir: anyWay(draw),
        w,
        h: w * 0.8,
        mark: oneOf([MARK.ragged, MARK.leaves], draw),
        row: deep,
        tone:
          lerp(
            valued(contrast, 0.45),
            valued(contrast, light * 0.4) - 0.015,
            depth,
          ) - own,
        flex: 0.005,
      });
    }
  }
  const step = lerp(0.05, 0.066, light);
  const usual = 0.56 * fine;
  for (let j = twig - 1; j >= 0; j--) {
    const u = (j + 0.5) / twig;
    const side = j % 2 === 0 ? -1 : 1;
    const long = usual * lerp(1.12, 0.78, u) * lerp(0.85, 1.15, draw());
    const isEnd = j === twig - 1;
    const dir = isEnd
      ? grow
      : add(scale(grow, 0.62), [0, 0.35, side * lerp(0.75, 1.1, draw())]);
    const lift = isEnd ? 0.8 : pairLight(side === sunny);
    leaf(leaves, {
      p: add(scale(grow, reach * (u - 0.5)), [
        0,
        0,
        isEnd ? 0 : side * long * 0.12,
      ]),
      dir,
      long,
      wide: long * slim,
      row: TINT,
      tone: step * lift + 0.03 * (u - 0.5) + wobble(draw, 0.016),
      keep: TRUE,
      face: 0.45,
      lift: 0.06 + 0.04 * j,
    });
  }
  return leaves.all;
}
const pairLight = (isSunny: boolean): number => (isSunny ? 1 : -0.35);

/** Long shoots are painted for eight quarters of the sun, with five to nine leaves. */
const QUARTERS = 8;
const SHOOTS = 5;

/** One long shoot, a meter long, with its own stem. It leans toward x once it is turned. */
function shootPlan(
  draw: Draw,
  variant: number,
  slim: number,
): readonly Stroke[] {
  const count = 5 + (variant % SHOOTS);
  const quarter = Math.floor(variant / SHOOTS) % QUARTERS;
  const sunward = yawed(quarter * (ROUND / QUARTERS));
  const { leaves } = sheet();
  const way: Vec3 = [0.6 + wobble(draw, 0.4), 0.95, wobble(draw, 0.4)];
  const line = arch([0, 0, 0], way, 1, draw, {
    sag: 0.5,
    steps: 3,
    crook: 0.12,
  });
  stalk(leaves, line, { wide: 0.013, row: R.moss, tone: -0.08, n: UP });
  for (let j = count - 1; j >= 0; j--) {
    const u = lerp(0.3, 1, j / (count - 1));
    const on = runOn(line, u);
    const a = j * 2.4;
    const out =
      j === count - 1 ? on : along([Math.cos(a), 0.2, Math.sin(a)], on, 0.7);
    const long = (2 / count) * lerp(1.25, 0.75, u);
    leaf(leaves, {
      p: placeOn(line, u),
      dir: out,
      long,
      wide: long * slim,
      row: TINT,
      tone:
        0.03 + 0.03 * u + 0.04 * Math.sign(dot(turned(out, sunward), SUNUP)),
      keep: TRUE,
      lift: 0.04,
      flex: 0.01,
    });
  }
  return leaves.all;
}

/** Called along the lit tops of the boughs, in drifts: at a place, with the way it looks and its light. */
export type Bloom = (p: Vec3, d: Vec3, light: number) => void;

export interface Heap {
  /** About how many strokes it may have. */
  readonly n: number;
  /** The ramps of its deep places, its body and its lit leaves. */
  readonly rows?: {
    readonly deep?: number;
    readonly mid?: number;
    readonly lit?: number;
  };
  readonly tone?: number;
  readonly marks?: readonly number[];
  readonly care?: Care;
  readonly contrast?: number;
  readonly slim?: number;
  readonly twig?: number;
  readonly fine?: number;
  /** How many long shoots leave its lit tops. */
  readonly shoots?: number;
  /** No leaf lies lower than this. */
  readonly low?: number;
  /** How far its leaves end above the ground, here lower and there higher, so that it is seen to stand on stems. */
  readonly skirt?: number;
  /** How far its leaves turn upward. */
  readonly up?: number;
  /** How uneven its outline is. */
  readonly rough?: number;
  readonly depth?: number;
  /** How far its light is broken in patches. */
  readonly mottle?: number;
  /** About the share of dark touches under its leaves. */
  readonly under?: number;
  /** How far the lowest leaves at the rim take the color of the lawn, 0 to 1. */
  readonly meet?: number;
  /** How many places flower, how far apart they are at the least, and what is painted there. */
  readonly blooms?: number;
  readonly gap?: number;
  readonly bloom?: Bloom;
}

const HEAP = {
  tone: 0,
  marks: [MARK.birch, MARK.leaves, MARK.birch, MARK.leaves, MARK.ragged],
  care: careAt(0),
  contrast: 1,
  slim: 0.45,
  twig: 7,
  fine: 1,
  shoots: 0,
  low: -0.12,
  skirt: 0,
  up: 0,
  rough: 1,
  depth: 0.72,
  mottle: 0.12,
  under: 0.12,
  meet: 0,
  blooms: 0,
  gap: 0,
  bloom: (): void => undefined,
} as const;

/** A tuft on its bough. */
interface Tuft {
  readonly p: Vec3;
  readonly d: Vec3;
  readonly on: Bough;
}

/** Steps toward the sun at which the shade of other boughs is asked for, against the size of a bough. */
const STEPS = [0.35, 0.8, 1.4] as const;

/** Rounds to steps of a twentieth, so that heaps nearly alike share their parts. */
const evened = (x: number): number => Math.round(x * 20) / 20;

class Heaping {
  readonly #planter: Planter;
  readonly #draw: Draw;
  readonly #boughs: readonly Bough[];
  readonly #how: Required<Omit<Heap, "rows">>;
  readonly #rows: {
    readonly deep: number;
    readonly mid: number;
    readonly lit: number;
  };
  /** Its own place in the noise. */
  readonly #k: number;
  readonly #top: number;
  /** Its middle over the ground, and how far it goes from there. */
  readonly #middle: readonly [x: number, z: number];
  readonly #wide: number;
  /** The skin of each bough in square meters, and of all. */
  readonly #areas: readonly number[];
  readonly #area: number;
  /** The boughs close enough to touch each one or shade it. */
  readonly #near: ReadonlyMap<Bough, readonly Bough[]>;

  constructor(
    planter: Planter,
    draw: Draw,
    boughs: readonly Bough[],
    { rows = {}, ...asked }: Heap,
  ) {
    this.#planter = planter;
    this.#draw = draw;
    this.#boughs = boughs;
    this.#how = { ...HEAP, ...asked };
    this.#rows = { deep: R.deep, mid: R.leaf, lit: R.leaf, ...rows };
    this.#k = draw() * 99;
    this.#top = Math.max(...boughs.map(topOf));
    const mean = (axis: 0 | 2): number =>
      totalOf(boughs.map(({ c }) => c[axis])) / boughs.length;
    const [x, z] = [mean(0), mean(2)];
    this.#middle = [x, z];
    this.#wide = Math.max(
      ...boughs.map(({ c, r }) => Math.hypot(c[0] - x, c[2] - z) + r[0]),
    );
    this.#areas = boughs.map(
      ({ r }) => (r[0] + r[2]) * 1.57 * (r[1] + (r[0] + r[2]) / 2),
    );
    this.#area = totalOf(this.#areas);
    this.#near = new Map(
      boughs.map((own) => [own, boughs.filter((o) => isNear(own, o))]),
    );
  }

  #nearTo(bough: Bough): readonly Bough[] {
    return this.#near.get(bough) ?? [];
  }

  /** How deep a place lies in the shade of the other boughs, looking toward the sun. */
  #shade(p: Vec3, on: Bough): number {
    let most = 0;
    const far = (on.r[0] + on.r[1]) * 0.5;
    for (const { c, r } of this.#nearTo(on)) {
      for (const f of STEPS) {
        const x = (p[0] + SUNUP[0] * f * far - c[0]) / r[0];
        const y = (p[1] + SUNUP[1] * f * far - c[1]) / r[1];
        const z = (p[2] + SUNUP[2] * f * far - c[2]) / r[2];
        const d = x * x + y * y + z * z;
        if (d >= 1.17) continue;
        most = Math.max(
          most,
          smooth(1.08, 0.72, Math.sqrt(d)) * (1.1 - 0.35 * f),
        );
      }
    }
    return Math.min(1, most);
  }

  /** How much light a tuft has, 0 to 1. */
  #light({ p, d, on }: Tuft): number {
    const [x, z] = this.#middle;
    const k = this.#k;
    const whole = ((p[0] - x) * SUNUP[0] + (p[2] - z) * SUNUP[2]) / this.#wide;
    const dark = this.#shade(p, on);
    const patch =
      this.#how.mottle * (noise(p[0] * 3.1 + k, p[2] * 3.1 + p[1] * 3) - 0.5) +
      (on.tone ?? 0);
    const sun =
      0.44 +
      0.47 * dot(d, SUNUP) +
      0.13 * whole +
      0.24 * (clamp(p[1] / this.#top) - 0.45) -
      0.44 * dark +
      patch;
    // The sky lies on the top of every bough, so clumps can still be read on the side away from the sun.
    const sky =
      0.11 + 0.29 * smooth(-0.35, 0.95, d[1]) * (1 - 0.6 * dark) + 0.4 * patch;
    return clamp(Math.max(sun, sky));
  }

  #value(light: number): number {
    const { tone, contrast } = this.#how;
    return tone + valued(contrast, light);
  }

  #rowAt(light: number): number {
    if (light > 0.7) return this.#rows.lit;
    return light > 0.34 ? this.#rows.mid : this.#rows.deep;
  }

  /** Whether no leaf grows there: in another bough, below the foot of the plant, or in a patch that has died. */
  #isBare(p: Vec3, on: Bough): boolean {
    const { low, skirt, care } = this.#how;
    const k = this.#k;
    const foot = skirt * (1.9 * noise(p[0] * 2.2 + k, p[2] * 2.2) - 0.35);
    if (p[1] < Math.max(low, foot)) return true;
    if (this.#nearTo(on).some((o) => outOf(o, p) < 0.84)) return true;
    const dead = on.dead ?? 0;
    if (dead > 0) return this.#draw() < 0.6 * dead;
    // Leaves are lost in whole patches, so light falls into the bush instead of thinning it like a worn brush.
    return (
      care.leaf < 0.95 &&
      fbm(p[0] * 3.3 + k, p[2] * 3.3 + p[1] * 3.6, 2) <
        lerp(0.5, 0.3, care.leaf)
    );
  }

  /** Every place where a tuft could stand: evenly over every bough. */
  #places(tries: number): Tuft[] {
    const draw = this.#draw;
    const { rough } = this.#how;
    const k = this.#k;
    const out: Tuft[] = [];
    for (const [i, on] of this.#boughs.entries()) {
      const { c, r } = on;
      const count = Math.max(
        5,
        Math.round((tries * (this.#areas[i] as number)) / this.#area),
      );
      const first = draw() * ROUND;
      for (let j = 0; j < count; j++) {
        const y = lerp(1, -0.8, (j + draw()) / count);
        const a = first + j * 2.4 + wobble(draw, 0.5);
        const q = Math.sqrt(1 - y * y);
        const d: Vec3 = [Math.cos(a) * q, y, Math.sin(a) * q];
        const broad =
          noise(d[0] * 2.1 + k + c[0] * 3, d[2] * 2.1 + d[1] * 2 + c[2]) - 0.5;
        const small =
          noise(d[0] * 4.7 + k * 2 + c[2] * 3, d[2] * 4.7 + d[1] * 4.3 + c[0]) -
          0.5;
        const o = 0.95 + rough * (0.36 * broad + 0.34 * small);
        const p: Vec3 = [
          c[0] + d[0] * r[0] * o,
          c[1] + d[1] * r[1] * o,
          c[2] + d[2] * r[2] * o,
        ];
        if (!this.#isBare(p, on)) out.push({ p, d, on });
      }
    }
    return out;
  }

  /** The ramp of a dying tuft, by how far out it is: green, then moss, then moss and brown with a few rust leaves. */
  #dyingRow(far: number): number {
    if (far < 0.32) return this.#rows.mid;
    if (far < 0.62) return R.moss;
    if (this.#draw() < 0.04) return R.rust;
    return this.#draw() < 0.68 ? R.moss : R.bark;
  }

  /** The way a spray grows, along one twig out of its bough and up to the light, and a way across it on the bough. */
  #growing(d: Vec3): readonly [grow: Vec3, across: Vec3] {
    const draw = this.#draw;
    const grow = normalized([
      d[0] * 0.7 + wobble(draw, 0.9),
      d[1] * 0.55 + 0.42 + this.#how.up + wobble(draw, 0.7),
      d[2] * 0.7 + wobble(draw, 0.9),
    ]);
    const square = cross(grow, d);
    const across: Vec3 =
      dot(square, square) < 0.02 ? [d[2], 0.1, -d[0]] : square;
    return [grow, normalized(squareTo(across, d))];
  }

  #lay(tuft: Tuft, look: Look, side: number, long: number): void {
    const draw = this.#draw;
    const { p, d, on } = tuft;
    const { slim, fine, twig } = look;
    const light = this.#light(tuft);
    const [x, z] = this.#middle;
    const out = Math.hypot(p[0] - x, p[2] - z) / this.#wide;
    const isDying = (on.dead ?? 0) > 0;
    const far = isDying ? clamp(out + 0.25 * d[1] + wobble(draw, 0.35)) : 0;
    const row = isDying
      ? this.#dyingRow(far)
      : this.#rowAt(light + wobble(draw, 0.05));
    const lawn =
      this.#how.meet *
      smooth(0.62, 0.98, out) *
      smooth(0.85, 0.35, p[1] / this.#top);
    const [grow, across] = this.#growing(d);
    const bright = nearest(LIGHTS, light);
    const like = (dot(across, SUNUP) < 0 ? 0 : 3) + bright;
    const lean = Math.acos(clamp(dot(grow, d), -1, 1));
    const own = isDying
      ? {
          key: `tuft-dying:${twig}:${slim}:${fine}`,
          look: { ...look, contrast: 1, depth: 0, darks: 0, deep: 0, isDying },
        }
      : { key: keyOf(look), look };
    const few = nearestFew(LEANS, lean, 5).map((i) => i * 6 + like);
    const { key } = own;
    const variant = this.#planter.unlike(key, p, few, draw, side * 3);
    const strokes = plan(key, variant, (each) =>
      tuftPlan(each, variant, own.look),
    );
    const value = this.#value(light) - (isDying ? 0.1 + 0.05 * far : 0);
    this.#planter.sow(key, variant, strokes, {
      bag: "leaves",
      p,
      turn: turnTo(cross(d, across), d, across),
      size: side,
      mark: long / (0.56 * fine),
      row,
      into: R.lawn,
      share: lawn,
      tone: lerp(value, LAWN - 0.05, lawn),
      ...lit(0.4),
    });
  }

  /** Lays all of it. */
  laid(): void {
    const { n, twig, under, slim, fine, marks, contrast, depth } = this.#how;
    const tries = Math.round(clamp(n / 3, 60, 4200));
    const seen = this.#places(tries);
    if (seen.length === 0) return;
    const wanted = Math.max(8, (n * (1 - under)) / (twig + 2));
    const keep = Math.min(1, wanted / seen.length);
    const tufts = seen.filter(
      (_, i) => Math.floor((i + 1) * keep) > Math.floor(i * keep),
    );
    // The skin one tuft has to cover, as the side of a square.
    const side = clamp(
      Math.sqrt(
        ((this.#area / tries) * seen.length) / Math.max(1, tufts.length),
      ),
      0.05,
      0.26,
    );
    const long = clamp(side * 0.56, 0.036, 0.074) * fine;
    const look: Look = {
      twig,
      slim: evened(slim),
      fine: evened(fine),
      soft: [...new Set(marks)].toSorted((a, b) => a - b),
      contrast: evened(contrast),
      depth: evened(depth),
      darks: under > 0.14 ? 2 : 1,
      deep: depth > 0.6 ? this.#rows.deep : TINT,
      isDying: false,
    };
    for (const tuft of tufts) this.#lay(tuft, look, side, long);
    this.#shoots(tufts, look.slim, side, long);
    if (this.#how.blooms > 0) this.#bloom(tufts, side);
  }

  /** A few long shoots leave the lit tops with a stem of their own, so the outline is loose and nothing hangs in the air. */
  #shoots(
    tufts: readonly Tuft[],
    slim: number,
    side: number,
    long: number,
  ): void {
    const draw = this.#draw;
    const { shoots, up } = this.#how;
    const top = this.#top;
    const tops = tufts.filter(
      ({ p, d, on }) =>
        on.dead === undefined && d[1] > 0.15 && p[1] > top * 0.4,
    );
    if (tops.length === 0) return;
    for (let i = 0; i < shoots; i++) {
      const tuft = oneOf(tops, draw);
      const { p, d } = tuft;
      const light = this.#light(tuft);
      const size = Math.min(0.42, 0.2 * top + side) * lerp(0.7, 1.35, draw());
      const leaves = Math.round(clamp(size / (long * 0.5), 5, 9));
      const a = Math.atan2(d[2], d[0]) + wobble(draw, 0.5);
      const at = along(p, d, -side * 0.4);
      const quarter = Math.round((a / ROUND) * QUARTERS + QUARTERS) % QUARTERS;
      const key = `shoot:${slim}`;
      const few = [0, 1, 2].map(
        (j) => quarter * SHOOTS + leaves - 5 + j * SHOOTS * QUARTERS,
      );
      const variant = this.#planter.unlike(key, at, few, draw, 0.6);
      const tilt =
        lerp(-0.5, 0.2, Math.hypot(d[0], d[2])) - 0.3 * Math.min(1, up);
      const strokes = plan(key, variant, (own) =>
        shootPlan(own, variant, slim),
      );
      this.#planter.sow(key, variant, strokes, {
        bag: "leaves",
        p: at,
        turn: yawed(a, tilt),
        size,
        row: this.#rowAt(light),
        tone: this.#value(light),
        ...lit(0.4),
      });
    }
  }

  #bloom(tufts: readonly Tuft[], side: number): void {
    const draw = this.#draw;
    const { blooms, gap, bloom } = this.#how;
    const k = this.#k;
    const drift = 1.5 / (0.45 + this.#wide * 0.35);
    const places = tufts
      .filter(({ p, on }) => on.dead === undefined && p[1] > 0.07)
      .map((tuft) => ({ ...tuft, light: this.#light(tuft) }))
      .map((place) => {
        const { p, light } = place;
        const patch = noise(p[0] * drift + k * 2, p[2] * drift + p[1] * drift);
        const first =
          light + 0.95 * patch + 0.22 * draw() + (draw() < 0.26 ? 0.7 : 0);
        return { ...place, first };
      })
      .toSorted((a, b) => b.first - a.first);
    const open: Vec3[] = [];
    for (let i = 0; i < places.length * 1.6 && open.length < blooms; i++) {
      const { p, d, light } = places[
        i % places.length
      ] as (typeof places)[number];
      if (gap > 0 && open.some((q) => gapOf(q, p) < gap)) continue;
      open.push(p);
      const off = strayed(draw, side * 0.8, side * 0.5, side * 0.8);
      bloom(add(along(p, d, side * 0.24), off), d, light);
    }
  }
}

const keyOf = (look: Look): string =>
  `tuft:${[look.twig, look.slim, look.fine, look.soft, look.contrast, look.depth, look.darks, look.deep].join(":")}`;

const isNear = (own: Bough, other: Bough): boolean =>
  own !== other &&
  Math.hypot(...([0, 1, 2] as const).map((k) => other.c[k] - own.c[k])) <
    Math.max(...other.r) + Math.max(...own.r) * 2.6;

export const heap = (
  planter: Planter,
  draw: Draw,
  boughs: readonly Bough[],
  asked: Heap,
): void => new Heaping(planter, draw, boughs, asked).laid();
