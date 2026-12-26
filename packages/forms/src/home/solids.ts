import type { Block, Post } from "../form.ts";
import type { Site } from "./site.ts";
import { placeIn } from "./space.ts";
import type { Volume } from "./volumes.ts";
import type { Wall } from "./walls.ts";

/** The pieces of a broken wall between its doorways, so one can go in and look up at the sky. */
function piecesOf(site: Site, wall: Wall): Block[] {
  const { elements: e } = wall.frame;
  const doors = site
    .holesIn(wall)
    .flatMap(({ cut }) => (cut && cut.y0 < 0.4 ? [cut] : []))
    .toSorted((a, b) => a.x0 - b.x0);
  return (wall.runs ?? []).flatMap(([from, to]) => {
    let x = from;
    const out: Block[] = [];
    for (const { x0, x1 } of [...doors, { x0: to, x1: to }]) {
      const m = (x + x0) / 2;
      if (x0 - x > 0.15) {
        out.push({
          at: [
            e[12] + e[0] * m - e[8] * 0.17,
            0.9,
            e[14] + e[2] * m - e[10] * 0.17,
          ],
          half: [(x0 - x) / 2, 0.9, 0.2],
          turn: Math.atan2(e[8], e[0]),
        });
      }
      x = Math.max(x, x1);
    }
    return out;
  });
}

function standing(site: Site, v: Volume): (Post | Block)[] {
  if (v.skin === "posts") return [];
  if (v.round) return [{ at: [v.x, 0, v.z], radius: v.radius, height: v.h }];
  if (site.isBroken(v)) {
    return site.walls
      .filter(({ volume }) => volume === v)
      .flatMap((wall) => piecesOf(site, wall));
  }
  const { elements: e } = v.frame;
  return [
    {
      at: [v.x + e[0] * v.cx, v.h / 2, v.z + e[2] * v.cx],
      half: [v.w / 2, v.h / 2, v.l / 2],
      turn: v.turn,
    },
  ];
}

/** What stops a walker: a whole house, but in a ruin only what stands. */
export function solidsOf(site: Site): (Post | Block)[] {
  const { volumes, stacks } = site.plan;
  const hearths = stacks.flatMap(({ on, x, z }): Post[] => {
    if (!site.isBroken(on)) return [];
    const p = placeIn(on.frame, x, 0, z);
    return [{ at: [p[0], 0, p[2]], radius: 0.7, height: 4 }];
  });
  return [...volumes.flatMap((v) => standing(site, v)), ...hearths];
}
