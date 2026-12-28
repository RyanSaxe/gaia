// One more, coarser step for a still thing that was shaped with its finest level
// only, as a square of a wide land is. It starts from the corners as they were
// stored, so it meets the finest exactly along the rim, and the mean tone of every
// ramp stays as it was. Otherwise the squares of the land would show from afar.

import type { Vec3 } from "@gaia/numbers";
import { wayFrom } from "../codes.ts";
import { Corners, type Triangles } from "./corners.ts";
import { USUAL, coarserOf } from "./far/index.ts";
import type { Shape, Shapes } from "./index.ts";
import { type Pool, poolOf } from "./pool.ts";
import { drawnBy, trianglesIn } from "./strips.ts";
import { type Limits, Thinner } from "./thinner.ts";
import { facingOf } from "./triangle.ts";

/** What is thinned away before points are joined. */
const FIRST: Limits = { place: 0.03, value: 0.02, share: 0.03, drop: 0 };
/** The page draws a step while its size is under two pixels, and it may lose half of that. */
const LOST = 0.5;

/** Reads the corners of a list as they were before they were stored, but for the rounding. */
function reopened(pool: Pool): Corners {
  const { corners: bytes, stride, low, step, up, tone } = pool;
  const { hasShare, hasPalettes, hasFlex = false } = pool;
  const count = bytes.length / stride;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const corners = new Corners(count, hasShare, hasPalettes, hasFlex);
  corners.count = count;
  const byte = (o: number): number => bytes[o] as number;
  const palettesAt = hasShare ? 16 : 12;
  const flexAt = hasPalettes ? palettesAt + 4 : palettesAt;
  for (let i = 0; i < count; i++) {
    const o = i * stride;
    const place: Vec3 = [
      low[0] + view.getUint16(o, true) * step,
      low[1] + view.getUint16(o + 2, true) * up,
      low[2] + view.getUint16(o + 4, true) * step,
    ];
    corners.places.set(place, i * 3);
    const way = wayFrom(view.getInt8(o + 6), view.getInt8(o + 7));
    corners.normals.set(way, i * 3);
    corners.rows[i] = byte(o + 8);
    corners.tone[i] = tone.low + (byte(o + 9) / 255) * tone.span;
    corners.open[i] = byte(o + 10);
    corners.mix[i] = byte(o + 11);
    corners.share?.set(bytes.subarray(o + 12, o + 16), i * 4);
    const p = o + palettesAt;
    corners.palettes?.set([byte(p), byte(p + 1), byte(p + 2) / 255], i * 3);
    if (corners.flex !== undefined) corners.flex[i] = byte(o + flexAt);
  }
  return corners;
}

/** Names a ramp of a surface. */
const rampOf = ({ rows }: Corners, group: number, corner: number): number =>
  group * 256 + (rows[corner] as number);

/** The mean tone of every ramp of every surface, by the ground it covers. */
function meanTones(
  corners: Corners,
  triangles: Triangles,
): ReadonlyMap<number, number> {
  const sums = new Map<number, { area: number; tone: number }>();
  const { places, tone } = corners;
  const at = (c: number): number => tone[c] as number;
  for (const [group, list] of triangles) {
    for (let t = 0; t < list.length; t += 3) {
      const [a, b, c] = list.slice(t, t + 3) as unknown as Vec3;
      const area = facingOf(places, a, b, c, []);
      const ramp = rampOf(corners, group, a);
      const sum = sums.get(ramp) ?? { area: 0, tone: 0 };
      sums.set(ramp, sum);
      sum.area += area;
      sum.tone += (area * (at(a) + at(b) + at(c))) / 3;
    }
  }
  return new Map(
    [...sums].map(([ramp, { area, tone: sum }]) => [ramp, sum / (area || 1)]),
  );
}

/** Brings the mean tone of every ramp back to what it was. */
function retoned(corners: Corners, finest: Triangles, coarse: Triangles): void {
  const want = meanTones(corners, finest);
  const has = meanTones(corners, coarse);
  const moved = new Set<number>();
  for (const [group, list] of coarse) {
    for (const c of list) {
      if (moved.has(c)) continue;
      moved.add(c);
      const ramp = rampOf(corners, group, c);
      const by = (want.get(ramp) ?? 0) - (has.get(ramp) ?? 0);
      corners.tone[c] = (corners.tone[c] as number) + by;
    }
  }
}

/** The coarser step of one list, whose number will be `number`. */
function stepOf(
  pool: Pool,
  shapes: readonly Shape[],
  size: number,
  number: number,
): { readonly shapes: readonly Shape[]; readonly pool: Pool } {
  const corners = reopened(pool);
  const triangles: Triangles = new Map(
    shapes.map((shape, group) => [group, trianglesIn(shape)]),
  );
  const thinner = new Thinner(corners, triangles, { lockRim: true });
  const finest = thinner.left();
  thinner.thin(FIRST);
  const { triangles: coarse } = coarserOf(corners, thinner.left(), {
    ...USUAL,
    size: size * LOST,
    lockRim: true,
    gaps: true,
  });
  retoned(corners, finest, coarse);
  const list: number[] = [];
  const draws = [...coarse].map(([group, own]) => {
    const places = new Map<number, number>();
    const index = own.map((c) => {
      const had = places.get(c);
      if (had !== undefined) return had;
      places.set(c, list.length);
      return list.push(c) - 1;
    });
    const shape = shapes[group] as Shape;
    return { ...shape, ...drawnBy(index), pool: number, error: size };
  });
  return { shapes: draws, pool: poolOf(corners, list, true, pool) };
}

/** The same shapes, and after them a step to draw while `size` meters are under two pixels. */
export function farther({ shapes, pools }: Shapes, size: number): Shapes {
  const steps = pools.map((pool, i) =>
    stepOf(
      pool,
      shapes.filter((shape) => shape.pool === i),
      size,
      pools.length + i,
    ),
  );
  return {
    shapes: [...shapes, ...steps.flatMap((step) => step.shapes)],
    pools: [...pools, ...steps.map((step) => step.pool)],
  };
}
