// Boards that a sign painter has lettered. They are real things in the world: they
// stand on posts, lean and fade with neglect, and nothing hangs in the air.

import {
  R,
  type Site,
  Surface,
  type Yard as Garden,
  board,
  stand,
} from "@gaia/forms";
import { type Vec3, along, drawsFrom, lerp } from "@gaia/numbers";
import type { Draw } from "../relief/stones.ts";
import { type Stroke, widthOf, written } from "./letters.ts";
import type { Signs } from "./places.ts";

/** By the age of a yard, from thriving to ruined: how far its signs lean, and the tones of their letters and their wood. */
const LEAN = [0.008, 0.015, 0.04, 0.09, 0.16] as const;
const FADE = [0.16, 0.14, 0.08, 0, -0.08] as const;
const WOOD = [-0.22, -0.2, -0.14, -0.06, -0.02] as const;

/** How much wood is free about a name, in heights of an x, plus fixed horizontal margin in meters. */
const FREE = 2.2;
const PAD = 0.18;
/** The height of an x on a board, in meters: 0 for a home, and up to 0.95 for the greatest landmark. */
const letterHigh = (big: number): number => 0.105 + 0.095 * big;

/** How long the board that carries a name is, in meters. */
export const boardLong = (text: string, big: number): number =>
  letterHigh(big) * (widthOf(text) + FREE) + PAD;

/** How wide a flat brush is, in heights of an x. */
const BRUSH = 0.15;

/** How one letter is set down: where it begins, how far it is raised, and how far it leans. */
interface Set {
  readonly x: number;
  readonly up: number;
  readonly tilt: number;
}

/** The points to the left and to the right of a stroke at its place `i`. A flat brush is broad on the way down and narrow across. */
function edgesAt(
  stroke: Stroke,
  i: number,
  load: number,
  set: Set,
): readonly [left: Vec3, right: Vec3] {
  const last = stroke.length - 1;
  const [x, y] = stroke[i] as Stroke[number];
  const a = stroke[Math.max(0, i - 1)] as Stroke[number];
  const b = stroke[Math.min(last, i + 1)] as Stroke[number];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const long = Math.hypot(dx, dy) || 1;
  const isTail = i === last && last > 2;
  const half =
    (load / 2) * (0.7 + 0.42 * Math.abs(dy / long)) * (isTail ? 0.72 : 1);
  // The brush is set down and lifted a little past the end of the stroke.
  const lift = i === last ? 0.4 : 0;
  const past = i === 0 ? -0.4 : lift;
  const px = set.x + x + set.tilt * y + (dx / long) * past * half;
  const py = y + set.up + (dy / long) * past * half;
  const [fx, fy] = i > 0 ? [x - a[0], y - a[1]] : [dx, dy];
  const [ox, oy] = i < last ? [b[0] - x, b[1] - y] : [dx, dy];
  const turn =
    (fx * ox + fy * oy) /
    ((Math.hypot(fx, fy) || 1) * (Math.hypot(ox, oy) || 1));
  const miter = half / Math.max(0.55, Math.sqrt(Math.max(0, (1 + turn) / 2)));
  const [sx, sy] = [(dy / long) * miter, (dx / long) * miter];
  return [
    [px - sx, py + sy, 0],
    [px + sx, py - sy, 0],
  ];
}

/** A word as flat paint, centered and facing along z. No two letters are quite the same. `size` is the height of an x in meters. */
function lettering(draw: Draw, text: string, size: number): Surface {
  const points: number[] = [];
  const index: number[] = [];
  for (const { x, strokes } of written(text)) {
    const up = (draw() - 0.5) * 0.045;
    const set = { x, up, tilt: (draw() - 0.5) * 0.03 };
    for (const stroke of strokes) {
      const from = points.length / 3;
      const load = BRUSH * (0.94 + 0.12 * draw());
      for (const i of stroke.keys()) {
        const sides = edgesAt(stroke, i, load, set);
        points.push(...sides.flat().map((v) => v * size));
        const k = from + i * 2;
        if (i > 0) index.push(k - 2, k - 1, k, k - 1, k + 1, k);
      }
    }
  }
  const normals = points.map((_, i) => (i % 3 === 2 ? 1 : 0));
  return new Surface(
    Float32Array.from(points),
    Float32Array.from(normals),
    index,
  );
}

const UPWARD: Vec3 = [0, 1, 0];

interface Plank {
  readonly text: string;
  /** The height of an x, that of its middle, and how wide it is, in meters. */
  readonly size: number;
  readonly y: number;
  readonly wide: number;
  readonly age: Garden["age"];
  /** Whether its end toward x is cut to an arrow. */
  readonly isArrow: boolean;
}

/** One plank with a word on both faces, that looks along z. */
function plank(
  site: Site,
  draw: Draw,
  { text, size, y, wide, age, isArrow }: Plank,
): void {
  const long =
    widthOf(text) * size + size * FREE + PAD + (isArrow ? size * 2 : 0);
  const tilt = (draw() - 0.5) * LEAN[age] * 0.7;
  const at = (u: number): Vec3 => [u, y + tilt * u, 0];
  board(site, {
    from: at(-long / 2),
    to: at(long / 2),
    wide,
    thick: 0.034,
    across: UPWARD,
    row: R.timber,
    tone: WOOD[age] + (draw() - 0.5) * 0.04,
  });
  if (isArrow) arrow(site, at, long, wide, WOOD[age] - 0.02);
  for (const face of [1, -1]) {
    const word = lettering(
      drawsFrom(Math.floor(draw() * 1e6)),
      text,
      size,
    ).turnedZ(Math.atan(tilt) * face);
    const turned = face < 0 ? word.turnedY(Math.PI) : word;
    const off = isArrow ? size * 0.55 : 0;
    site.paint.wood.add(
      turned.shifted(off, y - size * 0.5, 0.0225 * face),
      R.white,
      FADE[age],
    );
  }
}

/** Four ends, each narrower than the last, make an arrow as a saw would leave it. */
function arrow(
  site: Site,
  at: (u: number) => Vec3,
  long: number,
  wide: number,
  tone: number,
): void {
  const tip = wide * 0.42;
  for (let i = 0; i < 4; i++) {
    const a = long / 2 + (tip * i) / 4;
    board(site, {
      from: at(a),
      to: at(a + tip / 4 + 0.002),
      wide: wide * (1 - (i + 0.6) / 4),
      thick: 0.033,
      across: UPWARD,
      row: R.timber,
      tone,
    });
  }
}

/** The board at a gate or a door, which says who lives there or what the place is called. */
function nameBoard(
  { firm, parts, height, age }: Garden,
  { x, z, turn, text, big }: Signs["board"],
  seed: number,
): void {
  const draw = drawsFrom(seed + 31);
  const size = lerp(0.105, 0.2, big);
  const wide = size * 2.9;
  const y = lerp(1.38, 1.95, big);
  const long = boardLong(text, big);
  const lean = LEAN[age];
  stand(firm.paint, parts, [x, height(x, z), z], turn, (site) => {
    // The posts hold the board at its ends, so no letter is ever behind one from either side. However a post leans, it does so about the board.
    for (const e of [-1, 1]) {
      const way: Vec3 = [(draw() - 0.5) * lean, 1, (draw() - 0.5) * lean];
      const at: Vec3 = [(e * long) / 2, y, -0.05];
      board(site, {
        from: along(at, way, -y - 0.45),
        to: along(at, way, wide * 0.5 + 0.14),
        wide: lerp(0.075, 0.13, big),
        thick: lerp(0.07, 0.12, big),
        across: [1, 0, 0],
        row: R.timber,
        tone: WOOD[age] - 0.03,
      });
    }
    plank(site, draw, { text, size, y, wide, age, isArrow: false });
    if (big <= 0.3) return;
    // A landmark's board has a small roof.
    for (const e of [-1, 1]) {
      const eave = y + wide * 0.62;
      board(site, {
        from: [(e * (long + 0.5)) / 2, eave, -0.02],
        to: [0, eave + 0.3 * big + 0.12, -0.02],
        wide: 0.17,
        thick: 0.2,
        across: [0, 0, 1],
        row: R.bark,
        tone: -0.08,
      });
    }
  });
}

/** A post where ways part, with an arm that lies along each of them. */
function fingerpost(
  { firm, parts, height, age }: Garden,
  { x, z, arms }: NonNullable<Signs["post"]>,
  seed: number,
): void {
  const draw = drawsFrom(seed + 47);
  const size = 0.11;
  const top = 2.05 + arms.length * 0.38;
  const ground = height(x, z);
  const lean = LEAN[age];
  stand(firm.paint, parts, [x, ground, z], 0, (site) =>
    board(site, {
      from: [0, -0.4, 0],
      to: [(draw() - 0.5) * lean, top, (draw() - 0.5) * lean],
      wide: 0.14,
      thick: 0.14,
      across: [1, 0, 0],
      row: R.timber,
      tone: WOOD[age] - 0.02,
    }),
  );
  for (const [i, { text, turn }] of arms.entries()) {
    const long = widthOf(text) * size + size * 3.1 + PAD;
    const y = top - 0.26 - i * 0.38;
    // The post stands at the near end of the arm.
    const out = long * 0.42;
    const at: Vec3 = [
      x + Math.cos(turn) * out,
      ground,
      z - Math.sin(turn) * out,
    ];
    stand(firm.paint, parts, at, turn, (site) =>
      plank(site, draw, { text, size, y, wide: 0.3, age, isArrow: true }),
    );
  }
}

/** Puts up the signs of a yard. */
export function signsOn(
  garden: Garden,
  { board: name, post }: Signs,
  seed: number,
): void {
  nameBoard(garden, name, seed);
  if (post !== undefined) fingerpost(garden, post, seed);
}
