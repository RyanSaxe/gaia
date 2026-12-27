// The faces that are drawn of a piece, as triangles, and those of them that are stones
// on a square of land.

import { RAMPS } from "@gaia/palettes";
import { type Look, type Shape, type Shapes, trianglesOf } from "@gaia/pieces";

/** A face is seen from the side its corners run round counterclockwise. */
export interface Stones {
  /** Three numbers for each corner. */
  readonly corners: Float32Array;
  /** Three corners for each triangle. */
  readonly triangles: Uint32Array;
}

const [STONE, CLAY] = [RAMPS.indexOf("stone"), RAMPS.indexOf("clay")];

/** Only cliffs are painted from these two ramps first, and a coarser level is for eyes far off. */
const isStone = ({ style, error = 0 }: Shape): boolean =>
  style.rows?.[0] === STONE && style.rows[1] === CLAY && error <= 0;

export function facesIn({ shapes, pools }: Shapes): Stones {
  const corners: number[] = [];
  const triangles: number[] = [];
  for (const shape of shapes) {
    const pool = pools[shape.pool];
    if (pool === undefined) {
      throw new Error("A shape names no list of corners.");
    }
    const { low, step, up, stride } = pool;
    const bytes = pool.corners;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    /** The number that a corner of the pool got here, and one more. */
    const known = new Uint32Array(shape.corners);
    for (const corner of Array.from(trianglesOf(shape))) {
      if (known[corner] === 0) {
        known[corner] = corners.length / 3 + 1;
        const at = (axis: number): number =>
          view.getUint16(corner * stride + axis * 2, true);
        corners.push(
          low[0] + at(0) * step,
          low[1] + at(1) * up,
          low[2] + at(2) * step,
        );
      }
      triangles.push((known[corner] as number) - 1);
    }
  }
  return {
    corners: Float32Array.from(corners),
    triangles: Uint32Array.from(triangles),
  };
}

/** The stones of a square, unless it has none. */
export function stonesIn({ shapes, pools }: Look): Stones | undefined {
  const stones = facesIn({ shapes: shapes.filter(isStone), pools });
  return stones.triangles.length === 0 ? undefined : stones;
}
