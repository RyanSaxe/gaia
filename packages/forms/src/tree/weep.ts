import { type Vec3, add, dot, lerp, smooth, totalOf } from "@gaia/numbers";
import { SUNUP } from "../paint/light.ts";
import type { Ask } from "./bole.ts";
import { reachOf } from "./growth.ts";
import type { Leafing, Lobe } from "./leafing.ts";
import { lock } from "./withes.ts";

/** Leaves to a lock of withes. */
const EACH = 130;

/** Hangs withes from the edge of every mass of a willow, almost to the grass. */
export function weep(
  ask: Ask,
  lobes: readonly Lobe[],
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
      const top = add(c, [
        Math.cos(a) * r[0] * 0.9,
        r[1] * (0.55 * draw() - 0.35),
        Math.sin(a) * r[0] * 0.9,
      ]);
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
        wide: 0.2 * Math.sqrt(H / 9),
      });
    }
  }
}
