// Small changes to a surface before it is built in.

import type { Vec3 } from "@gaia/numbers";
import { Surface } from "../surface.ts";
import { type Matrix4, Vector3 } from "../three.ts";

/** Loose triangles, each lit by itself. */
export const loose = (corners: readonly Vec3[]): Surface =>
  Surface.of(
    corners,
    corners.map((_, i) => i),
  );

/** The same surface with its places moved. It keeps its normals. */
export function reshaped(surface: Surface, to: (p: Vec3) => Vec3): Surface {
  const positions = Float32Array.from(surface.positions);
  for (let i = 0; i < surface.count; i++) {
    positions.set(to(surface.place(i)), i * 3);
  }
  return new Surface(
    positions,
    surface.normals,
    surface.index,
    surface.tone,
    surface.flex,
  );
}

/** The same surface with a value of its own at each place. */
export const toned = (
  surface: Surface,
  tone: (p: Vec3, i: number) => number,
): Surface =>
  new Surface(
    surface.positions,
    surface.normals,
    surface.index,
    Float32Array.from({ length: surface.count }, (_, i) =>
      tone(surface.place(i), i),
    ),
    surface.flex,
  );

/** The same surface with every normal set. */
export function allFacing(surface: Surface, n: Vec3): Surface {
  const normals = new Float32Array(surface.normals.length);
  for (let i = 0; i < normals.length; i += 3) normals.set(n, i);
  return new Surface(
    surface.positions,
    normals,
    surface.index,
    surface.tone,
    surface.flex,
  );
}

/** The same surface seen from its other side: its normals turned about. */
export const flipped = (surface: Surface): Surface =>
  new Surface(
    surface.positions,
    surface.normals.map((x) => -x),
    surface.index,
    surface.tone,
    surface.flex,
  );

/** The same surface as if it lay in a room. No light from outside falls on what faces the ground, so a room keeps the values that are painted there. */
export const indoors = (surface: Surface, frame: Matrix4): Surface =>
  allFacing(
    surface,
    new Vector3(0, -1, 0).transformDirection(frame.clone().invert()).toArray(),
  );
