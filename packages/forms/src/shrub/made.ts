// The few made things that old shrubs have grown round: a low wall, a gate, a
// bench. Each is worn, and leans as far as care has let it.

import {
  type Vec3,
  add,
  fbm,
  lerp,
  mix,
  oneOf,
  scale,
  smooth,
  dot,
} from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { boxOf } from "../bodies.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import type { Paint } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { layRoundwood } from "../roundwood.ts";
import { Surface } from "../surface.ts";
import { sprig } from "./foot.ts";
import type { Growing } from "./growing.ts";
import { anyWay } from "./strokes.ts";

/** What a maker needs of the plant round it. */
export type Making = Pick<Growing, "planter" | "draw" | "care" | "solids">;

interface Block {
  readonly size: Vec3;
  readonly row: number;
  readonly tone: number;
  readonly rough: number;
  /** Into how many pieces it is cut along its length. */
  readonly cut?: number;
  /** How far weather has taken its edges off. */
  readonly round?: number;
  /** Brings a point of it to where it lies. */
  readonly at: (x: number, y: number, z: number) => Vec3;
}

/** One block or board, a little out of true, darker toward the ground. */
function block(
  { wood }: Paint,
  draw: Draw,
  { size: [w, h, d], row, tone, rough, cut = 3, round = 0, at }: Block,
): void {
  const cuts = round > 0 ? 4 : 2;
  const body = boxOf(w, h, d, cut, cuts, cuts);
  const k = draw() * 40;
  const own = tone + wobble(draw, 0.12);
  const points = Array.from({ length: body.count }, (_, i): Vec3 => {
    const p = body.place(i);
    // Weather takes the edges off a stone first, and its corners most.
    const edge =
      (2 * Math.abs(p[0])) / w +
      (2 * Math.abs(p[1])) / h +
      (2 * Math.abs(p[2])) / d -
      1.35;
    const [x, y, z] = round > 0 ? scale(p, 1 - round * Math.max(0, edge)) : p;
    const e = rough * (fbm(x * 5 + k, z * 5 + y * 6, 2) - 0.5) * 2;
    return at(
      x * (1 - 0.06 * Math.abs(y / h)) + e,
      y + e * 0.7 - 0.05 * h * (x / w) ** 2,
      z + e,
    );
  });
  const tones = points.map(
    ([x, y, z]) =>
      own -
      0.1 * smooth(0.3, 0, y) +
      0.1 * (fbm(x * 4 + k, y * 5 + z * 4, 2) - 0.5),
  );
  wood.add(Surface.of(points, body.index, tones), row);
}

/** Where a thing lies: its middle, and the way its length runs. */
interface Lying {
  readonly x: number;
  readonly z: number;
  readonly a: number;
}

/** Brings a place along, above and across a thing to where it lies. */
const onto =
  ({ x, z, a }: Lying) =>
  (u: number, v: number, w: number): Vec3 => [
    u * Math.cos(a) - w * Math.sin(a) + x,
    v,
    u * Math.sin(a) + w * Math.cos(a) + z,
  ];

/** What stops a walker, at `u` along the thing's own length. */
function stop(
  { solids }: Making,
  lying: Lying,
  u: number,
  radius: number,
  height: number,
): void {
  solids.push({ at: onto(lying)(u, 0, 0), radius, height });
}

const mossy = (bag: Marks, draw: Draw, p: Vec3, n: Vec3, s: number): void =>
  bag.add({
    p,
    n,
    dir: anyWay(draw),
    w: s * lerp(0.7, 1.3, draw()),
    h: s * 0.7,
    mark: oneOf([MARK.blot, MARK.blot3, MARK.birch], draw),
    row: oneOf([R.moss, R.moss, R.lichen], draw),
    tone: -0.27 + 0.08 * dot(n, SUNUP) + wobble(draw, 0.06),
    face: 0,
    lift: 0.01,
    flex: 0,
    seed: 0.5,
  });

export interface Wall extends Lying {
  readonly long: number;
  readonly high: number;
}

const STONES = [R.stone, R.stone, R.stone, R.lichen] as const;

/** A low wall of field stones. Years without care take stones off its top. */
export function wall(g: Making, asked: Wall): void {
  const { planter, draw, care } = g;
  const { leaves, grass } = planter.paint.bags;
  const { x, long, high, a: turn } = asked;
  const put = onto(asked);
  const courses = Math.max(2, Math.round(high / 0.145));
  const each = high / courses;
  const k = draw() * 40;
  // How many courses still stand at `u`. A stone never hangs over a gap, because the wall only loses stones from its top.
  const standing = (u: number): number =>
    courses * (1 - smooth(0.78, 1.02, Math.abs(u) / (long / 2)) * 0.7) -
    (0.7 + care.dry * courses * 0.9) *
      smooth(0.42, 0.66, fbm(u * 1.1 + k, 3, 2));
  for (let u = -long / 2 + 0.2; u < long / 2; u += 0.36) {
    stop(g, asked, u, 0.24, high);
  }
  const stone = (c: number, u: number, l: number): void => {
    const y = (c + 0.5) * each - 0.04;
    const tip = wobble(draw, 0.08);
    const middle = u + l / 2;
    const off = wobble(draw, 0.04);
    block(planter.paint, draw, {
      at: (px, py, pz) => put(px + middle, py + y + tip * px, pz + off),
      size: [
        l * 1.03,
        each * 1.08 + (c > 0 ? 0 : 0.14),
        0.32 * lerp(1, 0.86, c / courses),
      ],
      row: oneOf(STONES, draw),
      tone: -0.17,
      rough: 0.036,
      cut: 6,
      round: 0.13,
    });
    for (let i = 0; i < 9; i++) {
      const isTop = draw() < 0.55;
      const face = isTop || draw() < 0.5 ? 1 : -1;
      const half = 0.165 * lerp(1, 0.9, c / courses);
      const p = put(
        middle + wobble(draw, l),
        y + each * (isTop ? 0.56 : wobble(draw, 0.9)),
        off + (isTop ? wobble(draw, 0.28) : face * half),
      );
      const damp = fbm((u + x) * 2 + k, c * 0.7 + p[1], 2);
      if (damp <= 0.45 + 0.12 * draw()) continue;
      const n = isTop
        ? UP
        : normalized([-face * Math.sin(turn), 0.3, face * Math.cos(turn)]);
      mossy(leaves, draw, p, n, 0.05);
    }
  };
  for (let c = 0; c < courses; c++) {
    for (let u = -long / 2 + (c % 2) * 0.1; u < long / 2 - 0.05;) {
      const l = Math.min(lerp(0.15, 0.36, draw()), long / 2 - u);
      if (c === 0 || standing(u + l / 2) >= c + 0.4) stone(c, u, l);
      u += l;
    }
  }
  // Grass at its foot on both sides.
  for (let i = 0; i < long * 34; i++) {
    const u = wobble(draw, long * 1.03);
    const side = draw() < 0.6 ? 1 : -1;
    const [px, , pz] = put(u, 0, side * lerp(0.18, 0.3, draw()));
    sprig(grass, draw, {
      x: px,
      z: pz,
      long: lerp(0.1, 0.26, draw() * draw()) * (1 + 0.6 * care.wild),
      tone: -0.15,
      dry: 0.3 * care.dry,
    });
  }
}

const GATE = 1.7;

/** A field gate that has dropped off its hinge between two posts. */
export function gate(g: Making, lying: Lying): void {
  const { planter, draw, care } = g;
  const put = onto(lying);
  const drop = lerp(0.12, 0.42, care.lean);
  const back = lerp(0.12, 0.6, care.lean);
  const at = (u: number, v: number, d = 0): Vec3 =>
    put(
      u,
      v * 0.92 * Math.cos(back) + 0.06 - drop * (u / GATE + 0.5) * v,
      d - v * Math.sin(back),
    );
  const beam = (a: Vec3, b: Vec3, wide: number, tone = -0.06): void => {
    const line = [a, add(mix(a, b, 0.5), [0, -0.012, 0]), b];
    const seed = Math.trunc(draw() * 90);
    layRoundwood(planter.paint.wood, {
      line,
      radius: (t) => lerp(wide, wide * 0.9, t),
      row: R.timber,
      tone: tone - 0.07 + wobble(draw, 0.09),
      sides: 5,
      uneven: 0.16,
      seed,
    });
  };
  for (const e of [-1, 1]) {
    const u = e * (GATE / 2 + 0.1);
    stop(g, lying, u, 0.12, 1.2);
    const loose = 0.12 + 0.3 * care.lean;
    const tip: Vec3 = [wobble(draw, loose), 0, wobble(draw, loose)];
    const top = add(put(u, lerp(1.05, 1.25, draw()), 0.05), tip);
    beam(put(u, -0.2, 0.05), top, 0.06, -0.12);
  }
  for (let i = 0; i < 5; i++) {
    if (draw() <= care.dry * 0.35) continue;
    const broken = draw() < care.dry * 0.4 ? GATE * 0.4 * draw() : 0;
    const y = 0.14 + i * 0.2;
    beam(at(-GATE / 2, y), at(GATE / 2 - broken, y), 0.024);
  }
  for (const u of [-GATE / 2, GATE / 2]) {
    beam(at(u, 0.02, 0.03), at(u, 1.02, 0.03), 0.03);
  }
  beam(at(-GATE / 2, 0.1, 0.04), at(GATE / 2, 0.94, 0.04), 0.022);
}

/** A plank bench with its back to the leaves. */
export function bench(
  g: Making,
  { long, ...lying }: Lying & { readonly long: number },
): void {
  const { planter, draw, care } = g;
  const { paint } = planter;
  const put = onto(lying);
  const tilt = wobble(draw, 0.05 + 0.22 * care.lean);
  const at = (u: number, v: number, d: number): Vec3 => put(u, v + tilt * u, d);
  const hasBack = care.dry < 0.6;
  const board = { row: R.timber } as const;
  for (const e of [-1, 1]) {
    stop(g, lying, e * long * 0.3, 0.28, 0.5);
    block(paint, draw, {
      ...board,
      at: (x, y, z) => at(x + e * long * 0.38, y + 0.17, z),
      size: [0.08, 0.5, 0.3],
      tone: -0.18,
      rough: 0.01,
    });
    if (!hasBack) continue;
    block(paint, draw, {
      ...board,
      at: (x, y, z) => at(x + e * long * 0.38, y + 0.62, z - 0.17 - y * 0.18),
      size: [0.05, 0.5, 0.04],
      tone: -0.12,
      rough: 0.008,
    });
  }
  for (const d of [0.09, -0.07]) {
    block(paint, draw, {
      ...board,
      at: (x, y, z) => at(x, y + 0.43, z + d),
      size: [long, 0.045, 0.145],
      tone: 0,
      rough: 0.012,
      cut: 6,
    });
  }
  for (const v of hasBack ? [0.62, 0.79] : []) {
    block(paint, draw, {
      ...board,
      at: (x, y, z) => at(x, y + v, z - 0.17 - (v - 0.62) * 0.18),
      size: [long, 0.11, 0.03],
      tone: -0.02,
      rough: 0.012,
      cut: 6,
    });
  }
  for (let i = 0; i < 14 * care.wild; i++) {
    const p = at(wobble(draw, long), 0.465, wobble(draw, 0.26));
    mossy(paint.bags.leaves, draw, p, UP, 0.035);
  }
}
