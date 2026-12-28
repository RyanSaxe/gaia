// Small changes to surfaces that garden things are made with.

import { type Vec3, cross, sub } from "@gaia/numbers";
import { vertexOf } from "../mesh.ts";
import { normalized } from "../paint/turns.ts";
import { Surface } from "../surface.ts";

/** The same surface with a value of its own at every place. */
export const toned = (
  { positions, normals, index, flex }: Surface,
  tone: readonly number[],
): Surface =>
  new Surface(positions, normals, index, Float32Array.from(tone), flex);

/** Loose triangles, three corners each, every one of them flat to the light. */
export function facets(corners: readonly Vec3[]): Surface {
  const index = corners.map((_, i) => i);
  const { positions } = Surface.of(corners, index);
  const normals = new Float32Array(positions.length);
  for (let i = 0; i < corners.length; i += 3) {
    const [a, b, c] = [i, i + 1, i + 2].map((v) => vertexOf(positions, v)) as [
      Vec3,
      Vec3,
      Vec3,
    ];
    const n = Float32Array.from(cross(sub(c, b), sub(a, b)));
    const facing = normalized(vertexOf(n, 0));
    for (let v = i; v < i + 3; v++) normals.set(facing, v * 3);
  }
  return new Surface(positions, normals, index);
}

/** The same triangles, facing the other way. */
export const flipped = (index: readonly number[]): number[] =>
  index.map((v, i) => {
    if (i % 3 === 0) return index[i + 1] as number;
    return i % 3 === 1 ? (index[i - 1] as number) : v;
  });
