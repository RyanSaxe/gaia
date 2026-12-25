import { type Vec3, along, drawsFrom, fbm, lerp } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { R } from "../paint/light.ts";
import { garland } from "./climbing.ts";
import type { Site } from "./site.ts";
import { steps } from "./space.ts";
import type { Slope, Volume } from "./volumes.ts";

/** An edge that wisteria hangs from. */
interface Edge {
  readonly at: (share: number) => Vec3;
  readonly long: number;
  readonly out: Vec3;
  readonly self?: Volume;
}

/** The front of the porch, and about three in four of the eaves that still stand. */
function edgesOf(site: Site, draw: Draw): Edge[] {
  const { porch } = site.plan;
  const eaves: Edge[] = [];
  for (const v of site.plan.volumes) {
    if (v.round || v.beneath !== undefined || v.skin !== "wall") continue;
    if (site.ruinOf(v).gone >= 0.3) continue;
    const joiner = site.joiner(v.frame);
    for (const s of v.sides) {
      if (draw() >= 0.75) continue;
      const { reach, eave } = v.slopes[s] as Slope;
      eaves.push({
        at: (a) =>
          joiner.at(s * reach * 0.98, eave - 0.06, lerp(-v.l / 2, v.l / 2, a)),
        long: v.l,
        out: joiner.way(s, 0.2, 0),
        self: v,
      });
    }
  }
  if (porch === undefined || porch.isHood) return eaves;
  const { x0, x1, y, front } = porch;
  const before: Edge = {
    at: (a) => [lerp(x0 - 0.1, x1 + 0.1, a), y + 0.02, front + 0.25],
    long: x1 - x0,
    out: [0, 0.2, 1],
  };
  return [before, ...eaves];
}

function hangFrom(site: Site, edge: Edge, draw: Draw): void {
  const { seed, care, uses, shell } = site;
  const { at, long, out, self } = edge;
  garland(site, steps(16, at), seed + 661 + Math.trunc(long * 10), {
    per: 150,
    drop: 0.3,
    bare: 0.36,
    n: out,
    tone: 0.06,
    row: R.moss,
    ...(self && { self }),
  });
  const turn = Math.atan2(out[0], out[2]);
  for (let i = 0; i < long * (20 + 18 * care.tended); i++) {
    const a = draw();
    const p = at(a);
    const crowd = fbm(a * long * 0.7 + seed, long, 2);
    const drop = (0.32 + 0.5 * crowd) * (0.7 + 0.5 * draw());
    if (crowd < 0.34 || site.hides(p, self) || shell.shelters(p, self)) {
      continue;
    }
    uses.add("raceme", draw, {
      p: along(p, out, 0.12 * (draw() - 0.4)),
      turn: turn + wobble(draw, 1.4),
      size: drop / 0.5,
      mark: 1,
      row: R.violet,
      tone: 0,
    });
  }
}

/** Wisteria: long violet flowers hanging clear of the eaves. */
export function hangWisteria(site: Site): void {
  if (site.like.climber !== "wisteria" || site.care.broken > 0.8) return;
  const draw = drawsFrom(site.seed + 660);
  for (const edge of edgesOf(site, draw)) hangFrom(site, edge, draw);
}
