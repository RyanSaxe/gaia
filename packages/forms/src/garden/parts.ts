// What repeats in every yard, painted once: the leaves of a hedge, blades of
// turf, the grain of a board and stones laid in a course.

import {
  type Vec3,
  add,
  along,
  cross,
  dot,
  lerp,
  mix,
  scale,
  sub,
  totalOf,
} from "@gaia/numbers";
import { type Draw, UP, gapOf, wobble } from "../beds/chance.ts";
import { R } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import { type PaintsPart, TINT } from "../paint/paint.ts";
import {
  type Canvas,
  type Dab,
  type Look,
  companies,
  dab,
  layFlat,
  spread,
} from "../paint/touches.ts";
import { type Turn, normalized } from "../paint/turns.ts";
import { LAWN } from "../shrub/foot.ts";
import { ROUND, anyWay } from "../shrub/strokes.ts";
import { Matrix4, Quaternion, Vector3 } from "../three.ts";

/** How many different parts there are of each. */
const VARIANTS = 96;

const SPRAY = 20;
/** Leaves of a hedge. A quiet shade of them lies under, then single leaves in two close greens. */
const HEDGE: Look = {
  key: "yard/hedge leaves",
  count: SPRAY,
  variants: 25,
  bag: "leaves",
  paintIt: (marks, draw, ao) => {
    for (const [x, z] of spread(SPRAY, draw)) {
      const layer = draw();
      const s = lerp(0.72, 1.12, draw());
      const leaf = {
        n: UP,
        dir: anyWay(draw),
        row: TINT,
        ao,
        face: 0.7,
        seed: 0.5,
      };
      if (layer < 0.34) {
        marks.add({
          ...leaf,
          p: [x, -0.1, z],
          w: s * 1.3,
          h: s * 1.15,
          mark: MARK.birch,
          tone: -0.034,
          flex: 0.004,
        });
        continue;
      }
      marks.add({
        ...leaf,
        p: [x, 0.22 * (draw() - 0.3), z],
        w: s,
        h: s * 0.86,
        mark: layer < 0.82 ? MARK.leaves : MARK.birch,
        tone: (layer < 0.6 ? 0.006 : 0.041) + wobble(draw, 0.025),
        lift: 0.004,
        flex: 0.008,
      });
    }
  },
};

/** A leaf of a hedge, and the way the hedge faces where it lies. */
export interface HedgeLeaf {
  readonly dab: Dab;
  readonly out: Vec3;
}

/** Numbers by their place in a sine wave, as the leaves of hedges are drawn. */
function wavesFrom(seed: number): Draw {
  let i = seed % 997;
  return () => {
    i++;
    const v = Math.sin(i * 127.1 + seed * 0.013) * 43758.5453;
    return v - Math.floor(v);
  };
}

/** Lays the leaves of a hedge. `half` is half the size of one. */
export function leafage(
  canvas: Canvas,
  leaves: readonly HedgeLeaf[],
  half: number,
  seed: number,
): void {
  const draw = wavesFrom(seed);
  const faces = new Map(leaves.map((leaf) => [leaf.dab, leaf.out]));
  const near = companies(
    [...faces.keys()],
    2.9 * half,
    (d) => faces.get(d) as Vec3,
  );
  const rand = {
    next: draw,
    range: (low: number, high: number): number => lerp(low, high, draw()),
  };
  const left = layFlat(canvas, near, HEDGE, { rand, least: 3, isCalm: true });
  for (const d of left) dab(canvas.paint.bags.leaves, d);
}

/** Turf: four sprigs of three blades, a meter tall. */
function clump(marks: Marks, draw: Draw): void {
  for (const [x, z] of spread(4, draw)) {
    const long = lerp(0.6, 1.2, draw());
    for (let i = 0; i < 3; i++) {
      const a = draw() * ROUND;
      const k = 0.6 * draw();
      const l = long * lerp(0.6, 1.25, draw());
      const way: Vec3 = [Math.cos(a) * k, 0.95, Math.sin(a) * k];
      marks.add({
        p: [
          x + wobble(draw, 0.25) + way[0] * l * 0.45,
          l * 0.4,
          z + wobble(draw, 0.25) + way[2] * l * 0.45,
        ],
        n: UP,
        dir: way,
        w: l * 0.56,
        h: Math.min(0.06, l * 0.12),
        mark: MARK.streak,
        row: TINT,
        tone: LAWN + wobble(draw, 0.04),
        face: 0.9,
        flex: l * 0.016,
        seed: draw(),
      });
    }
  }
}

export interface Blades {
  /** Up to four sprigs, and how far from the middle they stand. */
  readonly sprigs: number;
  readonly wide: number;
  readonly tall: number;
  /** The share gone to straw. */
  readonly dry: number;
}

/** A clump of turf. */
export function blades(
  { paint, unlike }: Canvas,
  draw: Draw,
  p: Vec3,
  { sprigs, wide, tall, dry }: Blades,
): void {
  // A share turns the same blades of a part every time, so a small one is given to a few clumps and not to one blade of each.
  const share = Math.max(dry, 2 / 12);
  const isStraw = draw() < dry / share;
  const variant = unlike.pick("turf", p, 0.4, VARIANTS, draw);
  paint.part("yard/turf", variant, clump, {
    bag: "grass",
    p: add(p, [0, -0.015, 0]),
    turn: draw() * ROUND,
    size: Math.min(1.25 * tall, Math.max(0.8 * tall, wide * 1.2)),
    mark: tall,
    full: sprigs / 4,
    row: R.lawn,
    ...(isStraw ? { into: R.wild, share } : {}),
  });
}

const STREAKS = 16;
/** How long a part of grain is, in widths of its board. */
const LONG = 10;

/** Dry strokes along a board one meter wide. */
function streaks(marks: Marks, draw: Draw): void {
  // Two draws go by, as if the strokes were spread over a disc.
  draw();
  draw();
  for (let i = 0; i < STREAKS; i++) {
    marks.add({
      p: [((i + draw()) / STREAKS - 0.5) * LONG, 0, wobble(draw, 0.82)],
      n: UP,
      dir: [1, 0, 0],
      w: lerp(0.55, 1.7, draw()),
      h: lerp(0.06, 0.16, draw()),
      mark: MARK.streak,
      row: TINT,
      tone: lerp(-0.17, 0.06, draw()),
      face: 0,
      lift: 0.005,
      seed: draw(),
    });
  }
}

/** The turn that brings the three axes of a part to these ways. */
function turnTo(x: Vec3, y: Vec3, z: Vec3): Turn {
  const [a, b, c] = [x, y, z].map((v) => new Vector3(...v)) as [
    Vector3,
    Vector3,
    Vector3,
  ];
  const basis = new Matrix4().makeBasis(a, b, c);
  const q = new Quaternion().setFromRotationMatrix(basis);
  return [q.x, q.y, q.z, q.w];
}

export interface Grain {
  readonly from: Vec3;
  readonly to: Vec3;
  /** The way the board faces, and how wide it is. */
  readonly n: Vec3;
  readonly wide: number;
  /** About how many strokes it gets. */
  readonly many: number;
  readonly row: number;
  readonly tone: number;
}

/** The grain along one side of a board. */
export function grain(
  { paint, unlike }: Canvas,
  draw: Draw,
  { from, to, n, wide, many, row, tone }: Grain,
): void {
  if (many === 0) return;
  const long = gapOf(to, from);
  const way = scale(sub(to, from), 1 / long);
  const runs = Math.max(1, Math.round(long / (wide * LONG)));
  const step = long / runs;
  const turn = turnTo(way, n, cross(way, n));
  for (let i = 0; i < runs; i++) {
    const p = along(from, way, (i + 0.5) * step);
    const variant = unlike.pick("grain", p, 0.3, VARIANTS, draw);
    paint.part("yard/grain", variant, streaks, {
      bag: "solids",
      p,
      turn,
      size: step / LONG,
      mark: 0.1,
      full: Math.min(1, many / runs / STREAKS),
      row,
      tone,
    });
  }
}

/** How high a course of a wall is, in meters. */
export const COURSE = 0.16;
/** How long a part of a course is, and the shortest run of stones that makes one. */
const HALF = 0.55;
const SHORTEST = 0.46;

/** Two to four field stones that fill half a meter of a course, and the shade and grain that draw them. y is up the wall and z is out of it. */
const stones: PaintsPart = (marks, draw) => {
  const cuts = [0];
  while ((cuts.at(-1) as number) < 0.45) {
    const half =
      draw() < 0.3 ? lerp(0.05, 0.09, draw()) : lerp(0.1, 0.2, draw());
    cuts.push((cuts.at(-1) as number) + 2 * half + 0.012);
  }
  const whole = (cuts.at(-1) as number) / HALF;
  for (const [i, end] of cuts.slice(1).entries()) {
    const from = cuts[i] as number;
    const long = (end - from) / whole / 2;
    const x = (from + end) / whole / 2 - HALF / 2;
    const up = wobble(draw, 0.025);
    const dir: Vec3 = [1, wobble(draw, 0.06), 0];
    const tone = wobble(draw, 0.07) + wobble(draw, 0.05);
    const lay = (
      [dx, dy]: readonly [number, number],
      [w, h]: readonly [number, number],
      way: Vec3,
      [mark, row, value]: readonly [number, number, number],
      lift: number,
    ): void =>
      marks.add({
        p: [x + dx, up + dy, 0],
        n: [0, 0, 1],
        dir: way,
        w,
        h,
        mark,
        row,
        tone: value,
        face: 0,
        lift,
        seed: draw(),
      });
    const high = COURSE * lerp(1.05, 1.35, draw());
    const row = draw() < 0.12 ? R.lichen : R.stone;
    lay([0, 0], [long, high], dir, [MARK.flat, row, tone], 0.01);
    const line = (value: number): [number, number, number] => [
      MARK.streak,
      R.stone,
      tone + value,
    ];
    if (draw() < 0.8) {
      lay([0, -COURSE / 2], [long * 1.05, 0.024], dir, line(-0.17), 0.016);
    }
    if (draw() < 0.65) {
      lay([long * 0.98, 0], [COURSE * 0.5, 0.02], UP, line(-0.15), 0.016);
    }
    if (draw() < 0.3) {
      lay([0, COURSE * 0.3], [long * 0.7, 0.02], [1, 0, 0], line(0.07), 0.014);
    }
  }
};

/** One stone of a course: its middle, the way it faces, the way the course runs and half its length. */
export interface CourseStone {
  readonly p: Vec3;
  readonly n: Vec3;
  readonly dir: Vec3;
  readonly l: number;
  readonly tone: number;
}

/** The stones from `i` on that lie close and fill one part, and how long they are together. */
function runFrom<T extends CourseStone>(
  of: readonly T[],
  i: number,
): readonly [run: readonly T[], long: number] {
  const isApart = (a: T, b: T): boolean => gapOf(b.p, a.p) >= b.l + a.l + 0.06;
  let long = 0;
  let j = i;
  while (j < of.length && long < SHORTEST) {
    const stone = of[j] as T;
    if (j > i && isApart(of[j - 1] as T, stone)) break;
    long += 2 * stone.l + 0.012;
    j++;
  }
  return [of.slice(i, j), long];
}

/** Whether a stone stands off the straight line of its run. */
function isBent({ p, n }: CourseStone, a: Vec3, way: Vec3): boolean {
  const o = sub(p, a);
  return Math.abs(dot(along(o, way, -dot(o, way)), n)) > 0.008;
}

/** Lays the stones of one course from end to end, half a meter to a part where the wall runs straight. Gives back those that must be drawn alone. */
export function course<T extends CourseStone>(
  { paint, unlike }: Canvas,
  draw: Draw,
  of: readonly T[],
): T[] {
  const alone: T[] = [];
  for (let i = 0; i < of.length;) {
    const [stretch, long] = runFrom(of, i);
    const [first, last] = [stretch[0] as T, stretch.at(-1) as T];
    const a = first.p;
    const onward = normalized(sub(last.p, a));
    const isStraight =
      stretch.length > 1 &&
      long >= SHORTEST &&
      !stretch.some((stone) => isBent(stone, a, onward));
    if (!isStraight) {
      alone.push(first);
      i++;
      continue;
    }
    const middle = along(
      along(mix(a, last.p, 0.5), first.dir, (last.l - first.l) / 2),
      first.n,
      0.006,
    );
    const facing = stretch.reduce<Vec3>((sum, s) => add(sum, s.n), [0, 0, 0]);
    const n = normalized(along(facing, onward, -dot(facing, onward)));
    // The shade under a stone lies under it on both sides of the wall.
    const way = cross(n, onward)[1] < 0 ? scale(onward, -1) : onward;
    const variant = unlike.pick("course", middle, 0.7, VARIANTS, draw);
    paint.part("yard/course", variant, stones, {
      bag: "solids",
      p: middle,
      turn: turnTo(way, cross(n, way), n),
      size: long / HALF,
      mark: Math.min(1.12, Math.max(0.94, long / HALF)),
      tone: totalOf(stretch.map((s) => s.tone)) / stretch.length,
    });
    i += stretch.length;
  }
  return alone;
}
