// Short lawn, the shade in the hollows of all grass, and the tussocks that stand in it.

import { turned } from "@gaia/forms";
import { clamp, fbm, lerp, noise, smooth } from "@gaia/numbers";
import { type Draw, UP } from "../../relief/stones.ts";
import type { Row } from "../covers.ts";
import { dice, gathered, isIn, scattered } from "../dice.ts";
import { type Spot, byCare } from "../field.ts";
import { LOOKS, SITE } from "../plants/grass.ts";
import { NAP, NAPS, nap, napShade, shade, tussock } from "../plants/lawn.ts";
import { lookAt } from "../plants/put.ts";
import { leafy, rowOf, ruling } from "../skin.ts";
import { PLOT, bankOf } from "./long.ts";
import {
  type Plot,
  type Stand,
  comb,
  lookOf,
  mannerOf,
  meanOf,
} from "./plot.ts";

/** One of the sixteen sites of a large plot of lawn. */
interface Site {
  readonly g: Stand;
  readonly px: number;
  readonly pz: number;
  /** How closely long grass stands on it, and how much of it is lawn. */
  readonly full: number;
  readonly lawn: number;
  readonly row: Row;
}

function siteAt(plot: Plot, px: number, pz: number): Site | undefined {
  const g = plot.stand(px, pz);
  if (g === undefined) return undefined;
  const { s, e } = g;
  const full = bankOf(plot, s, e);
  const isLawn = s.wet <= 0.8 && e.bare <= 0.3 && leafy(s) <= 0.35;
  const floor = lerp(0.8, 0.18, clamp(s.dry * 0.45 + s.dead * 0.55));
  const much = Math.max(byCare(mannerOf(s).lawn, s.quality), s.mown, floor);
  return {
    g,
    px,
    pz,
    full,
    lawn: isLawn ? much * (1 - e.bare) * (1 - 0.85 * full) : 0,
    row: ruling(e) ?? rowOf(e, s, 0),
  };
}

/** The ramp that most of the lawn wears, and how much of it does. */
function mostOf(sites: readonly Site[]): readonly [row: Row, share: number] {
  const rows = new Map<Row, number>();
  for (const { row, lawn } of sites) rows.set(row, (rows.get(row) ?? 0) + lawn);
  return [...rows].toSorted((a, b) => b[1] - a[1])[0] as [Row, number];
}

/** How far the land rises or falls from where a part lies, at its corners `reach` meters out, in meters. */
function bendAt(plot: Plot, x: number, z: number, reach: number): number {
  const { height } = plot.field.ground;
  const { turn, sag } = plot.lying(plot.field.spot(x, z), reach, 0, 0);
  const n = turned(UP, turn);
  const y = height(x, z);
  const off = (a: number, b: number): number => {
    const lies =
      y - ((a * n[0] + b * n[2]) * reach) / n[1] - sag * 2 * reach * reach;
    return Math.abs(height(x + a * reach, z + b * reach) - lies);
  };
  return Math.max(off(1, 1), off(1, -1), off(-1, 1), off(-1, -1));
}

/** Whether lawn lies calm, as mown grass does. */
const isCalm = ({ x, z, mown }: Spot): boolean =>
  Math.max(mown, smooth(0.5, 0.66, fbm(x / 6 + 12, z / 5 + 80, 2))) > 0.5;

/** Whether a large plot is one thing, so that one part can cover all of it. */
function isWhole(
  plot: Plot,
  open: readonly Site[],
  x: number,
  z: number,
): boolean {
  if (open.length < 16) return false;
  const tones = open.map((site) => site.g.e.tone);
  const lawn = open.reduce((sum, site) => sum + site.lawn, 0);
  return (
    Math.max(...tones) - Math.min(...tones) < 0.05 &&
    mostOf(open)[1] > 0.7 * lawn &&
    bendAt(plot, x, z, NAP * 0.4) < 0.075
  );
}

/** How small parts of lawn fill a large plot. */
interface Filling {
  readonly x: number;
  readonly z: number;
  readonly i: number;
  readonly j: number;
  readonly yaw: number;
  /** The size of its marks, which is less where it is mown. */
  readonly mark: number;
  readonly isSmooth: boolean;
}

/** Where a way, a wall or another grass cuts a large plot, small parts fill what is left. */
function fill(
  plot: Plot,
  open: readonly Site[],
  { x, z, i, j, yaw, mark, isSmooth }: Filling,
  draw: Draw,
): void {
  for (const a of [0, 1]) {
    for (const b of [0, 1]) {
      const four = open.filter(
        (site) => site.px > x === (a === 1) && site.pz > z === (b === 1),
      );
      const all = four.reduce((sum, site) => sum + site.lawn, 0) / 4;
      // A few blades are not worth a part: fewer parts stand, each with more.
      const some = Math.max(all, 0.6);
      if (four.length < 4 || draw() > all / some) continue;
      const here = plot.field.spot(x + (a - 0.5) * PLOT, z + (b - 0.5) * PLOT);
      const tone = meanOf(four.map((site) => site.g.e.tone));
      const look = lookAt(2 * i + a, 2 * j + b, NAPS, draw);
      nap(plot.planter, false, isSmooth, look, {
        ...plot.lying(here, SITE, yaw, tone, mostOf(four)[0]),
        full: clamp(some),
        mark,
      });
    }
  }
}

/** Short lawn, and the shade in the hollows of all grass, which lies on the earth as a soft wash. */
export function lawnOn(plot: Plot): void {
  const { planter, field } = plot;
  plot.plots(NAP, 34, (x, z, draw, i, j) => {
    const open = Array.from({ length: 16 }, (_, k) =>
      siteAt(
        plot,
        x + ((k % 4) - 1.5) * SITE,
        z + (Math.floor(k / 4) - 1.5) * SITE,
      ),
    ).filter((site) => site !== undefined);
    const [first] = open;
    if (first === undefined) return;
    const look = lookAt(i, j, NAPS, draw);
    const yaw = comb(draw) * 0.7;
    const isSmooth = isCalm(first.g.s);
    const middle = field.spot(x, z);
    const mark = lerp(1, 0.7, middle.mown);
    const lawn = meanOf(open.map((site) => site.lawn));
    const tone = meanOf(open.map((site) => site.g.e.tone));
    if (!isWhole(plot, open, x, z)) {
      fill(plot, open, { x, z, i, j, yaw, mark, isSmooth }, draw);
    } else if (lawn > 0.12) {
      nap(planter, true, isSmooth, look, {
        ...plot.lying(middle, NAP * 0.4, yaw, tone, mostOf(open)[0]),
        full: clamp(lawn),
        mark,
      });
    }
    // The shade is worth its part only where the whole plot is open, and it must not lie on a way or on water.
    if (open.length < 16) return;
    const under = rowOf(first.g.e, first.g.s, 0.3);
    const here = plot.lying(middle, NAP * 0.4, yaw, tone, under);
    const long = meanOf(open.map((site) => site.full));
    if (lawn > 0.12) {
      napShade(planter, isSmooth, look, { ...here, full: clamp(lawn) });
    }
    if (long > 0.12) {
      const dark = { ...here, tone: here.tone - 0.13, full: clamp(long) };
      shade(planter, look, dark);
    }
  });
}

/** One tussock: how wide it is from its middle and how tall. One by water is turned `toward` it and leans out over the edge. */
interface Tussock {
  readonly wide: number;
  readonly tall: number;
  readonly toward?: number;
}

function tussockOn(
  plot: Plot,
  { s, e }: Stand,
  look: number,
  draw: Draw,
  { wide, tall, toward }: Tussock,
): void {
  const row = rowOf(e, s, draw());
  const yaw = toward ?? comb(draw);
  const tone = e.tone + 0.03 * (draw() - 0.5);
  tussock(plot.planter, tall / wide, toward !== undefined, look, {
    ...plot.lying(s, wide, yaw, tone, row),
    size: wide,
  });
}

/** Whether a tussock may stand there: on open lawn, and not in long grass. */
const isOpen = (plot: Plot, { s, e }: Stand): boolean =>
  s.mown <= 0.25 &&
  s.shade <= 0.6 &&
  s.village <= 0.7 &&
  bankOf(plot, s, e) <= 0.6;

/** On open lawn tussocks stand in families, large ones close together and small ones strayed, with clear turf for many strides between. */
function familiesOn(plot: Plot): void {
  const { q, seed } = plot;
  gathered(q, seed, 8.5, 4, 90, (x0, z0, draw) => {
    const chance = draw();
    const size = draw();
    const turn = 3.14 * draw();
    if (chance > 0.55) return;
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    for (let i = 0; i < 4 + Math.floor(7 * size); i++) {
      const u = (draw() + draw() - 1) * lerp(1.4, 2.8, size);
      const v = (draw() + draw() - 1) * 0.9;
      const x = x0 + u * cos - v * sin;
      const z = z0 + u * sin + v * cos;
      const big = draw();
      if (!isIn(q, x, z)) continue;
      const g = plot.stand(x, z, 0.02);
      if (g === undefined || !isOpen(plot, g)) continue;
      const k =
        lerp(0.55, 1.1, big) * (1 - 0.35 * Math.min(1, Math.abs(u) / 2.8));
      const tall = 1.7 * byCare(mannerOf(g.s).tall, g.s.quality);
      const own = dice(seed, Math.round(x * 50), Math.round(z * 50), 91);
      tussockOn(plot, g, (Math.floor(12 * size) + i * 5) % LOOKS, own, {
        wide: 0.36 * k,
        tall: Math.max(0.2, tall) * 1.25 * k,
      });
    }
  });
}

/** Along water they lean out over the edge in uneven clumps and hide the bare rim. */
function watersideOn(plot: Plot): void {
  scattered(plot.q, plot.seed, 0.5, 92, (x, z, draw) => {
    const chance = draw();
    if (plot.field.one("wet", x, z) <= 0.72) return;
    const g = plot.stand(x, z, 0.02);
    const clump =
      0.7 * noise(x / 2.2 + 31, z / 2.2 + 12) +
      0.3 * noise(x / 0.7, z / 0.7 + 9);
    if (g === undefined || chance > 0.85 * smooth(0.34, 0.5, clump)) return;
    const look = lookOf(g.s, 0.5, 10, draw);
    const wide = 0.2 + 0.16 * draw();
    const tall = 0.2 + 0.24 * draw() * draw() + 0.1 * draw();
    const toward = Math.atan2(-g.s.n[2], g.s.n[0]);
    tussockOn(plot, g, look, draw, { wide, tall, toward });
  });
}

export function tussocksOn(plot: Plot): void {
  familiesOn(plot);
  watersideOn(plot);
}
