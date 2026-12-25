// What grows at the foot of the walls: mounds of leaf, and the flowers that stand on
// them, all out of shared parts.

import {
  type Vec3,
  clamp,
  dot,
  lerp,
  noise,
  oneOf,
  smooth,
} from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import type { Spot } from "../beds/plot.ts";
import { R, SUNUP } from "../paint/light.ts";
import { type Turn, normalized } from "../paint/turns.ts";
import { Quaternion } from "../three.ts";
import { ROUND, calm } from "./laying.ts";
import { facing } from "./turns.ts";
import type { Uses } from "./uses.ts";

/** A turn that stands a part along a way. */
const standing = (way: Vec3, spin: number): Turn =>
  new Quaternion(...facing(way, spin))
    .multiply(new Quaternion(...facing(UP)).invert())
    .toArray();

/** A place round a spot, on the ground. */
const beside = ({ x, z }: Spot, a: number, o: number): Vec3 => [
  x + Math.cos(a) * o,
  0,
  z + Math.sin(a) * o,
];

/** One lobe of a mound. */
interface Lobe {
  readonly c: Vec3;
  readonly w: number;
  readonly h: number;
  readonly tone: number;
}

/** A point of a lobe's skin, and the way it faces. */
function pointOn(
  { c, w, h }: Lobe,
  up: number,
  a: number,
  out: number,
): readonly [p: Vec3, d: Vec3] {
  const q = Math.sqrt(Math.max(0, 1 - up * up));
  const d: Vec3 = [Math.cos(a) * q, up, Math.sin(a) * q];
  return [
    [c[0] + d[0] * w * out, c[1] + d[1] * h * out, c[2] + d[2] * w * out],
    d,
  ];
}

export interface Mound extends Spot {
  readonly y?: number;
  readonly w: number;
  readonly h: number;
  /** How many leaves it has, and how large they are. */
  readonly n?: number;
  readonly size?: number;
  readonly row?: number;
  readonly tone?: number;
}

/** Something that flowers on a mound, so many times. */
interface Bloom {
  readonly times: number;
  readonly at: (p: Vec3, out: Vec3) => void;
}

const MOUND = { y: 0, n: 380, size: 0.048, row: R.leaf, tone: 0 } as const;

/** A mound of leaves in several lobes: deep between and beneath, light on the crown of each. */
export function mound(
  uses: Uses,
  draw: Draw,
  asked: Mound,
  bloom?: Bloom,
): void {
  const { x, y, z, w, h, n, size, row, tone } = { ...MOUND, ...asked };
  const o = draw() * 99;
  const lobes = Array.from({ length: 6 }, (_, i): Lobe => {
    const a = i * 2.4 + draw();
    const far = i > 0 ? 0.52 : 0;
    const high = i > 0 ? 0.3 + 0.16 * draw() : 0.5;
    return {
      c: [x + Math.cos(a) * far * w, y + h * high, z + Math.sin(a) * far * w],
      w: w * (0.42 + 0.16 * draw()),
      h: h * (0.36 + 0.14 * draw()),
      tone: wobble(draw, 0.08),
    };
  });
  const isBuried = (p: Vec3, own: Lobe): boolean =>
    lobes.some(
      (lobe) =>
        lobe !== own &&
        ((p[0] - lobe.c[0]) / lobe.w) ** 2 +
          ((p[1] - lobe.c[1]) / lobe.h) ** 2 +
          ((p[2] - lobe.c[2]) / lobe.w) ** 2 <
          0.55,
    );
  // A tuft holds twenty-four leaves.
  const many = Math.round(n / 24);
  let laid = 0;
  for (let i = 0; laid < many && i < many * 4; i++) {
    const lobe = lobes[i % 6] as Lobe;
    const turn = Math.trunc(i / 6) * 0.618 + 0.4 * draw() + i * 0.21;
    const [p, d] = pointOn(
      lobe,
      lerp(-0.6, 1, turn % 1),
      i * 2.4 + draw(),
      0.93,
    );
    if (p[1] < y || isBuried(p, lobe)) continue;
    laid++;
    const rise = (p[1] - y) / h;
    const ragged = noise(p[0] * 9 + o, p[2] * 9 + p[1] * 8) - 0.5;
    const form = dot(d, SUNUP) * 0.8 + (rise - 0.5) * 0.7 + ragged * 1.1;
    uses.add("tuft", draw, {
      p,
      turn: facing(d, draw() * ROUND),
      size: size / 0.046,
      row,
      into: R.deep,
      share: smooth(0.3, -0.4, form),
      tone:
        tone +
        lobe.tone +
        lerp(-0.13, 0, smooth(-0.6, 1.1, form)) -
        0.03 * smooth(0.4, 0, rise),
      ...calm(0.55),
    });
  }
  if (bloom === undefined) return;
  for (let i = 0; i < bloom.times; i++) {
    const up = 0.05 + 0.9 * draw();
    const [p, d] = pointOn(lobes[i % 6] as Lobe, up, draw() * ROUND, 1.02);
    if (p[1] > y + 0.05) bloom.at(p, d);
  }
}

export interface Bush extends Spot {
  readonly w: number;
  readonly h: number;
  /** The ramps of its flowers and of its leaves. */
  readonly row: number;
  readonly leaf: number;
  readonly bunches: number;
  readonly n: number;
}

/** A shrub in flower. Its flowers sit in loose bunches on the lit crowns, so dark leaf shows between. */
export function bush(uses: Uses, draw: Draw, asked: Bush): void {
  const { x, z, w, h, row, leaf, bunches, n } = asked;
  const swell = smooth(0.3, 0.7, noise(x * 0.9 + 5, z * 0.9));
  const high = h * lerp(0.72, 1.3, swell);
  mound(
    uses,
    draw,
    { x, z, w, h: high, row: leaf, n, size: 0.046 },
    {
      times: bunches,
      at: (p, d) =>
        uses.add("bunch", draw, {
          p,
          turn: facing(d, draw() * ROUND),
          full: 0.68 + 0.32 * draw(),
          row,
          tone: wobble(draw, 0.1) - 0.1,
          ...calm(0.5),
        }),
    },
  );
}

type Flowering = Spot & Readonly<Record<"w" | "h" | "row", number>>;

/** Domes of close florets over broad leaves. */
export function hydrangea(
  uses: Uses,
  draw: Draw,
  { x, z, w, h, row }: Flowering,
): void {
  mound(
    uses,
    draw,
    { x, z, w, h, n: 420, size: 0.046 },
    {
      times: 11,
      at: (p, d) => {
        const up = normalized([d[0] * 0.6, 0.8, d[2] * 0.6]);
        uses.add("dome", draw, {
          p,
          turn: standing(up, draw() * ROUND),
          size: 0.8 + 0.4 * draw(),
          mark: 1,
          row,
          tone: wobble(draw, 0.1),
          ...calm(0.45),
        });
      },
    },
  );
}

/** Flowers on thin stems over a haze of leaves, seven to a handful, with leaf between the handfuls. */
export function meadow(
  uses: Uses,
  draw: Draw,
  { x, z, w, h, n, row }: Flowering & { readonly n: number },
): void {
  const turn = draw() * ROUND;
  mound(uses, draw, { x, z, w: w * 1.05, h: h * 0.82, n: 320, size: 0.038 });
  for (let i = 0; i < n / 7; i++) {
    const a = i * 2.4 + turn + wobble(draw, 0.5);
    const o = w * Math.sqrt((i + 0.5) / (n / 7));
    uses.add("handful", draw, {
      p: beside({ x, z }, a, o),
      turn: draw() * ROUND,
      size: h / 0.5,
      mark: 1,
      full: Math.min(1, n / 7 - i),
      row,
      tone: -0.1 + wobble(draw, 0.05),
      ...calm(0.6),
    });
  }
}

/** Lavender and catmint: a soft brush of wands. */
export function lavender(
  uses: Uses,
  draw: Draw,
  { x, z, w, h, row, n }: Flowering & { readonly n: number },
): void {
  mound(uses, draw, {
    x,
    z,
    w: w * 0.8,
    h: h * 0.55,
    n: 170,
    size: 0.034,
    row: R.blue,
  });
  const many = Math.round(n / 5);
  for (let i = 0; i < many; i++) {
    const a = i * 2.4 + draw();
    const o = w * 0.62 * Math.sqrt((i + 0.4) / many);
    uses.add("wands", draw, {
      p: beside({ x, z }, a, o),
      turn: draw() * ROUND,
      size: h,
      row,
      tone: 0,
      ...calm(0.4),
    });
  }
}

export interface Drift extends Spot {
  readonly n: number;
  readonly h: number;
  readonly row: number;
  readonly spread: number;
}

/** Spires of one color: foxgloves, or a close column of florets. */
export function drift(uses: Uses, draw: Draw, asked: Drift): void {
  const { x, z, n, h, row, spread } = asked;
  const w = spread * Math.sqrt(n) * 1.15;
  mound(uses, draw, { x, z, w, h: 0.3 * h, n: 200, row: R.blue });
  const hasBells = row !== R.sky && row !== R.violet && row !== R.gold;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + draw();
    const o = spread * Math.sqrt(i) * (0.8 + 0.5 * draw());
    const p: Vec3 = [x + Math.cos(a) * o * 1.25, 0, z + Math.sin(a) * o];
    const tall = h * lerp(1, 0.7, Math.sqrt(i / n)) * (0.72 + 0.42 * draw());
    const hue = lerp(-0.08, 0.34, draw());
    uses.add("skirt", draw, {
      p,
      turn: draw() * ROUND,
      size: clamp(tall, 0.7, 1.3),
      row: hasBells ? R.leaf : R.blue,
      tone: 0,
    });
    if (hasBells) {
      uses.add("foxglove", draw, {
        p,
        turn: draw() * ROUND,
        size: tall,
        mark: 0.4 + 0.6 * tall,
        row,
        tone: hue,
        ...calm(0.5),
      });
    } else spire(uses, draw, [p[0], tall * 0.3, p[2]], tall, row);
  }
}

function spire(
  uses: Uses,
  draw: Draw,
  p: Vec3,
  tall: number,
  row: number,
): void {
  const up = normalized([wobble(draw, 0.24), 1, wobble(draw, 0.24)]);
  const tone = wobble(draw, 0.1);
  for (let k = 0; k < 2; k++) {
    uses.add("florets", draw, {
      p,
      turn: standing(up, draw() * ROUND),
      size: tall * 0.65,
      mark: 0.7,
      row,
      tone,
      ...calm(0.45),
    });
  }
}

export interface Mat extends Spot {
  readonly w: number;
  readonly row: number;
  /** About how many leaves and flowers it is asked for. */
  readonly n: number;
  readonly flowers: number;
}

/** A low mat sown with drifts of tiny flowers. It thins into the grass at its edge. */
export function mat(uses: Uses, draw: Draw, asked: Mat): void {
  const { x, z, w, row, n, flowers } = asked;
  const k = draw() * 99;
  /** A place on the mat, and how far out it lies. */
  const place = (i: number, of: number): readonly [Vec3, number] => {
    const a = i * 2.4 + draw();
    const ragged = noise(Math.cos(a) * 2 + k, Math.sin(a) * 2);
    const o = w * ((i + 0.5) / of) ** 0.6 * (0.75 + 0.5 * ragged);
    return [beside({ x, z }, a, o), o / w];
  };
  const tufts = Math.round(n / 22);
  for (let i = 0; i < tufts; i++) {
    const [p, o] = place(i, tufts);
    // At its edge it takes the lawn's own color, so it melts into the grass.
    const isEdge = draw() < o * 1.1 - 0.2;
    uses.add("carpet", draw, {
      p,
      turn: draw() * ROUND,
      size: 1,
      mark: lerp(1.05, 0.75, o),
      full: lerp(1, 0.65, o),
      row: isEdge ? R.lawn : oneOf([R.leaf, R.blue, R.deep], draw),
      tone: -0.12,
      ...calm(0.8),
    });
  }
  const many = Math.round(flowers / 11);
  for (let i = 0; i < many; i++) {
    const [[px, , pz], o] = place(i, many);
    if (noise(px * 2.6 + k, pz * 2.6) < 0.46) continue;
    uses.add("starry", draw, {
      p: [px, 0.09 * (1.15 - 0.8 * o * o), pz],
      turn: draw() * ROUND,
      mark: lerp(1.15, 0.75, o),
      full: lerp(0.95, 0.5, o),
      row,
      tone: wobble(draw, 0.1) - 0.1,
      ...calm(0.65),
    });
  }
}

/** What comes up by itself: a rounded weed now and then, and blades. */
export function weeds(uses: Uses, draw: Draw, [x, y, z]: Vec3, k = 1): void {
  const s = (0.28 + 0.3 * draw()) * k;
  if (draw() < 0.45) {
    const row = oneOf([R.leaf, R.ivy, R.moss], draw);
    for (let i = 0; i < 7; i++) {
      const h = lerp(-0.1, 0.95, (i + draw()) / 7);
      const a = i * 2.4 + draw();
      const o = Math.sqrt(1 - h * h);
      const d: Vec3 = [Math.cos(a) * o, h, Math.sin(a) * o];
      const far = 0.72 + 0.16 * draw();
      uses.add("tuft", draw, {
        p: [
          x + d[0] * s * 1.1 * far,
          y + s * 0.4 + d[1] * s * far,
          z + d[2] * s * 1.1 * far,
        ],
        turn: facing(d, draw() * 6.28),
        size: Math.max(0.8, s * 2.1),
        mark: 1,
        row,
        into: R.deep,
        share: 0.45 - 0.4 * h,
        tone: -0.1 + 0.07 * h + wobble(draw, 0.14),
      });
    }
  }
  for (let i = 0; i < 3 * k; i++) {
    uses.add("blades", draw, {
      p: [x + wobble(draw, 0.2) * s, y, z + wobble(draw, 0.2) * s],
      turn: draw() * 6.28,
      size: s / 0.45,
    });
  }
}
