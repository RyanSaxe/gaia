// Loose stones, and single blades of grass.

import {
  type Canvas,
  MARK,
  type Paint,
  R,
  SUN,
  Surface,
  normalized,
  scatter,
  sphereOf,
} from "@gaia/forms";
import {
  type Vec3,
  add,
  along,
  dot,
  noise,
  scale,
  smooth,
} from "@gaia/numbers";
import type { Land } from "./land.ts";

export type Draw = () => number;

/** How finely a square is painted: 0 underfoot, 1 across a garden, 2 across a valley and 3 on the skyline. */
export type Fine = 0 | 1 | 2 | 3;
/** The same for what is not painted at all on the skyline. */
export type Near = 0 | 1 | 2;

export const UP: Vec3 = [0, 1, 0];

/** Where the light comes from at every hour, near enough. What turns from it is painted a little cooler than the light alone would have it. */
export const SUNWARD = normalized(SUN);

/** The land as it is painted: a paint for each square, and the land it lies on. */
export interface Site {
  readonly canvas: Canvas;
  readonly land: Land;
  readonly fine: Fine;
}

/** A worn plane of a stone: the way it looks, and how far it lies from the middle. */
interface Plane {
  readonly n: Vec3;
  readonly d: number;
}

/** How far a stone reaches along `d`, and the plane that cuts it off there. */
function cutAlong(
  planes: readonly Plane[],
  d: Vec3,
): { readonly far: number; readonly by: Plane | undefined } {
  let far = 1;
  let by: Plane | undefined;
  for (const plane of planes) {
    const c = dot(d, plane.n);
    if (c <= 0.05) continue;
    const q = plane.d / c;
    const near = Math.max(0, 0.07 - Math.abs(q - far)) / 0.07;
    if (q < far) by = plane;
    far = Math.min(q, far) - near * near * 0.015;
  }
  return { far, by };
}

export interface Boulder {
  readonly x: number;
  readonly z: number;
  readonly size: number;
  readonly tone: number;
  readonly row: number;
  /** The height its foot lies at in the water, where it is bare. Left out, it lies on the land with grass about it, and is mossy. */
  readonly floor?: number;
}

/** A boulder's own shape. */
interface Shape extends Boulder {
  readonly y: number;
  readonly yaw: number;
  readonly broad: number;
  readonly high: number;
  /** Its place in the noise. */
  readonly k: number;
  readonly surface: Surface;
  /** For each point the way its plane looks, where one cuts it off. */
  readonly faces: readonly (Vec3 | undefined)[];
}

function shapeOf(draw: Draw, land: Land, fine: Fine, asked: Boulder): Shape {
  const { x, z, size, floor } = asked;
  const ball = sphereOf(
    1,
    [20, 13, 8, 6][fine] as number,
    [12, 8, 5, 4][fine] as number,
  );
  const yaw = draw() * Math.PI * 2;
  const broad = 1.2 + 0.6 * draw();
  // Low and long, with one slanted top: a stone that has lain there for an age, and never a dome.
  const high = 0.46 + 0.26 * draw();
  const k = draw() * 99;
  const far = size * 0.7;
  const y =
    floor ??
    Math.min(
      land.height(x, z),
      land.height(x + far, z),
      land.height(x - far, z),
      land.height(x, z + far),
      land.height(x, z - far),
    );
  const planes = Array.from({ length: 10 }, (_, i): Plane => {
    const a = i * 2.4 + 1.3 * draw();
    const up = i < 3 ? 1.1 + draw() : 0.9 * draw() - 0.1;
    return {
      n: normalized([Math.cos(a), up, Math.sin(a)]),
      d: 0.6 + 0.24 * draw(),
    };
  });
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const faces: (Vec3 | undefined)[] = [];
  const points = Array.from({ length: ball.count }, (_, i): Vec3 => {
    const d = normalized(ball.place(i));
    const { far: reach, by } = cutAlong(planes, d);
    const rough = noise(d[0] * 3 + k, d[2] * 3 + d[1] * 2) - 0.5;
    const m = size * reach * (1 + 0.07 * rough);
    const u = d[0] * m * broad;
    const v = d[2] * m;
    faces.push(
      by &&
        normalized([
          (by.n[0] / broad) * c - by.n[2] * s,
          by.n[1] / (high * 1.15),
          (by.n[0] / broad) * s + by.n[2] * c,
        ]),
    );
    return [
      x + u * c - v * s,
      y + d[1] * m * high * 1.15 + size * 0.16,
      z + u * s + v * c,
    ];
  });
  const surface = Surface.of(points, ball.index);
  return { ...asked, y, yaw, broad, high, k, surface, faces };
}

/** Paints its body, and gives back the surface with the light it is painted in. */
function bodied(paint: Paint, shape: Shape): Surface {
  const { surface, faces, size, y, k, tone, row, floor } = shape;
  const tones: number[] = [];
  const ao: number[] = [];
  const share: number[] = [];
  const normals: number[] = [];
  for (let i = 0; i < surface.count; i++) {
    const [px, py, pz] = surface.place(i);
    const up = (py - y) / size;
    const face = faces[i];
    // It is broken stone: each point leans toward the plane it lies on, so a face is one value and its edges are firm.
    const own = surface.normal(i);
    const n =
      face === undefined ? own : normalized(along(scale(own, 0.3), face, 0.7));
    const around = 0.3 * size + 0.05;
    // The sky lights a stone more than the sun does: its top is pale, the side turned from the sun is a middle value, and noise tears the border between them.
    const torn = 0.35 * (noise(px / around + k, pz / around + up * 3) - 0.5);
    const top = smooth(0.35, 0.8, n[1] + torn);
    const sunny = dot(n, SUNWARD);
    tones.push(
      tone - 0.04 + 0.2 * top + 0.05 * sunny - 0.1 * smooth(0.35, -0.05, up),
    );
    ao.push(0.5 - 0.15 * smooth(0.2, -0.1, up));
    const damp =
      0.55 * smooth(0.55, 0.05, up) +
      0.3 * smooth(0.5, -0.3, sunny) +
      0.5 * noise(px / 0.4 + k, pz / 0.4 + up * 2);
    const moss = floor === undefined ? 0.8 * smooth(0.52, 0.72, damp) : 0;
    share.push(1 - moss, (1 - moss) * (0.6 - 0.35 * top), moss, 0);
    normals.push(...normalized([n[0], n[1] + 0.55, n[2]]));
  }
  const lit = new Surface(
    surface.positions,
    Float32Array.from(normals),
    surface.index,
  );
  paint.washes.push({
    mesh: lit,
    row,
    rows: [row, R.lichen, R.moss],
    share,
    patch: 0.6,
    rough: 0.12,
    tone: tones,
    ao,
  });
  return lit;
}

/**
 * A loose stone, sunk by a third: a few broad faces with worn, rounded edges
 * between them, pale where the sky lies on it and mossy round its shaded foot.
 */
export function boulder(
  { canvas: { paint }, land, fine }: Site,
  draw: Draw,
  asked: Boulder,
): void {
  const { x, z, size, tone, row, floor } = asked;
  // No stone lies loose on a steep bank.
  if (floor === undefined && land.normal(x, z)[1] < 0.86) return;
  const shape = shapeOf(draw, land, fine, asked);
  const { y, k, yaw, broad } = shape;
  const lit = bodied(paint, shape);
  if (fine > 1) return;
  scatter(lit, fine === 1 ? 10 : 34, Math.trunc(k * 77), (p, n, own) => {
    const up = (p[1] - y) / size;
    if (n[1] < -0.1 || up < -0.05) return;
    const w = Math.min(0.2, size * 0.35) * (0.5 + 0.7 * own());
    const isMossy = floor === undefined && own() < smooth(0.5, 0.1, up) * 0.5;
    paint.bags.stains.add({
      p,
      n,
      dir: [own() - 0.5, 0.3 * (own() - 0.5), own() - 0.5],
      w,
      h: w * 0.6,
      mark: MARK.dab,
      row: isMossy ? R.moss : row,
      tone: tone - 0.04 + 0.16 * smooth(0.5, 1, n[1]) + 0.1 * (own() - 0.55),
      ao: 0.5,
      face: 0,
      lift: 0.012,
      seed: own(),
    });
  });
  if (floor !== undefined) return;
  const many = ([28, 12][fine] as number) * size;
  for (let i = 0; i < many; i++) {
    const b = draw() * Math.PI * 2;
    const u = Math.cos(b) * size * broad * (0.86 + 0.2 * draw());
    const v = Math.sin(b) * size * (0.86 + 0.2 * draw());
    tuft(
      paint,
      draw,
      land,
      x + u * Math.cos(yaw) - v * Math.sin(yaw),
      z + u * Math.sin(yaw) + v * Math.cos(yaw),
      0.08 + 0.16 * draw(),
      fine,
    );
  }
}

/** One standing blade, which takes the ground's own value. */
export function tuft(
  { bags }: Paint,
  draw: Draw,
  land: Pick<Land, "height" | "tone">,
  x: number,
  z: number,
  h: number,
  fine: Fine,
): void {
  const y = land.height(x, z);
  const dir = normalized([(draw() - 0.5) * 0.7, 1, (draw() - 0.5) * 0.7]);
  bags.grass.add({
    p: add([x, y, z], [dir[0] * h * 0.45, h * 0.42, dir[2] * h * 0.45]),
    n: UP,
    dir,
    w: h * 0.6,
    h: 0.008 * (1 + 1.1 * draw()) * (1 + fine),
    mark: MARK.streak,
    row: draw() < 0.85 ? R.lawn : R.moss,
    tone: land.tone(x, z) + 0.08 * (draw() - 0.5) + 0.02,
    face: 0.9,
    seed: draw(),
    flex: 0.02,
  });
}
