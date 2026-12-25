import { TAU, type Vec3, add, along, cross, onto, scale } from "@gaia/numbers";
import type { Company } from "../paint/touches.ts";

/** Draws a company in until it keeps to its stone all round, so nothing hangs in the air over an edge. A touch may stand out `over` meters and a fifth of itself. */
export const within =
  (out: (p: Vec3) => number, over: number) =>
  (c: Company): Company | undefined => {
    const { n, size } = c;
    const u = onto([1, 0.3, 0.2], n);
    const w = cross(n, u);
    const farthest = (
      p: Vec3,
      far: number,
    ): { readonly way: Vec3; readonly out: number } =>
      Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * TAU;
        const way = add(scale(u, Math.cos(a)), scale(w, Math.sin(a)));
        return { way, out: out(along(p, way, far)) };
      }).reduce((a, b) => (b.out > a.out ? b : a));
    let { p } = c;
    for (const k of [1, 0.85, 0.7, 0.55, 0.42]) {
      const wide = c.wide * k;
      const most = farthest(p, wide + 0.5 * size);
      if (most.out < Math.max(0, out(p)) + over + 0.2 * size) {
        return { ...c, p, wide };
      }
      p = along(p, most.way, -0.12 * c.wide);
    }
    return undefined;
  };
