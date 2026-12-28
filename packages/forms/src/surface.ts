// A surface as the page will hold it: places and normals in numbers of 32 bits, and
// triangles between them. It is moved and lit exactly as three.js moves and lights
// a geometry, so what is painted on it lies where it is drawn.

import { type Vec3, clamp } from "@gaia/numbers";
import { Matrix3, Matrix4, Vector3 } from "./three.ts";

/** Reads place or normal `i` into a vector. */
const read = (of: Float32Array, i: number, into: Vector3): Vector3 =>
  into.set(of[i * 3] as number, of[i * 3 + 1] as number, of[i * 3 + 2]);

const changed = (
  of: Float32Array,
  change: (v: Vector3) => Vector3,
): Float32Array => {
  const out = new Float32Array(of.length);
  const v = new Vector3();
  for (let i = 0; i < of.length / 3; i++) {
    const { x, y, z } = change(read(of, i, v));
    out[i * 3] = x;
    out[i * 3 + 1] = y;
    out[i * 3 + 2] = z;
  }
  return out;
};

const weldKey = (positions: Float32Array, vi: number): string =>
  `${Math.round((positions[vi * 3] as number) * 2000)},${Math.round((positions[vi * 3 + 1] as number) * 2000)},${Math.round((positions[vi * 3 + 2] as number) * 2000)}`;

function centroidOf(
  positions: Float32Array,
): readonly [number, number, number] {
  const count = positions.length / 3;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (let i = 0; i < count; i++) {
    cx += positions[i * 3] as number;
    cy += positions[i * 3 + 1] as number;
    cz += positions[i * 3 + 2] as number;
  }
  const inv = 1 / Math.max(1, count);
  return [cx * inv, cy * inv, cz * inv];
}

function faceBuckets(
  positions: Float32Array,
  index: readonly number[],
): {
  readonly faceN: Float32Array;
  readonly buckets: ReadonlyMap<string, readonly number[]>;
} {
  const fCount = index.length / 3;
  const faceN = new Float32Array(fCount * 3);
  const buckets = new Map<string, number[]>();
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (let t = 0; t < fCount; t++) {
    const i0 = index[t * 3] as number;
    const i1 = index[t * 3 + 1] as number;
    const i2 = index[t * 3 + 2] as number;
    read(positions, i0, a);
    read(positions, i1, b);
    read(positions, i2, c);
    c.sub(b);
    a.sub(b);
    c.cross(a);
    faceN[t * 3] = c.x;
    faceN[t * 3 + 1] = c.y;
    faceN[t * 3 + 2] = c.z;
    for (const vi of [i0, i1, i2]) {
      const k = weldKey(positions, vi);
      const list = buckets.get(k);
      if (list === undefined) buckets.set(k, [t]);
      else list.push(t);
    }
  }
  return { faceN, buckets };
}

function smoothNormalsOf(
  positions: Float32Array,
  index: readonly number[],
  creaseCos: number,
  radial: number,
): Float32Array {
  const [cx, cy, cz] = centroidOf(positions);
  const { faceN, buckets } = faceBuckets(positions, index);
  const out = new Float32Array(positions.length);
  const unitOf = (t: number): readonly [number, number, number] => {
    const nx = faceN[t * 3] as number;
    const ny = faceN[t * 3 + 1] as number;
    const nz = faceN[t * 3 + 2] as number;
    const l = Math.hypot(nx, ny, nz) || 1;
    return [nx / l, ny / l, nz / l];
  };
  const blendOne = (vi: number, fx: number, fy: number, fz: number): void => {
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (const ot of buckets.get(weldKey(positions, vi)) ?? []) {
      const [ox, oy, oz] = unitOf(ot);
      if (fx * ox + fy * oy + fz * oz < creaseCos) continue;
      sx += faceN[ot * 3] as number;
      sy += faceN[ot * 3 + 1] as number;
      sz += faceN[ot * 3 + 2] as number;
    }
    const sl = Math.hypot(sx, sy, sz) || 1;
    sx /= sl;
    sy /= sl;
    sz /= sl;
    if (radial > 0) {
      const rx = (positions[vi * 3] as number) - cx;
      const ry = (positions[vi * 3 + 1] as number) - cy;
      const rz = (positions[vi * 3 + 2] as number) - cz;
      const rl = Math.hypot(rx, ry, rz) || 1;
      sx = sx * (1 - radial) + (rx / rl) * radial;
      sy = sy * (1 - radial) + (ry / rl) * radial;
      sz = sz * (1 - radial) + (rz / rl) * radial;
      const nl = Math.hypot(sx, sy, sz) || 1;
      sx /= nl;
      sy /= nl;
      sz /= nl;
    }
    out[vi * 3] = sx;
    out[vi * 3 + 1] = sy;
    out[vi * 3 + 2] = sz;
  };
  for (let t = 0; t < index.length / 3; t++) {
    const [fx, fy, fz] = unitOf(t);
    for (let c = 0; c < 3; c++) {
      blendOne(index[t * 3 + c] as number, fx, fy, fz);
    }
  }
  return out;
}

/** The normals that follow from the triangles. Where several meet they are evened out by their areas. */
function normalsOf(
  positions: Float32Array,
  index: readonly number[],
): Float32Array {
  const sums = new Float32Array(positions.length);
  const [a, b, c, sum] = [
    new Vector3(),
    new Vector3(),
    new Vector3(),
    new Vector3(),
  ];
  for (let t = 0; t < index.length; t += 3) {
    const corners = index.slice(t, t + 3) as [number, number, number];
    read(positions, corners[0], a);
    read(positions, corners[1], b);
    read(positions, corners[2], c);
    c.sub(b);
    a.sub(b);
    c.cross(a);
    for (const v of corners) {
      read(sums, v, sum).add(c);
      sums[v * 3] = sum.x;
      sums[v * 3 + 1] = sum.y;
      sums[v * 3 + 2] = sum.z;
    }
  }
  return changed(sums, (v) => v.normalize());
}

export class Surface {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly index: readonly number[];
  /** Each place's own shift in value, where it has one. */
  readonly tone: Float32Array | undefined;
  /** Each place's cloth wind weight in [0, 1], where it has one. */
  readonly flex: Float32Array | undefined;

  constructor(
    positions: Float32Array,
    normals: Float32Array,
    index: readonly number[],
    tone?: Float32Array,
    flex?: Float32Array,
  ) {
    this.positions = positions;
    this.normals = normals;
    this.index = index;
    this.tone = tone;
    this.flex = flex;
  }

  /** A surface whose normals follow from its triangles. */
  static of(
    points: readonly Vec3[],
    index: readonly number[],
    tone?: readonly number[],
    flex?: readonly number[],
  ): Surface {
    const positions = Float32Array.from(points.flat());
    return new Surface(
      positions,
      normalsOf(positions, index),
      index,
      tone && Float32Array.from(tone),
      flex && Float32Array.from(flex, (v) => clamp(v)),
    );
  }

  /** How many places it has. */
  get count(): number {
    return this.positions.length / 3;
  }

  place(i: number): Vec3 {
    const { x, y, z } = read(this.positions, i, new Vector3());
    return [x, y, z];
  }

  normal(i: number): Vec3 {
    const { x, y, z } = read(this.normals, i, new Vector3());
    return [x, y, z];
  }

  /** The same surface, moved, turned and scaled. */
  under(matrix: Matrix4): Surface {
    const facing = new Matrix3().getNormalMatrix(matrix);
    return new Surface(
      changed(this.positions, (v) => v.applyMatrix4(matrix)),
      changed(this.normals, (v) => v.applyNormalMatrix(facing)),
      this.index,
      this.tone,
      this.flex,
    );
  }

  /** The same surface with per-vertex cloth wind weight in [0, 1]. */
  withFlex(
    flex: ArrayLike<number> | ((p: Vec3, i: number) => number),
  ): Surface {
    const weights =
      typeof flex === "function"
        ? Float32Array.from({ length: this.count }, (_, i) =>
            clamp(flex(this.place(i), i)),
          )
        : Float32Array.from(flex, (v) => clamp(v));
    return new Surface(
      this.positions,
      this.normals,
      this.index,
      this.tone,
      weights,
    );
  }

  shifted(x: number, y: number, z: number): Surface {
    return this.under(new Matrix4().makeTranslation(x, y, z));
  }

  scaled(x: number, y: number, z: number): Surface {
    return this.under(new Matrix4().makeScale(x, y, z));
  }

  turnedX(angle: number): Surface {
    return this.under(new Matrix4().makeRotationX(angle));
  }

  turnedY(angle: number): Surface {
    return this.under(new Matrix4().makeRotationY(angle));
  }

  turnedZ(angle: number): Surface {
    return this.under(new Matrix4().makeRotationZ(angle));
  }

  /** The same with every corner of every triangle a place of its own. */
  apart(): Surface {
    const pick = (of: Float32Array, wide: number): Float32Array => {
      const out = new Float32Array(this.index.length * wide);
      for (const [i, v] of this.index.entries()) {
        for (let k = 0; k < wide; k++) {
          out[i * wide + k] = of[v * wide + k] as number;
        }
      }
      return out;
    };
    return new Surface(
      pick(this.positions, 3),
      pick(this.normals, 3),
      Array.from({ length: this.index.length }, (_, i) => i),
      this.tone && pick(this.tone, 1),
      this.flex && pick(this.flex, 1),
    );
  }

  /** The same places with normals that follow from its triangles as they lie now. */
  relit(): Surface {
    return new Surface(
      this.positions,
      normalsOf(this.positions, this.index),
      this.index,
      this.tone,
      this.flex,
    );
  }

  /** Recomputes smooth normals by welding coincident vertices, averaging adjacent faces within `creaseCos`, and blending `radial` toward an outward pillow vector. */
  smoothRelit(creaseCos = 0.35, radial = 0.2): Surface {
    return new Surface(
      this.positions,
      smoothNormalsOf(this.positions, this.index, creaseCos, radial),
      this.index,
      this.tone,
      this.flex,
    );
  }
}

/** A sheet from a function of two numbers from 0 to 1, in `nu` by `nv` squares. */
export function gridOf(
  at: (u: number, v: number) => Vec3,
  nu: number,
  nv: number,
): Surface {
  const points: Vec3[] = [];
  const index: number[] = [];
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      points.push(at(i / nu, j / nv));
      if (i === nu || j === nv) continue;
      const a = j * (nu + 1) + i;
      const b = a + nu + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  return Surface.of(points, index);
}
