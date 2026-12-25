// What lies underfoot, and the stones and cracks of the earth.

import { MARK, R } from "@gaia/forms";
import {
  type Vec3,
  clamp,
  fbm,
  lerp,
  noise,
  oneOf,
  smooth,
} from "@gaia/numbers";
import type { Draw } from "../../relief/stones.ts";
import type { Row } from "../covers.ts";
import { scattered } from "../dice.ts";
import { levelOf } from "../even.ts";
import { byCare } from "../field.ts";
import { Masonry, type OnDome, boulderLine } from "../masonry.ts";
import { LOOKS, SITE } from "../plants/grass.ts";
import { sprig } from "../plants/lawn.ts";
import { ROUND, lookAt } from "../plants/put.ts";
import {
  BED,
  CLOVERS,
  LITTER,
  clover,
  cracks,
  cushion,
  fallen,
  litter,
  petals,
} from "../plants/underfoot.ts";
import { barren, earthAt, leafy, rowOf } from "../skin.ts";
import { PLOT } from "./long.ts";
import {
  type Plot,
  type Stand,
  lookOf,
  mannerOf,
  peakOf,
  spin,
} from "./plot.ts";

/** A bed of fallen leaves: drifts of small leaves close in value to the floor they lie on, thinning into moss. */
function leavesOn(plot: Plot): void {
  plot.plots(BED, 56, (x, z, draw, i, j) => {
    const g = plot.stand(x, z, 0.5);
    if (g === undefined) return;
    const bed = 1.2 * leafy(g.s) - 0.15;
    if (bed <= 0.03) return;
    const look = lookAt(i, j, 20, draw);
    fallen(plot.planter, look, {
      ...plot.lying(g.s, BED / 2, spin(draw), g.e.tone, "soil"),
      into: R.bark,
      share: noise(x / 0.9 + 6, z / 0.9 + 60) < 0.5 ? 0.2 : 0.8,
      full: clamp(bed),
    });
  });
}

/** Whether something may lie on all of a plot. */
const isOpen = (plot: Plot, x: number, z: number): boolean =>
  [-1, 1].every((a) =>
    [-1, 1].every(
      (b) => plot.stand(x + a * 0.45, z + b * 0.45, 0.75) !== undefined,
    ),
  );

/** Litter, fallen blossom and clover. */
function crumbsOn(plot: Plot): void {
  const { planter, seed } = plot;
  plot.plots(PLOT, 51, (x, z, draw, i, j) => {
    const g = plot.stand(x, z, 0.75);
    if (g === undefined || !isOpen(plot, x, z)) return;
    const { s, e } = g;
    const manner = mannerOf(s);
    const at = plot.lying(s, SITE, spin(draw), e.tone);
    const crumbs =
      (byCare(manner.litter, s.quality) + 14 * s.shade) *
      1.22 *
      smooth(0.3, 0.62, fbm(x / 1.7 + 77, z / 1.7 + 4, 2)) *
      PLOT *
      PLOT;
    if (crumbs > 0.7) {
      litter(planter, lookAt(i, j, 20, draw), {
        ...at,
        own: 0.6,
        tone: at.tone + levelOf(s, "soil"),
        row: R.soil,
        into: R.bark,
        share: 0.5,
        full: clamp(crumbs / LITTER),
      });
    }
    // Blossom drifts down and gathers in loose skeins.
    const skein = smooth(0.4, 0.66, fbm(x / 1.3 + 15, z / 1.1 + 27, 2));
    const blossom = s.petals * lerp(0.1, 1, skein);
    if (blossom > 0.02) {
      const look = lookAt(i, j, 20, draw);
      petals(planter, look, { ...at, tone: 0, full: clamp(blossom) });
    }
    const leaves =
      byCare(manner.clover, s.quality) *
      2.4 *
      smooth(0.42, 0.64, fbm(x / 2.1 + 61, z / 2.1 + seed, 2)) *
      PLOT *
      PLOT;
    if (leaves <= 0.7) return;
    const row = rowOf(e, s, 0.35 + 0.3 * draw());
    clover(planter, lookAt(i, j, 20, draw), {
      ...at,
      tone: e.tone + levelOf(s, row),
      row: R[row],
      full: clamp(leaves / CLOVERS),
    });
  });
}

const forMoss = ({ s }: Stand): number =>
  1.6 *
  smooth(0.36, 0.6, fbm(s.x / 3.3 + 7, s.z / 3.3 + 15, 2)) *
  smooth(0.12, 0.45, Math.max(s.shade, 0.8 * s.nook));

function mossOn(plot: Plot): void {
  const bed = { gap: 1.1, salt: 53, bare: 0.1, most: 1.6 } as const;
  plot.sow({ of: "moss", ...bed, favor: forMoss }, ({ s, e }, draw) => {
    const w = 0.24 + 0.55 * draw() * draw();
    const look = lookOf(s, 1.1, 20, draw);
    const yaw = spin(draw);
    const tone = e.tone + 0.03 * (draw() - 0.5);
    const at = plot.lying(s, w, yaw, tone, "moss");
    cushion(plot.planter, look, { ...at, size: w });
  });
}

/** What is seen only from close by. */
export function underfootOn(plot: Plot): void {
  leavesOn(plot);
  crumbsOn(plot);
  mossOn(plot);
}

/** One stone of a group: its middle, how wide it is, and how its length is turned. */
interface Stone {
  readonly x: number;
  readonly z: number;
  readonly a: number;
  readonly turn: number;
}

/** Broad touches of stone and lichen over the planes of a stone, and moss climbing from its shaded foot. */
function weather(
  { paint }: Plot,
  { a, turn }: Stone,
  top: OnDome,
  draw: Draw,
): void {
  for (let k = 0; k < 9; k++) {
    const isMoss = k > 5;
    const { p, n } = isMoss
      ? top(-0.72 + (draw() - 0.5) * 1.5, 0.8 + 0.2 * draw())
      : top(draw() * ROUND, 0.85 * Math.sqrt(draw()));
    const row: Row = isMoss
      ? "moss"
      : oneOf(["stone", "stone", "lichen", "slate"] as const, draw);
    paint.bags.stains.add({
      p,
      n,
      dir: [Math.cos(turn), 0, Math.sin(turn)],
      w: a * (0.3 + 0.3 * draw()),
      h: a * (0.16 + 0.14 * draw()),
      mark: MARK.dab,
      row: R[row],
      tone:
        (row === "slate" ? 0.02 : -0.16) +
        (isMoss ? 0.04 : 0) +
        (draw() - 0.5) * 0.1,
      face: 0,
      lift: 0.008,
      seed: draw(),
    });
  }
}

/** Grass closes round the foot of a stone, longest on a big one. */
function footOn(
  plot: Plot,
  { s, e }: Stand,
  { x: x0, z: z0, a }: Stone,
  draw: Draw,
): void {
  for (let k = 2 + Math.round(14 * a); k > 0; k--) {
    const u = draw() * ROUND;
    const m = 1.0 + 0.14 * draw();
    const x = x0 + Math.cos(u) * a * m;
    const z = z0 + Math.sin(u) * a * 0.9 * m;
    const look = lookAt(Math.floor(x / 0.15), Math.floor(z / 0.15), 20, draw);
    const tone = e.tone - 0.02 + 0.05 * draw();
    const row = rowOf(e, s, 0.3 * draw());
    sprig(plot.planter, 0.25, look, {
      ...plot.lying({ ...s, x, z }, 0.2, -u, tone, row),
      size: (0.05 + 0.28 * a) * (0.8 + 0.5 * draw()),
    });
  }
}

/** One group of stones: one large, two middling and a few chips. */
function groupOn(
  plot: Plot,
  stones: Masonry,
  home: Stand,
  [x0, z0]: readonly [number, number],
  draw: Draw,
): void {
  const isNear = plot.q.detail === 0;
  const long = draw() * ROUND;
  const big = 0.24 + 0.24 * draw();
  const sizes = [
    big,
    0.12 + 0.1 * draw(),
    0.1 + 0.08 * draw(),
    ...Array.from(
      { length: 2 + Math.floor(4 * draw()) },
      () => 0.035 + 0.04 * draw(),
    ),
  ];
  for (const [i, a] of sizes.entries()) {
    const t = long + (i % 2 === 1 ? 0 : 3.14) + (draw() - 0.5) * 1.5;
    const d = i === 0 ? 0 : (big + a) * (1.02 + (i > 2 ? 1.5 : 0.25) * draw());
    const x = x0 + Math.cos(t) * d;
    const z = z0 + Math.sin(t) * d;
    const turn = draw() * ROUND;
    const rise = a * (0.5 + 0.35 * draw());
    const deep = a * (0.66 + 0.25 * draw());
    const line = boulderLine(draw, a, deep, isNear ? 24 : 14);
    if (plot.ways.taken(x, z) > 0.1) continue;
    const { n, tone } = home.s;
    const up: Vec3 = [
      n[0] + (draw() - 0.5) * 0.24,
      1,
      n[2] + (draw() - 0.5) * 0.24,
    ];
    const at: Vec3 = [x, plot.field.ground.height(x, z) - 0.02, z];
    const top = stones.dome(
      line,
      { at, along: [Math.cos(turn), 0, Math.sin(turn)], up },
      "stone",
      -0.16 + tone * 0.5 + (draw() - 0.5) * 0.04,
      { rise, seed: draw() * 50, rings: isNear ? 7 : 4 },
    );
    if (!isNear) continue;
    const stone = { x, z, a, turn };
    if (i < 3) weather(plot, stone, top, draw);
    footOn(plot, home, stone, draw);
  }
}

/** Weathered stones lie in groups, with clear turf for many strides between. */
export function stonesOn(plot: Plot): void {
  const stones = new Masonry();
  const most = 2.6 * peakOf("stones");
  scattered(plot.q, plot.seed, 10, 54, (x, z, draw) => {
    const roll = draw();
    if (roll >= most) return;
    const home = plot.stand(x, z, 0.02);
    if (home === undefined) return;
    const { s } = home;
    if (roll > 2.6 * byCare(mannerOf(s).stones, s.quality)) return;
    groupOn(plot, stones, home, [x, z], draw);
  });
  stones.done(plot.paint);
}

/** Bare earth cracks as it dries. The nets lie close enough to meet, and stop where grass begins. */
export function cracksOn(plot: Plot): void {
  const { field, ways, planter } = plot;
  scattered(plot.q, plot.seed, 0.95, 77, (x, z, draw) => {
    if (field.one("dead", x, z) < 0.3) return;
    const s = field.spot(x, z);
    if (s.closed > 0.5 || ways.taken(x, z) > 0.1) return;
    if (draw() > smooth(0.5, 0.85, barren(s))) return;
    const look = lookOf(s, 0.95, LOOKS, draw);
    const tone = earthAt(s).tone + levelOf(s, "soil");
    cracks(planter, look, {
      ...plot.lying(s, 0.5, spin(draw), tone),
      size: 0.85 + 0.4 * draw(),
    });
  });
}
