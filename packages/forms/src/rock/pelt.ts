// Moss is a company of soft cushions, each lit on the side of the sun and deep
// where it meets the next. They are laid in small round touches of close value, so
// the border is a row of round lobes. Where the cushions lie level, grass and small
// flowers stand between them.

import {
  type Stream,
  TAU,
  type Vec3,
  add,
  along,
  clamp,
  dot,
  length,
  lerp,
  noise,
  onto,
  scale,
  smooth,
  speckle,
  sub,
  unit,
  oneOf,
} from "@gaia/numbers";
import { R, SUN } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { TINT } from "../paint/paint.ts";
import { anyWay, levelAt, wobble } from "./chances.ts";
import { MOSS } from "./moss.ts";
import { type Place, type Skin, onSkin } from "./skin.ts";
import {
  type Canvas,
  type Dab,
  type Look,
  companies,
  dab,
  layFlat,
  spread,
} from "../paint/touches.ts";
import { within } from "./within.ts";
import { beyond, valued } from "./worn.ts";

const SOFT = [
  MARK.clump,
  MARK.dots,
  MARK.blot,
  MARK.clump,
  MARK.birch,
] as const;

/** One cushion: high and light in its heart and toward the sun, deep at the rim where it meets the next. */
const CUSHION: Look = {
  key: "rock/moss cushion",
  count: 32,
  variants: 24,
  bag: "grass",
  paintIt: (marks, draw, ao) => {
    for (const [x, z] of spread(32, draw)) {
      const high = 1 - x * x - z * z;
      const a = draw() * TAU;
      const w = lerp(0.72, 1.28, draw());
      marks.add({
        p: [x, 0.3 * (high - 0.5), z],
        n: [0, 1, 0],
        dir: levelAt(a),
        w,
        h: w * lerp(0.65, 0.95, draw()),
        mark: oneOf(SOFT, draw),
        row: TINT,
        tone: 0.14 * (high - 0.5) + 0.07 * x + (draw() - 0.5) * 0.03,
        ao,
        face: 0.1,
        lift: 0.006,
        seed: 0.5,
      });
    }
  },
};

/** The heart of the cushion that belongs to a whole-number place. */
const heartOf = (x: number, y: number, z: number): Vec3 => [
  x + 0.15 + 0.7 * speckle(x * 3 + y * 131, z * 7 + 1),
  y + 0.15 + 0.7 * speckle(x * 5 + z * 89, y * 11 + 2),
  z + 0.15 + 0.7 * speckle(y * 13 + x * 53, z * 3 + 3),
];

/** Where a point lies in its cushion of moss: how far from the heart of the nearest one, 0 to about 1, and the way out from it. */
function cushionAt(
  p: Vec3,
  wide: number,
  o: number,
): { readonly d: number; readonly way: Vec3 } {
  const q: Vec3 = [p[0] / wide + o, p[1] / wide + o, p[2] / wide + o];
  const [cx, cy, cz] = q.map(Math.floor) as [number, number, number];
  let d = 9;
  let way: Vec3 = [0, 1, 0];
  for (let i = -1; i < 2; i++) {
    for (let j = -1; j < 2; j++) {
      for (let k = -1; k < 2; k++) {
        const by = sub(q, heartOf(cx + i, cy + j, cz + k));
        const far = length(by);
        if (far >= d) continue;
        d = far;
        way = by;
      }
    }
  }
  return { d, way };
}

interface Pelt {
  readonly rand: Stream;
  /** The most touches it may take. */
  readonly most: number;
  /** The size of a touch, in meters. */
  readonly size: number;
  /** The share of its level ground where blades stand. */
  readonly blades: number;
  /** The ramp of the flowers among them. */
  readonly bloom?: number;
}

/** Blades between the cushions, and now and then a flower. */
function bladesAt(
  { paint }: Canvas,
  { p, n, less }: Place,
  { rand, size, bloom }: Pelt,
): void {
  const { grass, bloom: flowers } = paint.bags;
  const h = size * rand.range(1.2, 2.4);
  const value = MOSS.sun + less + 0.08 + wobble(rand, 0.05);
  dab(grass, {
    p: along(p, [0, 1, 0], h * 0.7),
    n,
    dir: [0, 0, 0],
    w: h * 0.7,
    h,
    mark: MARK.tuft,
    row: R.lawn,
    ...valued([0, 1, 0], value, MOSS.shade + less * 0.6 + 0.04),
    face: 1,
    seed: rand.next(),
    flex: 0.008,
  });
  if (bloom === undefined || rand.next() >= 0.3) return;
  dab(flowers, {
    p: along(p, [0, 1, 0], h * rand.range(1, 1.6)),
    n: unit(add([0, 1, 0], anyWay(rand, 0.5))),
    dir: anyWay(rand),
    w: 0.015,
    h: 0.014,
    mark: MARK.petal,
    row: bloom,
    tone: -0.02 + wobble(rand, 0.1),
    face: 0.6,
    lift: 0.02,
    seed: 0.5,
  });
}

/** What a stone's moss is laid out by. */
interface Bed {
  readonly out: (p: Vec3) => number;
  readonly o: number;
  /** How much smaller its touches are on a small stone. */
  readonly little: number;
  /** Meters from one cushion to the next. */
  readonly wide: number;
}

/** One touch of a cushion, or nothing where it would hang in the air past an edge. */
function touchAt(
  { p, n, moss, less }: Place,
  row: number,
  { rand, size }: Pelt,
  { out, o, little, wide }: Bed,
): Dab | undefined {
  const isEdge = moss < 0.05;
  const { d, way } = cushionAt(p, wide, o);
  const high = clamp(1 - d * d * 1.5);
  const s = size * little * rand.range(0.75, 1.35) * (isEdge ? 0.85 : 1);
  const lit = dot(way, SUN);
  const up = unit(add(n, scale(way, 0.35)));
  const form =
    less -
    0.05 +
    0.15 * high +
    0.2 * clamp(lit, -0.6, 0.6) -
    (isEdge ? 0.04 * smooth(0.6, 0.2, n[1]) : 0) +
    wobble(rand, 0.025);
  const dir = unit(onto(anyWay(rand), up));
  const most = Math.max(out(along(p, dir, s)), out(along(p, dir, -s)));
  if (most > Math.max(0, out(p)) + 0.015 + 0.2 * s) return undefined;
  return {
    p,
    n: up,
    rise: scale(n, wide * 0.16 * high + s * 0.12),
    dir,
    w: s,
    h: s * rand.range(0.65, 0.95),
    mark: rand.pick(SOFT),
    row,
    ...valued(up, MOSS.sun + form, MOSS.shade + form * 0.6),
    face: 0.1,
    lift: 0.006,
    seed: 0.5,
  };
}

/** Whether no moss can lie at a place. */
const isBare = ({ n, moss, open }: Place): boolean =>
  moss < -0.035 || open < 0.12 || n[1] < -0.2;

/** Whether moss lies thick and level enough for blades. */
const isLawn = ({ n, moss }: Place): boolean =>
  smooth(0.6, 0.85, n[1]) > 0.5 && moss > 0.08;

export function pelt(canvas: Canvas, sk: Skin, how: Pelt): void {
  const { rand, most, size, blades } = how;
  if (most < 8 || sk.mossy === 0) return;
  const little = Math.min(1, 0.5 + 1.1 * sk.of.r);
  const bed: Bed = {
    out: beyond(sk.of),
    o: (sk.of.s.key * 7) % 50,
    little,
    wide: size * little * 5.5,
  };
  const { o } = bed;
  /** Each touch, and the way the ground under it faces. */
  const laid = new Map<Dab, Vec3>();
  let left = most;
  onSkin(
    sk,
    Math.min(9000, (1.15 * most) / sk.mossy),
    () => rand.next(),
    (place) => {
      const { p, n, moss } = place;
      const k = rand.next();
      if (isBare(place) || (moss >= 0.05 && rand.next() < 0.25)) return;
      if (left-- < 1) return;
      const drift =
        noise(p[0] * 1.6 + o, p[2] * 1.6 + p[1]) + wobble(rand, 0.25);
      if (isLawn(place) && k > 1 - blades) {
        const isMeadow = noise(p[0] * 2.6 + o, p[2] * 2.6) >= 0.5;
        if (isMeadow) bladesAt(canvas, place, how);
        return;
      }
      const row = drift > 0.52 ? R.lawn : R.moss;
      const touch = touchAt(place, row, how, bed);
      if (touch !== undefined) laid.set(touch, n);
    },
  );
  const reach = clamp(
    Math.sqrt((16 * sk.mossy) / Math.max(1, laid.size)),
    4.6 * size * little,
    9 * size * little,
  );
  const gathered = companies(
    [...laid.keys()],
    reach,
    (d) => laid.get(d) as Vec3,
  );
  const single = layFlat(canvas, gathered, CUSHION, {
    rand: rand.fork("cushions"),
    least: 3,
    fits: within(bed.out, 0.015),
  });
  for (const d of single) dab(canvas.paint.bags.grass, d);
}
