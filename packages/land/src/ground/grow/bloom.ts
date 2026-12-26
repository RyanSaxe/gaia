// Wildflowers. Every flower keeps company: one kind fills a drift some strides across,
// thick at its heart and ragged at its edge, and bare green lies between it and the
// next.

import { R } from "@gaia/forms";
import { clamp, fbm, lerp, noise, smooth } from "@gaia/numbers";
import type { Draw } from "../../relief/stones.ts";
import {
  COVERS,
  type Cover,
  type Flower,
  MANNERS,
  type Row,
} from "../covers.ts";
import { dice, gathered, isIn, scattered } from "../dice.ts";
import { type Spot, byCare } from "../field.ts";
import { bunch, bunchOf } from "../plants/flowers.ts";
import { ROUND } from "../plants/put.ts";
import { rowOf } from "../skin.ts";
import { type Plot, type Stand, lookOf } from "./plot.ts";

/** A bunch that is to stand somewhere. */
interface Bunch {
  /** Its cover and its place in that cover's list of flowers. */
  readonly cover: Cover;
  readonly k: number;
  readonly row: Row;
  readonly look: number;
  /** How much of a bunch it is. */
  readonly full: number;
}

const flowerOf = ({ cover, k }: Pick<Bunch, "cover" | "k">): Flower =>
  MANNERS[cover].flowers[k] as Flower;

/** Puts down a bunch with its heart at a place. Few flowers are left on dry land, and those grow low. */
function bunchOn(plot: Plot, { s, e }: Stand, own: Bunch, draw: Draw): void {
  if (draw() < Math.max(0.45 * s.dry, 1.6 * s.dead)) return;
  const f = flowerOf(own);
  const leaf = draw() < 0.6 ? "moss" : rowOf(e, s, 0.3);
  const at = {
    ...plot.lying(s, 0.3, (draw() - 0.5) * 2, e.tone, leaf),
    size:
      (f.form === "star" ? 1 : 1 - 0.5 * s.mown) *
      lerp(0.9, 1.12, draw()) *
      (1 - 0.2 * s.dry),
  };
  const { look } = own;
  const full = own.full * (1 - 0.5 * s.dry);
  const key = `${own.cover}-${own.k}`;
  bunch(plot.planter, key, f, { look, full }, at, R[own.row]);
}

/** One of the flowers of a cover, each as likely as it is spread. */
function whichOf(kinds: readonly Flower[], share: number): number {
  let left = share * kinds.reduce((sum, f) => sum + f.spread, 0);
  for (const [k, f] of kinds.entries()) {
    left -= f.spread;
    if (left <= 0) return k;
  }
  return kinds.length - 1;
}

/** One drift of a flower while its bunches are thrown. */
interface Drift extends Pick<Bunch, "cover" | "k" | "row"> {
  readonly x: number;
  readonly z: number;
  readonly turn: number;
  /** Half its length and half its width, in meters. */
  readonly long: number;
  readonly wide: number;
  /** How many flowers it has. */
  readonly many: number;
  readonly look: number;
}

/** They grow in bunches, crowded at the heart of the drift and looser at its edge. None stands by itself. */
function driftOn(plot: Plot, drift: Drift, draw: Draw): void {
  const { q, seed } = plot;
  const { cover, turn, long, wide, many } = drift;
  const c = COVERS.indexOf(cover);
  const most = bunchOf(flowerOf(drift));
  const bunches = Math.max(1, Math.round(many / 9));
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  for (let i = 0; i < bunches; i++) {
    const out = Math.sqrt(-2 * Math.log(1 - draw() * 0.9)) * 0.44;
    const a = draw() * ROUND;
    const u = out * Math.cos(a) * long;
    const wave = Math.sin(out * Math.cos(a) * long * 0.9 + turn * 9);
    const v = out * Math.sin(a) * wide + 0.35 * wide * wave;
    const x = drift.x + u * cos - v * sin;
    const z = drift.z + u * sin + v * cos;
    if (!isIn(q, x, z)) continue;
    const g = plot.stand(x, z, 0.1);
    if (g === undefined || (g.s.covers[c] as number) <= 0.3) continue;
    if (g.e.bare >= 0.6) continue;
    const own = dice(seed, Math.round(x * 50), Math.round(z * 50), 101);
    const full = clamp((many / bunches / most) * lerp(0.7, 1.3, own()));
    const look = (drift.look + i * 5) % 16;
    bunchOn(plot, g, { ...drift, look, full }, own);
  }
}

function driftsOn(plot: Plot, cover: Cover): void {
  const kinds = MANNERS[cover].flowers;
  if (kinds.length === 0) return;
  const c = COVERS.indexOf(cover);
  gathered(plot.q, plot.seed, 8.4, 7.5, 100 + c * 10, (x, z, draw) => {
    const chance = draw();
    const turn = 0.4 + 0.9 * (draw() - 0.5);
    const size = draw();
    const which = draw();
    const hue = draw();
    const home = plot.field.spot(x, z, 0);
    // Whole fields run to flower and others stay quiet green, so a hillside has a rhythm.
    const field = smooth(0.34, 0.6, fbm(x / 21 + 90, z / 17 + 41, 2));
    const rich = clamp(field + 0.8 * home.flowers);
    if ((home.covers[c] as number) < 0.3) return;
    if (chance > lerp(0.3, 0.9, rich)) return;
    const k = whichOf(kinds, which);
    const f = kinds[k] as Flower;
    const long = f.reach * (0.7 + 0.9 * size * size) + 0.5;
    const drift: Drift = {
      cover,
      k,
      row: f.rows[Math.floor(hue * f.rows.length)] as Row,
      x,
      z,
      turn,
      long,
      wide: long * (0.42 + 0.25 * draw()),
      many:
        byCare(f.many, home.quality) *
        lerp(2.4, 4.8, size) *
        lerp(1, 1.7, rich) *
        (1 - 0.8 * home.mown * (f.form === "star" ? 0 : 1)),
      look: Math.floor(16 * hue),
    };
    driftOn(plot, drift, draw);
  });
}

/** The place in its cover's list of a tall flower that stands at a spot, if it has any. */
function tallAt({ x, z, cover, quality }: Spot): number | undefined {
  const tall = MANNERS[cover].flowers.flatMap((f, k) =>
    f.form !== "star" && byCare(f.many, quality) > 0 ? [k] : [],
  );
  return tall[Math.floor(noise(x / 2.3 + 7, z / 2.3 + 90) * tall.length)];
}

/** The tallest of them stand along the ways, where they frame whoever walks there. */
function besideWaysOn(plot: Plot): void {
  const { field, ways } = plot;
  scattered(plot.q, plot.seed, 0.62, 60, (x, z, draw) => {
    const near = Math.max(ways.verge(x, z), 0.7 * field.one("nook", x, z));
    const roll = draw();
    const which = draw();
    const company = smooth(0.45, 0.62, fbm(x / 1.9 + 33, z / 1.9 + 51, 2));
    if (roll > 0.5 * near * company) return;
    const g = plot.stand(x, z);
    if (g === undefined || g.s.village > 0.4 || g.s.mown > 0.4) return;
    if (which > 0.35 + 0.65 * g.s.quality) return;
    const k = tallAt(g.s);
    if (k === undefined) return;
    const { cover } = g.s;
    const f = flowerOf({ cover, k });
    const look = lookOf(g.s, 0.62, 15, draw);
    const [row] = f.rows as [Row];
    bunchOn(plot, g, { cover, k, row, look, full: 3.3 / bunchOf(f) }, draw);
  });
}

export function flowersOn(plot: Plot): void {
  for (const cover of COVERS) driftsOn(plot, cover);
  besideWaysOn(plot);
}
