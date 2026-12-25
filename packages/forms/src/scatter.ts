import { type Vec3, drawsFrom } from "@gaia/numbers";
import { type Mesh, vertexOf } from "./mesh.ts";
import { normalized } from "./paint/turns.ts";
import { Vector3 } from "./three.ts";

/** Visits even random points on a mesh, about `per` to the square meter: each with the way the surface faces there, and the draws that go on from it. */
export function scatter(
  { positions, normals, index }: Mesh,
  per: number,
  seed: number,
  visit: (p: Vec3, n: Vec3, draw: () => number) => void,
): void {
  // The page holds a mesh in numbers of 32 bits, and what stands on it stands where that mesh is.
  const at = Float32Array.from(positions);
  const facing = Float32Array.from(normals);
  const draw = drawsFrom(seed);
  let left = 0;
  for (let t = 0; t < index.length; t += 3) {
    const corners = index.slice(t, t + 3);
    const [a, b, c] = corners.map((v) => new Vector3(...vertexOf(at, v))) as [
      Vector3,
      Vector3,
      Vector3,
    ];
    const [i, j, k] = corners.map((v) => vertexOf(facing, v)) as [
      Vec3,
      Vec3,
      Vec3,
    ];
    const twice = new Vector3()
      .subVectors(b, a)
      .cross(new Vector3().subVectors(c, a))
      .length();
    left += (twice / 2) * per;
    while (left > draw()) {
      left--;
      let u = draw();
      let v = draw();
      if (u + v > 1) {
        u = 1 - u;
        v = 1 - v;
      }
      const w = 1 - u - v;
      const { x, y, z } = new Vector3()
        .addScaledVector(a, w)
        .addScaledVector(b, u)
        .addScaledVector(c, v);
      const mixed = (o: 0 | 1 | 2): number => i[o] * w + j[o] * u + k[o] * v;
      visit([x, y, z], normalized([mixed(0), mixed(1), mixed(2)]), draw);
    }
  }
}
