import type { Vec3 } from "@gaia/numbers";
import { Box } from "../../box.ts";

/** Heights in radians that a thing is looked at from, and ways round it. */
const LOOKS = [0.02, 0.3, 0.75] as const;
const ROUND = 8;
/** Places on a triangle that are asked whether anything lies before it. */
const ASKED = [
  [0.34, 0.33, 0.33],
  [0.7, 0.15, 0.15],
  [0.15, 0.7, 0.15],
  [0.15, 0.15, 0.7],
] as const;

/** All corners seen from one side, in pixels, and how near anything lies in each pixel. */
interface View {
  readonly wide: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly depth: Float32Array;
  readonly nearest: Float32Array;
}

/** The corners of a triangle as seen from there. */
type Shown = readonly [
  xa: number,
  ya: number,
  da: number,
  xb: number,
  yb: number,
  db: number,
  xc: number,
  yc: number,
  dc: number,
];

function shownIn({ x, y, depth }: View, three: Int32Array, t: number): Shown {
  const a = three[t * 3] as number;
  const b = three[t * 3 + 1] as number;
  const c = three[t * 3 + 2] as number;
  return [
    x[a],
    y[a],
    depth[a],
    x[b],
    y[b],
    depth[b],
    x[c],
    y[c],
    depth[c],
  ] as unknown as Shown;
}

/** Paints a triangle into the picture. */
function paint({ wide, nearest }: View, shown: Shown): void {
  const [xa, ya, da, xb, yb, db, xc, yc, dc] = shown;
  const whole = (xb - xa) * (yc - ya) - (xc - xa) * (yb - ya);
  if (Math.abs(whole) < 1e-6) return;
  const x0 = Math.max(0, Math.ceil(Math.min(xa, xb, xc)));
  const x1 = Math.min(wide - 1, Math.floor(Math.max(xa, xb, xc)));
  const y0 = Math.max(0, Math.ceil(Math.min(ya, yb, yc)));
  const y1 = Math.min(wide - 1, Math.floor(Math.max(ya, yb, yc)));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const q = ((x - xa) * (yc - ya) - (xc - xa) * (y - ya)) / whole;
      const w = ((xb - xa) * (y - ya) - (x - xa) * (yb - ya)) / whole;
      if (q < 0 || w < 0 || q + w > 1) continue;
      const z = da + (db - da) * q + (dc - da) * w;
      const o = y * wide + x;
      if (z < (nearest[o] as number)) nearest[o] = z;
    }
  }
}

/** Whether nothing lies before a triangle, by more than its own slant makes in a pixel. A small one may own no pixel, so it is asked at places of its own. */
function isShown({ wide, nearest }: View, shown: Shown, size: number): boolean {
  const [xa, ya, da, xb, yb, db, xc, yc, dc] = shown;
  const whole = (xb - xa) * (yc - ya) - (xc - xa) * (yb - ya);
  const slant =
    Math.abs(whole) < 1e-6
      ? size
      : (Math.abs((db - da) * (yc - ya) - (dc - da) * (yb - ya)) +
          Math.abs((dc - da) * (xb - xa) - (db - da) * (xc - xa))) /
        Math.abs(whole);
  const spare = 0.02 + Math.min(size, slant);
  return ASKED.some(([p, q, w]) => {
    const x = Math.round(xa * p + xb * q + xc * w);
    const y = Math.round(ya * p + yb * q + yc * w);
    const before = nearest[y * wide + x] as number;
    return da * p + db * q + dc * w <= before + spare;
  });
}

/** Which triangles show from outside: seen from all round into small pictures whose pixels are half of `size` wide. */
export function seenOf(
  places: Float64Array,
  three: Int32Array,
  size: number,
): Uint8Array {
  const at = (i: number): number => places[i] as number;
  const box = new Box();
  for (const c of three) box.hold(at(c * 3), at(c * 3 + 1), at(c * 3 + 2));
  const { low, high } = box;
  const [mx, my, mz] = low.map(
    (v, a) => (v + (high[a] as number)) / 2,
  ) as unknown as Vec3;
  const reach = Math.hypot(...box.size(0)) / 2 + 1e-3;
  const pixel = Math.max(size / 2, reach / 400);
  const wide = Math.ceil((2 * reach) / pixel) + 3;
  const count = places.length / 3;
  const view: View = {
    wide,
    x: new Float32Array(count),
    y: new Float32Array(count),
    depth: new Float32Array(count),
    nearest: new Float32Array(wide * wide),
  };
  const seen = new Uint8Array(three.length / 3);
  for (const up of LOOKS) {
    for (let r = 0; r < ROUND; r++) {
      const turn = ((r + up) / ROUND) * 2 * Math.PI;
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      const [cu, su] = [Math.cos(up), Math.sin(up)];
      view.nearest.fill(1e9);
      for (let i = 0; i < count; i++) {
        const x = at(i * 3) - mx;
        const y = at(i * 3 + 1) - my;
        const z = at(i * 3 + 2) - mz;
        const toward = x * s + z * c;
        view.x[i] = (x * c - z * s + reach) / pixel + 1;
        view.y[i] = (y * cu - toward * su + reach) / pixel + 1;
        view.depth[i] = -(y * su + toward * cu);
      }
      for (let t = 0; t < seen.length; t++) {
        paint(view, shownIn(view, three, t));
      }
      for (let t = 0; t < seen.length; t++) {
        if (seen[t] === 1) continue;
        if (isShown(view, shownIn(view, three, t), size)) seen[t] = 1;
      }
    }
  }
  return seen;
}
