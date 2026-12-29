// A vegetable bed: ridges of earth between boards, and four rows of one sort
// beside another. When nobody comes, grass and a few cabbages are left.

import {
  type Vec3,
  add,
  along,
  drawsFrom,
  lerp,
  noise,
  oneOf,
} from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { FINE } from "../paint/masses.ts";
import { normalized } from "../paint/turns.ts";
import { blossom } from "../shrub/blossom.ts";
import { hay } from "../shrub/low.ts";
import { gridOf } from "../surface.ts";
import { ROUND } from "../shrub/strokes.ts";
import { board, pole } from "./timber.ts";
import { MIDDLE, type Site, type Yard, standIn } from "./yard.ts";

/** How long and how deep a bed is. */
const W = 3;
const D = 2.1;

/** A bed while it is painted. */
interface Bed {
  readonly site: Site;
  readonly draw: Draw;
}

/** Deeply grounded ridges of rich garden soil extending down to -0.36 m so beds never hover on slopes. */
function earthOf({ site }: Bed): void {
  const body = gridOf(
    (a, b) => {
      const [u, v] = [(a - 0.5) * W, (b - 0.5) * D];
      const inward = Math.min(1, 9 * Math.min(a, 1 - a, b, 1 - b));
      const ridge =
        0.12 +
        0.055 * Math.sin((b * 4 - 0.25) * ROUND) +
        0.03 * noise(u * 4, v * 4);
      return [u, lerp(-0.36, ridge, inward), v];
    },
    18,
    26,
  );
  const tone = Array.from(
    { length: body.count },
    (_, i) => -0.2 + 0.05 * noise(i * 0.7, 3),
  );
  site.paint.washes.push({
    mesh: body,
    tone,
    row: R.soil,
    patch: 0.4,
    rough: 0.2,
    shift: -0.06,
  });
}

/** A place on the frame of recessed timber/stone border curbing. */
const at = (u: number, v: number): Vec3 => [u, -0.06, v];

function edged({ site }: Bed): void {
  // Sub-grade dry-stone retaining plinth so rectangular vegetable beds never hover on sloped yards.
  site.paint.built.box([0, -0.48, 0], [W + 0.1, 1.0, D + 0.1], R.stone, -0.18);
  const size = { wide: 0.36, thick: 0.065, across: UP, row: R.timber };
  for (const e of [-1, 1]) {
    const v = (e * D) / 2;
    const u = (e * W) / 2;
    board(site, { from: at(-W / 2, v), to: at(W / 2, v), ...size, tone: 0 });
    board(site, {
      from: at(u, -D / 2),
      to: at(u, D / 2),
      ...size,
      tone: -0.03,
    });
  }
}

/** A cabbage or a lettuce, `k` wide. */
function head(
  { site, draw }: Bed,
  u: number,
  v: number,
  k: number,
  row: number,
  n: number,
): void {
  const { leaves } = site.paint.bags;
  const p: Vec3 = [u, 0.12, v];
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + draw();
    const f = i / n;
    const l = k * lerp(1, 0.55, f);
    const d: Vec3 = [Math.cos(a), lerp(0.25, 1.3, f), Math.sin(a)];
    leaves.add({
      p: along(p, d, l * 0.55),
      n: normalized([d[0] * 0.5, 0.85, d[2] * 0.5]),
      dir: d,
      w: l * 0.72,
      h: l * 0.5,
      mark: oneOf([MARK.lobed, MARK.birch, MARK.dab], draw),
      row,
      tone: lerp(-0.16, 0.05, f) + wobble(draw, 0.06),
      face: 0.35,
      flex: lerp(0.014, 0.003, f),
      seed: draw(),
    });
  }
}

/** The straight leaves of an onion or a leek. */
function onion({ site, draw }: Bed, u: number, v: number): void {
  for (let j = 0; j < 3; j++) {
    const d: Vec3 = [wobble(draw, 0.5), 1, wobble(draw, 0.5)];
    site.paint.bags.leaves.add({
      p: along([u, 0.24, v], d, 0.06),
      n: SUNUP,
      dir: d,
      w: 0.17,
      h: 0.022,
      mark: MARK.streak,
      row: R.blue,
      tone: wobble(draw, 0.12) - 0.05,
      face: 0.8,
      seed: 0.5,
      flex: 0.01,
    });
  }
}

/** Beans that climb three hazel poles, in flower here and there. */
function beans({ site, draw }: Bed, u: number, v: number): void {
  const { paint } = site;
  const f: Vec3 = [u, 0.05, v];
  const t: Vec3 = [u + wobble(draw, 0.1), f[1] + 1.6, v];
  for (let j = 0; j < 3; j++) {
    const a = (j / 3) * ROUND + 0.4;
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    pole(paint, {
      line: [
        add(f, [cos * 0.24, 0, sin * 0.24]),
        add(t, [-cos * 0.05, 0.1, -sin * 0.05]),
      ],
      thick: [0.013, 0.01],
      row: R.bark,
      tone: 0.1,
      seed: j,
      sides: 4,
    });
  }
  for (let j = 0; j < 58; j++) {
    const h = draw() ** 0.8;
    const a = draw() * ROUND;
    const o = lerp(0.27, 0.06, h) * lerp(0.8, 1.2, draw());
    const d: Vec3 = [Math.cos(a), 0.3, Math.sin(a)];
    const x = lerp(f[0], t[0], h);
    paint.bags.leaves.add({
      p: [x + d[0] * o, f[1] + 0.08 + h * 1.55, v + d[2] * o],
      n: normalized(d),
      dir: [wobble(draw, 1), -1, wobble(draw, 1)],
      w: 0.085,
      h: 0.07,
      mark: oneOf(FINE, draw),
      row: R.leaf,
      tone: lerp(-0.16, 0.04, h) + wobble(draw, 0.08),
      face: 0.45,
      seed: draw(),
      flex: 0.008,
    });
    if (j % 7 > 0) continue;
    blossom(site, draw, {
      p: [x + d[0] * o * 1.25, f[1] + 0.08 + h * 1.5, v + d[2] * o * 1.25],
      n: d,
      size: 0.028,
      row: R.coral,
      tone: -0.08,
    });
  }
}

/** The crops, and how many meters each plant of them wants. */
const CROPS = [
  {
    gap: 0.42,
    plant: (bed: Bed, u: number, v: number): void =>
      head(bed, u, v, 0.23, R.blue, 14),
  },
  {
    gap: 0.34,
    plant: (bed: Bed, u: number, v: number): void =>
      head(bed, u, v, 0.15, bed.draw() < 0.8 ? R.moss : R.lily, 10),
  },
  { gap: 0.75, plant: beans },
  { gap: 0.16, plant: onion },
] as const;

/** What comes up by itself in a bed that nobody digs. */
function overgrown(bed: Bed): void {
  const { site, draw } = bed;
  for (let i = 0; i < 8; i++) {
    const [x, z] = [wobble(draw, W), wobble(draw, D)];
    if (draw() < 0.35) head(bed, x, z, 0.24, R.blue, 9);
    else hay(site, draw, { x, z, high: 0.8, n: 9, dry: 0.4, spread: 0.2 });
  }
}

function rowsOf(bed: Bed, seed: number, lost: number): void {
  const { draw } = bed;
  for (let row = 0; row < 4; row++) {
    const v = ((row + 0.5) / 4 - 0.5) * D * 0.94;
    const crop = CROPS[(seed + row * 5) % 4] as (typeof CROPS)[number];
    const many = Math.round(W / crop.gap);
    for (let i = 0; i < many; i++) {
      const u = ((i + 0.5) / many - 0.5) * (W - 0.3) + wobble(draw, 0.05);
      if (draw() >= lost) crop.plant(bed, u, v);
    }
  }
}

export function vegetables(yard: Yard, seed: number): void {
  const { age } = yard;
  const draw = drawsFrom(seed + 9);
  standIn(yard, MIDDLE, (site) => {
    const bed = { site, draw };
    earthOf(bed);
    if (age < 4) edged(bed);
    if (age > 2) overgrown(bed);
    else rowsOf(bed, seed, age === 2 ? 0.35 : 0.06);
  });
}
