import { type Vec3, add, dot, lerp, mix, smooth, totalOf } from "@gaia/numbers";
import { curve } from "../lines.ts";
import { R, SUNUP } from "../paint/light.ts";
import type { Ask } from "./bole.ts";
import { raised, reachOf } from "./growth.ts";
import type { Leafing, Lobe } from "./leafing.ts";
import { strand } from "./twigs.ts";
import { lock } from "./withes.ts";

/** Leaves to a lock of withes. */
const EACH = 130;

/** Finds the nearest branch/twig wood node to a desired lock anchor, and connects a woody shoot to it. */
function anchoredTop(ask: Ask, want: Vec3, nodes: readonly Vec3[]): Vec3 {
  let near: Vec3 | undefined;
  let distSq = Infinity;
  for (const node of nodes) {
    const dx = node[0] - want[0];
    const dy = node[1] - want[1];
    const dz = node[2] - want[2];
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= distSq) continue;
    distSq = d2;
    near = node;
  }
  if (near === undefined) return want;
  const dist = Math.sqrt(distSq);
  if (dist <= 0.06) return near;
  const top = dist > 0.36 ? mix(near, want, 0.36 / dist) : want;
  const mid = raised(mix(near, top, 0.5), 0.05 * Math.min(dist, 0.36));
  strand(ask, "canopy", curve([near, mid, top], 3), {
    half: (t) => lerp(0.011, 0.006, t),
    row: R.bark,
    tone: -0.14,
    stem: 0,
  });
  return top;
}

/** Hangs withes from wood-anchored shoots at the rim of every mass of a willow, almost to the grass. */
export function weep(
  ask: Ask,
  lobes: readonly Lobe[],
  nodes: readonly Vec3[],
  { under }: Leafing,
  full: number,
): void {
  const { H, W, leaves } = ask;
  const draw = ask.draw("withes");
  const rim = lobes.filter(({ c }) => reachOf(c) > 0.22 * W);
  const locks = Math.round((leaves * 0.66 * full) / EACH);
  const heavy = totalOf(rim.map((lobe) => lobe.r[0] * lobe.full));
  for (const { c, r, full: own } of rim) {
    const home = Math.atan2(c[2], c[0]);
    const away: Vec3 = [Math.cos(home), 0, Math.sin(home)];
    const open = dot([away[0] * 0.8, 0.25, away[2] * 0.8], SUNUP);
    const many = Math.max(1, Math.round((locks * r[0] * own) / heavy));
    for (let i = 0; i < many; i++) {
      const a = home + (draw() + draw() - 1) * 1.9;
      const want = add(c, [
        Math.cos(a) * r[0] * 0.85,
        r[1] * (0.5 * draw() - 0.3),
        Math.sin(a) * r[0] * 0.85,
      ]);
      const top = anchoredTop(ask, want, nodes);
      const far = Math.min(1, reachOf(top) / W);
      const room = top[1] - lerp(1.9, 0.25, far) * Math.min(1, H / 6);
      if (room < 0.4) continue;
      const sun = smooth(-0.75, 0.85, open + 0.3 * (draw() - 0.5));
      lock(ask, {
        top,
        out: away,
        long: room * (0.55 + 0.45 * draw()),
        n: EACH,
        seed: Math.trunc(draw() * 1e6),
        under,
        tone: 0.07,
        sun,
        size: H / 9,
        wide: 0.14 * Math.sqrt(H / 9),
      });
    }
  }
}
