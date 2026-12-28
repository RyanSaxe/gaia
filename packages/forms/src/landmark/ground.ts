// The ground a landmark makes for itself: raised terraces, floors on top of things,
// steps to a door, and what has fallen.

import {
  TAU,
  type Vec3,
  add,
  along,
  clamp,
  cross,
  drawsFrom,
  fbm,
  lerp,
  mix,
  noise,
  sub,
} from "@gaia/numbers";
import { type Draw, UP, gapOf, wobble } from "../beds/chance.ts";
import { boxOf } from "../bodies.ts";
import { reshaped } from "../home/sheets.ts";
import { frameAt, placeIn, within } from "../home/space.ts";
import { SIDES, type Side } from "../home/volumes.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { pad } from "../paint/masses.ts";
import { normalized } from "../paint/turns.ts";
import { Surface } from "../surface.ts";
import { Matrix4 } from "../three.ts";
import { type Bedded, aside, garden } from "./beds.ts";
import { block, ring } from "./courses.ts";
import { garland } from "./garland.ts";
import { drumOf, turnOf } from "./sheet.ts";
import { type Site, seedOf } from "./site.ts";
import { raise } from "./walls.ts";

interface Floor {
  readonly seed: number;
  readonly row?: number;
  readonly tone?: number;
  /** How far its middle rises. */
  readonly dome?: number;
  /** The radius of the hole in its middle. */
  readonly inner?: number;
  readonly tufts?: number;
  /** Above 0 where what carries it still stands, by the place in a turn. */
  readonly held?: ((t: number) => number) | undefined;
}

const AROUND = 40;
const OUTWARD = 8;

const FLOOR = { row: R.lawn, tone: -0.1, dome: 0, inner: 0, tufts: 0 } as const;

/** Flat round ground on top of something: turf, or paving stones. */
export function floor(
  site: Site,
  frame: Matrix4,
  radius: number,
  asked: Floor,
): void {
  const how = { ...FLOOR, ...asked };
  const { seed, row, tone, dome, inner, held } = how;
  const isHeld = (t: number): boolean => held === undefined || held(t) >= 0;
  const points: Vec3[] = [];
  const index: number[] = [];
  const wide = AROUND + 1;
  for (let i = 0; i < wide * (OUTWARD + 1); i++) {
    const a = ((i % wide) / AROUND) * TAU;
    const share = Math.floor(i / wide) / OUTWARD;
    const d = lerp(inner, radius, share);
    const y = dome * (1 - share ** 2);
    points.push(placeIn(frame, Math.sin(a) * d, y, Math.cos(a) * d));
  }
  for (let j = 0; j < OUTWARD; j++) {
    for (let i = 0; i < AROUND; i++) {
      if (!isHeld(i / AROUND) || !isHeld((i + 1) / AROUND)) continue;
      const at = j * wide + i;
      const next = at + wide;
      index.push(at, next, at + 1, at + 1, next, next + 1);
    }
  }
  site.paint.washes.push({
    mesh: Surface.of(points, index),
    row,
    shift: tone,
    tone: points.map(
      ([x, , z]) => (fbm(x / 2.2 + seed, z / 2.2, 3) - 0.5) * 0.22,
    ),
    patch: 1.2,
    rough: 0.12,
  });
  const draw = drawsFrom(seed + 5);
  for (let i = 0; i < how.tufts; i++) {
    const a = draw() * TAU;
    const d = Math.sqrt(lerp(inner * inner, radius * radius, draw()));
    const long = 0.07 + 0.1 * draw();
    if (!isHeld(turnOf(a))) continue;
    const y = dome * (1 - (d / radius) ** 2) + long * 0.7;
    site.paint.bags.leaves.add({
      p: placeIn(frame, Math.sin(a) * d, y, Math.cos(a) * d),
      n: UP,
      dir: [wobble(draw, 0.5), 1, wobble(draw, 0.5)],
      w: long,
      h: long * 0.22,
      mark: MARK.streak,
      row: R.lawn,
      tone: tone + 0.01 + wobble(draw, 0.08),
      face: 0.9,
      seed: draw(),
      flex: 0.01,
    });
  }
}

/** Little flags on a cord hung between two points, in the colors of the garden. */
export function bunting(site: Site, a: Vec3, b: Vec3, draw: Draw): void {
  const long = gapOf(a, b);
  const n = Math.max(4, Math.round(long / 0.42));
  const at = (k: number): Vec3 =>
    add(mix(a, b, k), [0, -4 * 0.09 * long * k * (1 - k), 0]);
  const out = normalized(cross(sub(b, a), UP));
  const rows = [site.rose, R.cream, R.sky, R.sun] as const;
  const joiner = site.joiner();
  for (let i = 0; i < n; i++) {
    const [c, d] = [at(i / n), at((i + 1) / n)];
    const by = wobble(draw, 0.05);
    const middle = add(mix(c, d, 0.5), [0, -0.27, 0]);
    const tip = along(middle, out, by);
    joiner.bar(c, d, 0.022, R.timber, 0.1);
    const corners = [mix(c, d, 0.16), mix(c, d, 0.84), tip];
    const normals = corners.flatMap(() => [out[0], 0.25, out[2]]);
    const flag = new Surface(
      Float32Array.from(corners.flat()),
      Float32Array.from(normals),
      [0, 1, 2],
      undefined,
      Float32Array.of(0, 0, 0.85),
    );
    const tone = -0.02 + wobble(draw, 0.08);
    joiner.add(flag, rows[i % 4] as number, tone);
  }
}

interface Steps {
  readonly wide: number;
  /** How high they climb. */
  readonly rise: number;
  readonly seed: number;
  /** How deep the top one is. */
  readonly land?: number;
}

const TREAD = 0.36;
/** Grass in the joint behind a step. */
export const GRASS = {
  per: 60,
  wide: 0.08,
  drop: 0.04,
  size: 0.045,
  bare: 0.2,
  row: R.lawn,
} as const;

/** Lays one horizontal course of dressed step flagstones along x. */
function stepCourse(
  site: Site,
  frame: Matrix4,
  draw: Draw,
  {
    wide,
    y,
    z,
    deep,
    blockH,
    dropChance,
  }: Readonly<
    Record<"wide" | "y" | "z" | "deep" | "blockH" | "dropChance", number>
  >,
): void {
  let x = -wide / 2;
  const end = wide / 2;
  while (x < end - 0.05) {
    const own = 0.55 + 0.5 * draw();
    const long = end - x - own < 0.35 ? end - x : own;
    if (draw() > dropChance) {
      const sunk = wobble(draw, 0.008) * (1 + site.decay * 1.2);
      const turn = wobble(draw, 0.012) * (1 + site.decay);
      const lies = frameAt(x + long / 2, y - blockH * 0.5 + sunk, z, turn);
      block(site, within(frame, lies), draw, {
        size: [long - 0.008, blockH, deep + 0.04],
        row: R.earth,
        tone: -0.04 + wobble(draw, 0.06),
        rough: 0.008 + site.decay * 0.008,
      });
    }
    if (draw() < 0.25 + 0.45 * site.wild) {
      const back = z - deep / 2 + 0.06;
      const line = [
        placeIn(frame, x, y, back),
        placeIn(frame, x + long * 0.6, y, back),
      ];
      garland(site, line, draw() * 900, GRASS);
    }
    x += long;
  }
}

/** Steps of worn stone that climb toward a door at the frame, from the ground up. */
export function steps(
  site: Site,
  frame: Matrix4,
  { wide, rise, seed, land = 0.5 }: Steps,
): void {
  const draw = drawsFrom(seed + 3);
  const n = Math.max(1, Math.round(rise / 0.18));
  const dropChance = site.isDerelict ? site.decay * 0.14 : 0;
  for (let i = 0; i < n + 2; i++) {
    const y = rise - (i * rise) / n;
    const deep = i > 0 ? TREAD : land;
    const z = i > 0 ? land + (i - 0.5) * TREAD : land / 2;
    const blockH = i >= n ? 0.56 : 0.34;
    stepCourse(site, frame, draw, {
      wide: wide + i * 0.06,
      y,
      z,
      deep,
      blockH,
      dropChance,
    });
  }
}

/** One weathered, softly rounded stone for fallen rubble (smooth-shaded, never sharply faceted). */
function weatheredStone(
  site: Site,
  frame: Matrix4,
  draw: Draw,
  [w, h, d]: Vec3,
  row: number,
  tone: number,
): void {
  const k = draw() * 90;
  const body = reshaped(boxOf(w, h, d, 3, 2, 3), ([x, y, z]) => {
    const nx = x / Math.max(0.05, w * 0.5);
    const ny = y / Math.max(0.05, h * 0.5);
    const nz = z / Math.max(0.05, d * 0.5);
    // Softly chamfer corners and upper edges so fallen stones read as weathered masonry.
    const corner = Math.max(0, nx * nx + ny * ny + nz * nz - 1.15);
    const round = 1 - Math.min(0.24, corner * 0.13);
    const stray = (off: number): number =>
      (noise(x * 2.6 + off + k, y * 2.4 + z * 2.8 + off) - 0.5) * 0.07;
    return [
      x * round + stray(1) * w,
      y * round + stray(5) * h,
      z * round + stray(9) * d,
    ];
  });
  site.joiner(frame).add(body.relit(), row, tone);
}

/** Fallen stones, half sunk, that moss and grass have made their own. */
export function rubble(
  site: Site,
  from: Draw,
  many: number,
  where: (draw: Draw) => readonly [x: number, z: number],
  { size, y: up = 0 }: { readonly size: number; readonly y?: number },
): void {
  const draw = drawsFrom(seedOf(from));
  const { leaves } = site.paint.bags;
  for (let i = 0; i < many; i++) {
    const [x, z] = where(draw);
    const y = up === 0 ? site.ground(x, z) : up;
    const s = size * (0.45 + 0.8 * draw() ** 1.4);
    // One draw goes by that nothing takes.
    draw();
    const turn = draw() * TAU;
    const [tiltX, tiltZ] = [wobble(draw, 0.42), wobble(draw, 0.42)];
    const tilt = within(
      new Matrix4().makeRotationX(tiltX),
      new Matrix4().makeRotationZ(tiltZ),
    );
    const frame = within(frameAt(x, y + s * 0.04, z, turn), tilt);
    const { main, alt, tone } = site.hue;
    weatheredStone(
      site,
      frame,
      draw,
      [s * (1.05 + 0.42 * draw()), s * 0.48, s * 0.78],
      draw() < 0.7 ? main : alt,
      tone - 0.03 + wobble(draw, 0.1),
    );
    if (draw() < 0.75) {
      const reach: Vec3 = [s * 0.58, s * 0.12, s * 0.42];
      const on = placeIn(frame, 0, s * 0.21, 0);
      pad(leaves, on, reach, Math.round(50 + 80 * s), i * 7 + 3, {
        size: 0.065,
        row: R.moss,
        under: R.moss,
        tone: -0.05,
        low: -0.2,
        flex: 0,
      });
    }
    for (let k = 0; k < 16; k++) {
      const a = draw() * TAU;
      const long = 0.1 + 0.14 * draw();
      leaves.add({
        p: [
          x + Math.cos(a) * s * 0.75,
          y + long * 0.7,
          z + Math.sin(a) * s * 0.6,
        ],
        n: UP,
        dir: [wobble(draw, 0.7), 1, wobble(draw, 0.7)],
        w: long,
        h: long * 0.18,
        mark: MARK.streak,
        row: R.lawn,
        tone: -0.09 + wobble(draw, 0.08),
        face: 0.9,
        seed: draw(),
        flex: 0.02,
      });
    }
  }
}

/** Deep beds on both sides of the steps. A yard's own path leads up to them, since only a yard knows how the land falls and where its gate is. */
function approach(site: Site, z: number, gate: number, draw: Draw): void {
  const spots: Bedded[] = [];
  const n = 4 + site.rank;
  for (const s of SIDES) {
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      spots.push({
        x: s * (gate * 0.5 + 0.75 + 2.2 * k + 0.5 * draw()),
        z: z - 0.35 - 1.1 * k * k + wobble(draw, 0.7),
        back: clamp(0.95 - 0.7 * k + wobble(draw, 0.4), 0, 1),
      });
      if (i % 2 === 0) continue;
      spots.push({
        x: s * (gate * 0.5 + 0.5 + 1.7 * k + 0.4 * draw()),
        z: z + 0.45 + 0.3 * draw(),
        back: 0.2,
      });
    }
  }
  garden(site, spots, draw, 1.05);
}

interface Strewn {
  readonly side: Side;
  readonly radius: number;
  /** How high its terrace is, if it has one, and how far that reaches. */
  readonly raised: number;
  readonly terrace: number;
  readonly many: number;
  readonly size: number;
}

/** Stones that have fallen from a tower, behind it on one side. */
export function strew(site: Site, how: Strewn): void {
  const { side, radius, raised, terrace: far, many, size } = how;
  const room = raised > 0 ? far - radius - 0.6 : radius * 1.2;
  const where = (draw: Draw): readonly [x: number, z: number] => {
    const a = Math.PI + side * 0.8 + wobble(draw, 2.4);
    const d = radius * 1.15 + draw() ** 1.5 * room;
    return [Math.sin(a) * d, Math.cos(a) * d];
  };
  rubble(site, site.draws("rubble"), many, where, { size, y: raised });
}

interface Terrace {
  readonly radius: number;
  readonly high: number;
  readonly seed: number;
  /** How wide the steps up to it are. */
  readonly gate: number;
  /** How many places its beds have. */
  readonly n: number;
}

/** A raised round of earth held by a low wall and planted along its rim. It meets a slope, and gives the landmark its garden. Returns the outer Z reach of its entry stairs. */
export function terrace(
  site: Site,
  { radius: r, high: h, seed, gate, n }: Terrace,
): number {
  const draw = site.draws(`terrace ${seed}`);
  const profile = [
    [r * 1.05, -1.7],
    [r * 1.02, 0],
    [r, h],
  ] as const;
  const sheet = drumOf(frameAt(0, 0, 0, 0), profile, { seed, uneven: 0.03 });
  const broken = (t: number): number =>
    h * (0.62 + 0.55 * noise(Math.floor((t * r * 6) / 0.7) + seed, 1.5));
  raise(site, sheet, seed, {
    top: site.isDerelict ? broken : undefined,
    hasInside: false,
    course: 0.32,
    long: 0.62,
    drawn: 0.7,
    ivy: 0.34,
    cell: 0.45,
    foot: 0.8,
  });
  floor(site, frameAt(0, h - 0.06, 0, 0), r - 0.12, {
    seed,
    tufts: Math.round(r * r * 7),
    dome: 0.05,
  });
  const gone = site.decay * 0.6;
  ring(site, sheet, h, { h: 0.16, deep: 0.5, out: 0.08, seed, gone });
  const spots: Bedded[] = [];
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5 * draw()) / n) * TAU;
    if (aside(a) * r < gate * 0.5 + 0.9) continue;
    spots.push({
      x: Math.sin(a) * (r - 0.8),
      z: Math.cos(a) * (r - 0.8),
      y: h - 0.04,
      back: 0.2 + 0.4 * draw(),
    });
  }
  garden(site, spots, draw);
  const footZ = r - 0.35;
  const land = 0.6;
  const foot = frameAt(0, 0, footZ, 0);
  steps(site, foot, { wide: gate, rise: h, seed, land });
  // Register the raised terrace deck and each front entry step in site.solids so
  // yards, fences, gates, signboards, and walkers all respect the terrace & stairs.
  site.post(0, 0, r, h);
  const count = Math.max(1, Math.round(h / 0.18));
  for (let i = 0; i <= count; i++) {
    const topY = Math.max(0.08, h - (i * h) / count);
    const deep = i > 0 ? TREAD : land;
    const zCenter = footZ + (i > 0 ? land + (i - 0.5) * TREAD : land * 0.5);
    const halfW = gate * 0.5 + i * 0.03;
    site.solids.push({
      at: [0, topY * 0.5, zCenter],
      half: [halfW, topY * 0.5, deep * 0.5],
      turn: 0,
    });
  }
  const stairReach = footZ + land + count * TREAD;
  approach(site, Math.max(r + 0.4 + h * 2, stairReach + 0.4), gate, draw);
  return stairReach;
}
