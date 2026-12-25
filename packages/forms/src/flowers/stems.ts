// What all flowers are built of. A plant is one plan in two bags, the green and
// the flowers, put down by one placement. Every head, bell and floret moves in the
// wind exactly as far as the length of stem that carries it, so none can leave its
// stem.

import {
  type Vec3,
  dot,
  lerp,
  mix,
  scale,
  smooth,
  sub,
  along,
} from "@gaia/numbers";
import { type Draw, UP, gapOf, wobble } from "../beds/chance.ts";
import type { Line } from "../lines.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK, type Mark } from "../paint/marks.ts";
import { TINT } from "../paint/paint.ts";
import { type Turn, normalized } from "../paint/turns.ts";
import type { Care } from "../shrub/care.ts";
import { polar } from "../shrub/growing.ts";
import {
  type Planter,
  type Stroke,
  type Taker,
  after,
  leaned,
  nearest,
  run,
  yawed,
} from "../shrub/sow.ts";
import { ROUND, TRUE, arch, leaf } from "../shrub/strokes.ts";

/** Who plants flowers, and how they are kept. */
export interface Flowering {
  readonly planter: Planter;
  readonly draw: Draw;
  readonly care: Care;
  /** How many soft touches of its color hang beside each single flower. */
  readonly haze?: number;
}

/** Where a plant stands, how tall it is and its ramp. Heights are in meters. */
export interface Flower {
  readonly x: number;
  readonly z: number;
  readonly high: number;
  readonly row: number;
}

/** How far the wind moves the top of a stem, in meters. */
export const SWAY = 0.012;

/** How far it moves a stem of so many lengths at `t`: nothing at the root, all of it in the last length. */
export const swayAt = (t: number, steps: number): number =>
  (SWAY * Math.min(steps - 1, Math.floor(t * steps))) / Math.max(1, steps - 1);

/** What a petal does not say. */
const PETAL = {
  seed: 0.5,
  flex: SWAY,
  face: 0.55,
  mark: MARK.dab,
  row: TINT,
} as const;
type Petal = Omit<Stroke, keyof typeof PETAL> & Partial<Stroke>;

export const petal = (to: Taker, asked: Petal): void =>
  to.add({ ...PETAL, ...asked });

/** A single dab in the color of its ramp. */
export const dab = (
  { planter }: Flowering,
  asked: Petal & Pick<Mark, "row">,
): void => planter.paint.bags.bloom.add({ ...PETAL, ...asked });

export const ring = (a: number, y = 0): Vec3 => polar(a, 1, y);

/** Whether the next flower has gone over. */
export const isGone = ({ draw, care }: Flowering): boolean =>
  draw() < care.seed;

/** The ramp of a dead stem. */
export const deadRow = (draw: Draw): number => (draw() < 0.3 ? R.wild : R.bark);

export interface Stem {
  readonly wide?: number;
  readonly row?: number;
  readonly tone?: number;
  /** How far it leans. */
  readonly k?: number;
  readonly steps?: number;
}

/** A stem in a plan: it leans a little and straightens again. */
export function stem(
  to: Taker,
  draw: Draw,
  high: number,
  { wide = 0.006, row = TINT, tone = 0, k = 0.16, steps = 3 }: Stem,
): Line {
  const a = draw() * ROUND;
  const q = 1.1 * k * draw();
  const way: Vec3 = [Math.cos(a) * q, 1, Math.sin(a) * q];
  const line = arch([0, -0.03, 0], way, high, draw, {
    sag: 0.05,
    steps,
    crook: 0.08,
  });
  lengths(to, line, { thick: (t) => wide * t * 4.2, row, tone });
  return line;
}

/** A stem along a line, one long mark for each length of it. */
export function lengths(
  to: Taker,
  line: Line,
  {
    thick,
    row,
    tone,
  }: {
    /** Half its width, for a share of what it is at its foot. */
    readonly thick: (share: number) => number;
    readonly row: number;
    readonly tone: number;
  },
): void {
  const steps = line.length - 1;
  for (let i = 0; i < steps; i++) {
    const [a, b] = [line[i] as Vec3, line[i + 1] as Vec3];
    to.add({
      p: mix(a, b, 0.5),
      n: SUNUP,
      dir: normalized(sub(b, a)),
      w: gapOf(b, a) * 0.68,
      h: thick(lerp(1, 0.5, i / steps)),
      mark: MARK.flat,
      row,
      tone: tone + (0.05 * i) / steps,
      face: 0.95,
      flex: swayAt(i / steps + 0.01, steps),
      seed: 0.5,
    });
  }
}

/** The green and the flowers of a plant. */
export interface Plan {
  readonly leaves: readonly Stroke[];
  readonly bloom: readonly Stroke[];
}

/** Where a plant stands: turned as the sun on it allows, and leaning as far as care has let it. */
export interface Standing {
  readonly p: Vec3;
  readonly turn: Turn;
}

export function standAt(
  { draw, care }: Flowering,
  x: number,
  z: number,
  k = 0.16,
  isFree = false,
): Standing {
  const a = draw() * ROUND;
  const lean = leaned(a, Math.min(0.6, k * 2.4 * care.lean * draw()));
  const yaw = isFree ? draw() * ROUND : wobble(draw, 0.8);
  return { p: [x, 0, z], turn: after(lean, yawed(yaw)) };
}

/** Plans drawn at a few heights, so many of each. */
export class Heights {
  readonly #heights: readonly number[];
  readonly #each: number;

  constructor(heights: readonly number[], each: number) {
    this.#heights = heights;
    this.#each = each;
  }

  /** The variants about as tall as `high`, and what brings them to it. */
  near(high: number): {
    readonly few: readonly number[];
    readonly size: number;
  } {
    const i = nearest(this.#heights, high);
    return {
      few: run(i * this.#each, this.#each),
      size: high / (this.#heights[i] as number),
    };
  }

  /** How tall a variant is drawn. */
  of(variant: number): number {
    return this.#heights[Math.floor(variant / this.#each)] as number;
  }
}

/** A rosette of soft pointed leaves on the ground, each an underside and a lit half. */
export function rosette(
  to: Taker,
  draw: Draw,
  size: number,
  n: number,
  wide: number,
): void {
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + wobble(draw, 0.7);
    const [x, , z] = ring(a);
    const long = size * lerp(0.65, 1.15, draw());
    const up = lerp(0.5, 1.7, draw());
    const way = normalized([x, up, z]);
    const sun = smooth(-0.6, 0.9, dot(normalized([x, 0.4, z]), SUNUP));
    const root = scale([x, 0, z], 0.02);
    const row = i % 3 === 0 ? R.deep : TINT;
    leaf(to, {
      p: root,
      dir: way,
      long: long * 0.62,
      wide: long * wide * 0.75,
      row,
      tone: lerp(-0.15, 0, sun),
      n: [-x * 0.3, 1, -z * 0.3],
      mark: MARK.dab,
      keep: TRUE,
    });
    leaf(to, {
      p: along(root, way, long * 0.42),
      dir: normalized([x, up * 0.25 - 0.3, z]),
      long: long * 0.62,
      wide: long * wide * 0.85,
      row,
      tone: lerp(-0.08, 0.1, sun),
      n: UP,
      face: 0.45,
      lift: 0.006,
      keep: TRUE,
    });
  }
}
