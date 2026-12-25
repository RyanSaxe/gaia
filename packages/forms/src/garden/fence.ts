// Fences that follow the ground: pickets, rough rails or woven hazel.

import {
  type Vec3,
  add,
  along,
  cross,
  fbm,
  lerp,
  mix,
  noise,
  scale,
  sub,
} from "@gaia/numbers";
import { UP, gapOf, wobble } from "../beds/chance.ts";
import { R } from "../paint/light.ts";
import { normalized } from "../paint/turns.ts";
import type { Surface } from "../surface.ts";
import { ROUND } from "../shrub/strokes.ts";
import { facets } from "./surfaces.ts";
import { type Rod, board, rod, rough } from "./timber.ts";
import { wilds } from "./wilds.ts";
import { type Spot, type Yard, spaced, tangent, turf, wildAt } from "./yard.ts";

export interface Fence {
  readonly of: "picket" | "rail" | "wattle";
  readonly points: readonly Spot[];
  /** Whether it stands between the house and the way, where most are lower. */
  readonly front: boolean;
  readonly seed: number;
}

/** What the years do to a fence: how white its paint still is, how far its posts lean and the share of it that is lost. */
const YEARS = [
  { paint: -0.03, lean: 0.015, lost: 0 },
  { paint: -0.06, lean: 0.03, lost: 0 },
  { paint: -0.14, lean: 0.22, lost: 0.17 },
  { paint: -0.2, lean: 0.36, lost: 0.38 },
  { paint: -0.24, lean: 0.46, lost: 0.6 },
] as const;

/** The ramp and value of pickets and of the gate between them. One pot of paint does for both. */
export function picketPaint({ seed, age }: Yard): {
  readonly row: number;
  readonly tone: number;
} {
  const isWhite = noise(seed * 0.71, 4) > 0.35;
  if (isWhite) return { row: R.white, tone: YEARS[age].paint };
  return { row: R.timber, tone: 0.02 };
}

/** What differs between the sorts: how far apart its posts stand, how high they are in front of a house and elsewhere, and the turf at each post. */
const SORTS = {
  picket: { gap: 1.8, front: 0.82, tall: 1, sprigs: 8, wide: 0.24 },
  rail: { gap: 2.2, front: 1, tall: 1, sprigs: 8, wide: 0.24 },
  wattle: { gap: 0.55, front: 0.7, tall: 0.95, sprigs: 5, wide: 0.34 },
} as const;

interface Post {
  readonly foot: Vec3;
  /** The way it leans, and the way the fence runs there. */
  readonly up: Vec3;
  readonly on: Vec3;
}

/** A fence while it is painted. */
interface Run extends Pick<Fence, "of"> {
  readonly yard: Yard;
  readonly tall: number;
  readonly row: number;
  readonly tone: number;
  readonly lean: number;
  readonly lost: number;
}

/** A stretch between two posts. */
interface Stretch {
  /** A place a share `q` of the way along it, `y` up the posts and `off` to its front. */
  readonly at: (q: number, y: number, off?: number) => Vec3;
  /** Its number, and how long it is. */
  readonly i: number;
  readonly long: number;
  readonly on: Vec3;
}

function postsOf(
  { yard: { draw, height }, lean }: Run,
  spots: readonly Spot[],
  seed: number,
): readonly Post[] {
  return spots.map(([x, z], i) => {
    const k = lean * (fbm(i * 0.4 + (seed % 50), 2, 2) - 0.5) * 4;
    const [tx, tz] = tangent(spots, i);
    const up = normalized([
      -tz * k + wobble(draw, lean * 0.6),
      1,
      tx * k + wobble(draw, lean * 0.6),
    ]);
    return { foot: [x, height(x, z), z], up, on: [tx, 0, tz] };
  });
}

function postOf(
  { yard, of, tall, row, tone }: Run,
  { foot, up, on }: Post,
): void {
  const { firm, draw, detail } = yard;
  const { paint } = firm;
  const h = tall * lerp(1.04, 1.2, draw());
  if (of === "picket") {
    const [from, to] = [along(foot, up, -0.25), along(foot, up, h)];
    const size = { wide: 0.085, thick: 0.085 };
    board(firm, { from, to, ...size, across: on, row, tone: tone - 0.03 });
    return;
  }
  const from = along(foot, up, -0.2);
  if (of === "rail") {
    const to = along(foot, up, h * 0.94);
    const own = -0.03 + wobble(draw, 0.06);
    rough(paint, draw, { from, to, thick: 0.058, tone: own, n: 13, bow: 0.02 });
    return;
  }
  const bent = (p: Vec3, k: number): Vec3 =>
    add(p, [wobble(draw, k), 0, wobble(draw, k)]);
  const middle = bent(along(foot, up, h * 0.5), 0.03);
  const end = bent(along(foot, up, h * lerp(0.92, 1.1, draw())), 0.05);
  rod(paint, draw, {
    line: [from, middle, end],
    thick: lerp(0.022, 0.032, draw()),
    row: R.bark,
    tone: wobble(draw, 0.1),
    sides: 5,
    grain: detail > 0 ? 0 : 5,
  });
}

function stretchOf({ height }: Yard, a: Post, b: Post, i: number): Stretch {
  const at = (q: number, y: number, off = 0): Vec3 => {
    const foot = mix(a.foot, b.foot, q);
    const ground = height(
      lerp(a.foot[0], b.foot[0], q),
      lerp(a.foot[2], b.foot[2], q),
    );
    const up = along(foot, mix(a.up, b.up, q), y);
    return add(up, [
      -b.on[2] * off,
      ground - lerp(a.foot[1], b.foot[1], q),
      b.on[0] * off,
    ]);
  };
  return { at, i, long: gapOf(a.foot, b.foot), on: b.on };
}

/** Two rails, some of them with one end in the grass. */
function rails({ yard, lost }: Run, { at }: Stretch): void {
  const { firm, draw } = yard;
  for (const y of [0.4, 0.8]) {
    if (draw() < lost) {
      if (draw() >= 0.6) continue;
      const [from, to] = [at(0, y), at(0.95, 0.06, 0.2)];
      rough(firm.paint, draw, { from, to, thick: 0.034, tone: -0.02 });
      continue;
    }
    const from = at(-0.05, y + wobble(draw, 0.09), 0.05);
    const to = at(1.05, y + wobble(draw, 0.09), 0.05);
    const tone = wobble(draw, 0.08);
    rough(firm.paint, draw, { from, to, thick: 0.036, tone });
  }
}

/** Thin rods of uneven width, packed close and woven before and behind the stakes. */
function woven({ yard, tall, lost }: Run, stretch: Stretch): void {
  const { firm, draw, detail } = yard;
  if (draw() < lost * 0.8) return;
  const step = detail > 1 ? 0.186 : 0.046;
  const high = Math.round((tall / step) * (draw() < lost ? 0.5 : 1));
  const top = high - (draw() < 0.3 ? 1 : 0);
  for (let c = 0; c < top; c++) {
    rod(firm.paint, draw, wovenRod(yard, stretch, c, step));
  }
}

function wovenRod(
  { draw, detail }: Yard,
  { at, i }: Stretch,
  c: number,
  step: number,
): Rod {
  const isFar = detail > 1;
  const y = 0.05 + c * step + wobble(draw, 0.012);
  const e = (i + c) % 2 === 0 ? -0.032 : 0.032;
  // Here and there one ends loose, past the stake it was tucked behind.
  const isLoose = !isFar && draw() < 0.09;
  const thick = isFar ? 0.05 : lerp(0.012, 0.024, draw() ** 1.4);
  const line = [
    at(-0.05, y),
    at(0.5, y + wobble(draw, 0.024), e * 1.4),
    isLoose
      ? at(1.22, y + lerp(0.01, 0.06, draw()), -e * 1.6)
      : at(1.05, y + wobble(draw, 0.016)),
  ];
  return {
    line,
    thick,
    row: draw() < 0.34 ? R.timber : R.bark,
    tone: wobble(draw, 0.15) - 0.05 - 0.1 * Math.exp(-c * 0.5),
    grain: detail === 0 && draw() < 0.5 ? 1 : 0,
  };
}

/** Half the width of a picket. */
const PICKET = 0.039;

/** The point of a picket that ends at `e` and runs along `d`. */
function pointed(e: Vec3, d: Vec3, on: Vec3): Surface {
  const x = scale(cross(on, d), 0.01);
  const side = (k: number): Vec3 => along(e, on, k);
  const tip = along(e, d, 0.05);
  const corners = [
    add(side(-PICKET), x),
    add(side(PICKET), x),
    tip,
    sub(side(PICKET), x),
    sub(side(-PICKET), x),
    tip,
  ];
  return facets(corners);
}

/** Two rails with pickets on them. From far off two pickets are one. */
function pickets(run: Run, { at, long, on }: Stretch): void {
  const { yard, tall, row, tone, lean, lost } = run;
  const { firm, draw, detail } = yard;
  for (const y of [0.24, 0.62]) {
    if (draw() <= lost * 0.5) continue;
    const [from, to] = [0, 1].map((q) => at(q, (y * tall) / 0.82, 0.03)) as [
      Vec3,
      Vec3,
    ];
    const size = { wide: 0.07, thick: 0.03 };
    board(firm, { from, to, ...size, across: UP, row, tone: tone - 0.08 });
  }
  const isFar = detail > 1;
  const many = Math.round(long / (isFar ? 0.31 : 0.155));
  for (let j = 0; j < many; j++) {
    if (draw() < lost) continue;
    const q = (j + 0.5) / many;
    const y =
      tall * (0.95 + 0.04 * Math.sin((q * ROUND) / 2)) + wobble(draw, 0.075);
    const s = wobble(draw, 0.07 + lean * 0.5);
    const from = at(q, 0.05, 0.062);
    const to = along(at(q, y, 0.062), on, s);
    const own = tone + wobble(draw, 0.05);
    board(firm, {
      from,
      to,
      wide: isFar ? 0.156 : 0.078,
      thick: 0.02,
      across: on,
      row,
      tone: own,
      isPlain: isFar,
    });
    if (isFar) continue;
    const tip = pointed(to, normalized(sub(to, from)), on);
    firm.paint.wood.add(tip, row, own);
  }
}

const FILLED = { picket: pickets, rail: rails, wattle: woven } as const;

export function fence(yard: Yard, { of, points, front, seed }: Fence): void {
  const { draw, age } = yard;
  const wild = wildAt(age);
  const sort = SORTS[of];
  const { lean, lost } = YEARS[age];
  const run = {
    yard,
    of,
    tall: front ? sort.front : sort.tall,
    ...picketPaint(yard),
    lean,
    lost,
  };
  const posts = postsOf(run, spaced(points, sort.gap), seed);
  for (const [i, post] of posts.entries()) {
    postOf(run, post);
    const [x, , z] = post.foot;
    const { sprigs: n, wide } = sort;
    turf(yard, { x, z, n, wide, tall: 0.17, wild });
    const before = posts[i - 1];
    if (before !== undefined) {
      FILLED[of](run, stretchOf(yard, before, post, i));
    }
  }
  if (wild <= 0.4) return;
  for (let i = 1; i < posts.length; i++) {
    if (draw() >= (of === "wattle" ? 0.1 : 0.4) * wild) continue;
    const [a, b] = [posts[i - 1] as Post, posts[i] as Post];
    const [x, , z] = mix(a.foot, b.foot, draw());
    wilds(yard, x + wobble(draw, 0.5), z + wobble(draw, 0.5), 1.1);
  }
}
