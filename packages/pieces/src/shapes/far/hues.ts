import type { Body } from "./body.ts";

/** Numbers a point: its tone, the share of its second ramp, the shares of four ramps, each times the surface it was found on, which comes last. */
const WIDE = 7;
/** The price of joining points painted differently: moss at the foot of a wall must not be drawn up over it. */
const PAINT = 10;

/** The paint round every point. */
export class Hues {
  readonly #sums: Float64Array;
  readonly #size: number;

  constructor(body: Body) {
    const { corners, how } = body;
    this.#size = how.size;
    this.#sums = new Float64Array(body.points * WIDE);
    const n = [0, 0, 0];
    for (let t = 0; t < body.count; t++) {
      if (!body.stays(t)) continue;
      const w = body.cross(t, n) / 6;
      for (let k = 0; k < 3; k++) {
        const c = body.corner(t, k);
        const o = body.point(t, k) * WIDE;
        const add = (j: number, v: number): void => {
          this.#sums[o + j] = (this.#sums[o + j] as number) + v;
        };
        add(0, w * 3 * (corners.tone[c] as number));
        add(1, (w * (corners.mix[c] as number)) / 255);
        for (let j = 0; j < 4; j++) {
          if (corners.share === undefined) break;
          add(2 + j, (w * (corners.share[c * 4 + j] as number)) / 255);
        }
        add(6, w);
      }
    }
  }

  #sum(point: number, j: number): number {
    return this.#sums[point * WIDE + j] as number;
  }

  /** What it costs that two points are painted differently. */
  unlike(a: number, b: number): number {
    const [u, w] = [this.#sum(a, 6), this.#sum(b, 6)];
    if (u === 0 || w === 0) return 0;
    let off = 0;
    for (let j = 0; j < 6; j++) {
      off += (this.#sum(a, j) / u - this.#sum(b, j) / w) ** 2;
    }
    return PAINT * off * Math.min(u, w) * this.#size * this.#size;
  }

  join(a: number, b: number): void {
    for (let j = 0; j < WIDE; j++) {
      this.#sums[a * WIDE + j] = this.#sum(a, j) + this.#sum(b, j);
    }
  }
}
