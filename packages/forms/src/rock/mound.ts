// What lies in, behind and over a group of stones: the packing of a wall, the dark
// of a doorway, and earth that turf has closed over.

import type { Age } from "../form.ts";
import { type Stream, type Vec3, fbm3, noise } from "@gaia/numbers";
import { type Mesh, vertexOf } from "../mesh.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import type { Paint, Wash } from "../paint/paint.ts";
import { scatter } from "../scatter.ts";
import { LAWN } from "./chances.ts";
import type { Group } from "./group.ts";
import { type Canvas, dab } from "../paint/touches.ts";

/** A mesh as a wash of one ramp, with a value of its own at each place. */
const washed = (
  mesh: Mesh,
  tone: (p: Vec3) => number,
  look: Pick<Wash, "row" | "patch" | "rough">,
): Wash => ({
  mesh,
  ...look,
  tone: Array.from({ length: mesh.positions.length / 3 }, (_, i) =>
    tone(vertexOf(mesh.positions, i)),
  ),
});

/** One tuft on a mound, `h` meters high. */
function tuft(
  paint: Paint,
  [x, y, z]: Vec3,
  n: Vec3,
  h: number,
  row: number,
  tone: number,
): void {
  dab(paint.bags.grass, {
    p: [x, y, z],
    n,
    dir: [0, 0, 0],
    w: h * 0.9,
    h,
    mark: MARK.tuft,
    row,
    tone,
    face: 1,
    flex: 0.01,
  });
}

/** The heart of a heap. Where the heap has fallen open, turf has closed over it. */
function core(
  { paint }: Canvas,
  mesh: Mesh,
  isOpen: boolean,
  o: number,
  r: Stream,
  most: number,
): void {
  const tone = (p: Vec3): number =>
    isOpen ? LAWN - 0.06 + 0.1 * (noise(p[0] * 5, p[2] * 5) - 0.5) : -0.3;
  const row = isOpen ? R.lawn : R.stone;
  paint.washes.push(washed(mesh, tone, { row, patch: 0.5, rough: 0.1 }));
  if (!isOpen) return;
  const g = r.fork("heart");
  scatter(mesh, 90, Math.floor(o * 57), ([x, y, z], n) => {
    if (n[1] < 0.5 || y < 0.05 || paint.marks > most) return;
    const h = g.range(0.04, 0.09);
    const ramp = g.next() < 0.3 ? R.moss : R.lawn;
    const value = LAWN - 0.05 + g.range(-0.04, 0.04);
    tuft(paint, [x, y + h * 0.6, z], n, h, ramp, value);
  });
}

/** A turfed mound: the same lawn that lies round it, longer on its shoulders, with small flowers in drifts. */
function mound(
  { paint }: Canvas,
  mesh: Mesh,
  age: Age,
  o: number,
  r: Stream,
): void {
  const g = r.fork("mound");
  scatter(mesh, 34 + 6 * age, Math.floor(o * 91), ([x, y, z], n) => {
    if (y < 0.1 || n[1] < 0.2) return;
    const d = noise(x * 0.9 + o, z * 0.9);
    const h = g.range(0.05, 0.1) * (1 + 0.25 * age) * (0.6 + d);
    if (d > 0.35) {
      const row = g.next() < 0.15 ? R.moss : R.lawn;
      const tone = LAWN + (d - 0.5) * 0.12 + g.range(-0.02, 0.03);
      tuft(paint, [x, y + h * 0.7, z], n, h, row, tone);
    }
    if (d <= 0.62 || g.next() >= 0.5) return;
    dab(paint.bags.bloom, {
      p: [x, y + 0.09, z],
      n,
      dir: [1, 0, 0],
      w: 0.018,
      h: 0.017,
      mark: MARK.petal,
      row: R.daisy,
      tone: g.range(-0.08, 0.02),
      face: 0.6,
      lift: 0.01,
      flex: 0.01,
    });
  });
  const drift = (p: Vec3): number =>
    LAWN + (fbm3(p[0] * 0.7 + o, p[1], p[2] * 0.7, 2) - 0.5) * 0.16;
  paint.washes.push(
    washed(mesh, drift, { row: R.lawn, patch: 1.4, rough: 0.12 }),
  );
}

/** Paints whatever of these a group has. `most` marks may be spent on the turf in its heart. */
export function heaps(
  canvas: Canvas,
  group: Group,
  {
    isOpen,
    age,
    o,
    rand,
    most,
  }: {
    /** Whether the group has fallen open. */
    readonly isOpen: boolean;
    readonly age: Age;
    readonly o: number;
    readonly rand: Stream;
    readonly most: number;
  },
): void {
  if (group.core !== undefined) {
    core(canvas, group.core, isOpen, o, rand, most);
  }
  if (group.dark !== undefined) {
    const look = { row: R.dark, patch: 0.5, rough: 0.05 };
    canvas.paint.washes.push(washed(group.dark, () => -0.2, look));
  }
  if (group.mound !== undefined) mound(canvas, group.mound, age, o, rand);
}
