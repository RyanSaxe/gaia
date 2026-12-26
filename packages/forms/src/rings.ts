import type { Vec3 } from "@gaia/numbers";
import { Vector3 } from "./three.ts";

/** A place on a line, and two ways square to it and to each other. */
export interface Frame {
  readonly at: Vector3;
  readonly a: Vector3;
  readonly b: Vector3;
}

/** Lays `sides` points round every place of a line, and joins them into a skin. The rings begin beside `ref` and never twist. `ring` is asked a share of the way along, and gives the points round it. */
export function skinned(
  line: readonly Vec3[],
  sides: number,
  ref: Vec3,
  ring: (t: number, frame: Frame) => (s: number) => Vec3,
): { readonly points: Vec3[]; readonly index: number[] } {
  const n = line.length;
  const at = (i: number): Vector3 =>
    new Vector3(...(line[Math.min(Math.max(0, i), n - 1)] as Vec3));
  const points: Vec3[] = [];
  const index: number[] = [];
  let beside = new Vector3(...ref);
  for (let i = 0; i < n; i++) {
    const way = at(i + 1)
      .sub(at(i - 1))
      .normalize();
    const a = new Vector3().crossVectors(way, beside).normalize();
    const b = new Vector3().crossVectors(way, a);
    beside = new Vector3().crossVectors(a, way);
    const round = ring(i / (n - 1), { at: at(i), a, b });
    for (let s = 0; s < sides; s++) {
      points.push(round(s));
      if (i === n - 1) continue;
      const e = i * sides + s;
      const f = i * sides + ((s + 1) % sides);
      index.push(e, f, e + sides, f, f + sides, e + sides);
    }
  }
  return { points, index };
}
