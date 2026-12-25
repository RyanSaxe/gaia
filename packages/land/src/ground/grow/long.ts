// Long grass. There is one set of plants for every distance: from afar the same tufts
// stand, and the smallest marks of each go first.

import { clamp, fbm, lerp, noise, smooth } from "@gaia/numbers";
import type { Draw } from "../../relief/stones.ts";
import type { Row } from "../covers.ts";
import { type Spot, byCare } from "../field.ts";
import {
  HEADS,
  LOOKS,
  SITE,
  type Stand as Grass,
  bank,
  seeds,
  straws,
} from "../plants/grass.ts";
import { lookAt } from "../plants/put.ts";
import { type Earth, rowOf, ruling } from "../skin.ts";
import { type Plot, type Stand, comb, mannerOf, meanOf } from "./plot.ts";

/** Meters across the plot of one large part. */
export const PLOT = 2 * SITE;

/** How tall the grass stands: it comes in long drifts, waist-deep in one and thin in the next. */
const deepOf = (plot: Plot, s: Spot): number =>
  0.45 * plot.ways.verge(s.x, s.z) * (1 - s.village) +
  smooth(
    0.26,
    0.74,
    0.62 * fbm(s.x / 6.5 + 21, s.z / 4.6 + plot.seed, 2) +
      0.38 * noise(s.x / 1.4 + 8, s.z / 1.2),
  );

/** The same where ripe grass is never thin. */
function standingOf(plot: Plot, s: Spot): number {
  const deep = deepOf(plot, s);
  return mannerOf(s).base === "wild" ? lerp(0.5, 1, deep) : deep;
}

/** Grass gone to seed is ripe and living, with a little dead straw in it where nobody cares for it. */
export const seedy = (draw: Draw, { quality }: Spot): Row =>
  draw() < 0.08 * smooth(0.6, 0.12, quality) ? "straw" : "wild";

/** How much of the grass has died here, 0 to 1: whole clumps together. */
function dyingOf(s: Spot): number {
  const { straw, base } = mannerOf(s);
  const share = byCare(straw, s.quality) * (base === "wild" ? 1 : 0.6);
  if (share <= 0.01) return 0;
  const clump = noise(s.x / 1.7 + 60, s.z / 1.5 + 9);
  return clamp((0.1 + 0.66 * share - 0.6 * clump) / 0.4);
}

/** Neglected grass is not mown and not grazed, so rain and wind lay it over in swathes. */
const lodgedOf = ({ x, z, quality }: Spot): number =>
  smooth(0.55, 0.1, quality) *
  smooth(0.42, 0.62, fbm(x / 2.9 + 3, z / 2.3 + 71, 2));

/** How closely long grass stands, 0 to 1. It stands as a bank with an edge or not at all: a few tall blades over bare lawn read as scratches. */
export function bankOf(
  plot: Plot,
  s: Spot,
  e: Earth,
  deep = deepOf(plot, s),
): number {
  const { x, z, shade } = s;
  const low = clamp(Math.max(s.mown, 0.55 * shade, 1.4 * s.rock));
  const fringe =
    smooth(0.03, 0.12, shade) *
    smooth(0.36, 0.2, shade) *
    smooth(0.4, 0.52, noise(x / 2.7 + 17, z / 2.3 + 4)) *
    (1 - s.mown);
  const thick =
    byCare(mannerOf(s).thick, s.quality) *
    (1 - 0.42 * s.dead) *
    (1 - 0.92 * low) *
    lerp(0.6, 1.25, deep);
  const verge = 0.8 * plot.ways.verge(x, z) * (1 - s.village);
  const most = Math.max(thick, 0.85 * s.nook, 0.75 * fringe, verge);
  const ragged = 0.08 * (noise(x / 0.9 + 8, z / 0.9) - 0.5);
  return smooth(0.36, 0.44, ragged + most * (1 - 0.85 * e.bare));
}

/** A place where long grass stands, and how closely. */
interface Grown {
  readonly g: Stand;
  readonly px: number;
  readonly pz: number;
  readonly full: number;
}

/** Half the height of the long grass at a place that has it. */
function heightOf(plot: Plot, { g, full }: Grown, draw: Draw): number {
  const { s, low } = g;
  const tall =
    byCare(mannerOf(s).tall, s.quality) *
    lerp(0.68, 1.2, standingOf(plot, s)) *
    (1 - 0.6 * low) *
    (1 - 0.42 * s.dry) *
    (1 - 0.2 * s.dead);
  return (
    Math.max(tall, 0.066) * lerp(0.5, 1, full) +
    0.07 *
      Math.max(s.nook, 0.75 * plot.ways.verge(s.x, s.z) * (1 - s.village)) *
      (0.4 + 0.8 * draw())
  );
}

/** Where one spray of long grass stands, and its place among the plots. */
interface Spray {
  readonly x: number;
  readonly z: number;
  readonly i: number;
  readonly j: number;
}

function kindOf(here: Stand): Grass {
  if (mannerOf(here.s).base === "wild" && here.low === 0) return "ripe";
  const { cover } = here.s;
  return cover === "tall-meadow" || cover === "sedge" ? "deep" : "thin";
}

/** The greens that grow in a spray, the commonest first, and how many of four tufts have each. */
function greensOf(
  sites: readonly Grown[],
  draw: Draw,
  isWild: boolean,
  dead: number,
): [Row, number][] {
  const rows = new Map<Row, number>();
  for (const { g } of sites) {
    for (let k = 0; k < 4 / sites.length; k++) {
      const row =
        isWild && draw() < dead ? seedy(draw, g.s) : rowOf(g.e, g.s, draw());
      rows.set(row, (rows.get(row) ?? 0) + 1);
    }
  }
  return [...rows].toSorted((a, b) => b[1] - a[1]);
}

/** One spray of long grass over a plot or over one site of it, in one or two of the greens that grow there. */
function sprayOn(
  plot: Plot,
  sites: readonly Grown[],
  { x, z, i, j }: Spray,
  draw: Draw,
): void {
  const { planter } = plot;
  const n = sites.length > 1 ? 2 : 1;
  const { g } = sites[Math.floor(draw() * sites.length)] as Grown;
  const here = plot.stand(x, z) ?? g;
  const isWild = mannerOf(here.s).base === "wild";
  const full = meanOf(sites.map((site) => site.full));
  const height = meanOf(sites.map((site) => heightOf(plot, site, draw)));
  const dead = dyingOf(here.s);
  const tone = meanOf(sites.map((site) => site.g.e.tone));
  // Where two grasses meet, short tufts of either would be dots on the other.
  const isMixed = height < 0.13 && ruling(here.e) === undefined;
  const thin = (isMixed ? 0.45 : 1) * (1 - 0.35 * here.s.dry);
  const greens = greensOf(sites, draw, isWild, dead).slice(0, n);
  const all = greens.reduce((sum, [, w]) => sum + w, 0);
  const look = lookAt(i, j, LOOKS - 2, draw);
  const up = here.s.n;
  for (const [k, [row, w]] of greens.entries()) {
    bank(
      planter,
      {
        stand: kindOf(here),
        isLaid: lodgedOf(here.s) > 0.4,
        isThinned: full < 0.9,
        slope: Math.hypot(up[0], up[2]) / up[1],
        sites: n,
        height,
      },
      (look + k * 7) % LOOKS,
      {
        ...plot.lying(here.s, n * SITE * 0.6, comb(draw), tone, row),
        full: (full * thin * w) / all,
      },
    );
  }
  if (isWild) return;
  const straw = clamp((dead * full * n * n) / 4);
  const some = Math.max(straw, 0.4);
  if (draw() >= straw / some) return;
  const row = seedy(draw, here.s);
  const at = plot.lying(here.s, SITE, comb(draw), tone, row);
  straws(planter, height, look, { ...at, full: some });
}

/** Whether all the ground that a spray covers is free of ways, `half` meters to each side of its middle. */
const isClear = ({ ways }: Plot, x: number, z: number, half: number): boolean =>
  [
    [0, 0],
    [half, 0],
    [-half, 0],
    [0, half],
    [0, -half],
  ].every(([a, b]) => ways.taken(x + (a as number), z + (b as number)) < 0.4);

/** Whether long grass stands close and in one cover on all of a plot. */
const isAlike = (grown: readonly Grown[]): boolean =>
  grown.length === 4 &&
  grown.every(({ g, full }) => full > 0.6 && g.s.cover === grown[0]?.g.s.cover);

/** Long grass on a plot: one large spray where it is all one thing, and else one on each site that has any. */
function grassOn(
  plot: Plot,
  grown: readonly Grown[],
  { x, z, i, j }: Spray,
  draw: Draw,
): void {
  if (isAlike(grown) && isClear(plot, x, z, SITE)) {
    return sprayOn(plot, grown, { x, z, i, j }, draw);
  }
  for (const site of grown) {
    if (draw() >= site.full && site.full <= 0.6) continue;
    const at = {
      x: site.px + (draw() - 0.5) * 0.3,
      z: site.pz + (draw() - 0.5) * 0.3,
      i: 2 * i + (site.px > x ? 1 : 0),
      j: 2 * j + (site.pz > z ? 1 : 0),
    };
    if (isClear(plot, at.x, at.z, SITE * 0.4)) sprayOn(plot, [site], at, draw);
  }
}

/** The four sites of a plot. */
const CORNERS = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
] as const;

/** Long grass, and the seed heads that rise out of a bank of it and never stand singly over lawn. */
export function longOn(plot: Plot): void {
  plot.plots(PLOT, 11, (x, z, draw, i, j) => {
    const sites = CORNERS.map(([a, b]) => {
      const px = x + (a * SITE) / 2;
      const pz = z + (b * SITE) / 2;
      const g = plot.stand(px, pz);
      const full =
        g === undefined ? 0 : bankOf(plot, g.s, g.e, standingOf(plot, g.s));
      return { g, px, pz, full };
    });
    const grown = sites.filter((site): site is Grown => site.full > 0.02);
    if (grown.length === 0) return;
    grassOn(plot, grown, { x, z, i, j }, draw);
    const { g } = grown[Math.floor(draw() * grown.length)] as Grown;
    const company = meanOf(
      sites.map((site) =>
        site.g === undefined
          ? 0
          : deepOf(plot, site.g.s) *
            (1 - site.g.low) *
            smooth(0.6, 1, site.full),
      ),
    );
    const manner = mannerOf(g.s);
    const many =
      byCare(manner.seeds, g.s.quality) *
      (1 + 1.2 * g.s.dry) *
      0.9 *
      PLOT *
      PLOT *
      company;
    const some = Math.max(many, 3);
    if (grown.length <= 2 || draw() >= many / some) return;
    const row = seedy(draw, g.s);
    const at = plot.stand(x, z) ?? g;
    const look = lookAt(i, j, LOOKS - 2, draw);
    seeds(plot.planter, byCare(manner.tall, g.s.quality) * 3, look, {
      ...plot.lying(at.s, SITE, comb(draw), at.e.tone, row),
      full: clamp(some / HEADS),
    });
  });
}
