// Tiles, slates, shingles and pantiles. Every course is there, soft and close in
// value, and drawn a little firmer in some passages.

import {
  type Vec3,
  along,
  clamp,
  cross,
  dot,
  drawsFrom,
  fbm,
  lerp,
  noise,
  scale,
  smooth,
  sub,
} from "@gaia/numbers";
import { type Draw, gapOf, wobble } from "../beds/chance.ts";
import { R } from "../paint/light.ts";
import { MARK, type Mark } from "../paint/marks.ts";
import { normalized } from "../paint/turns.ts";
import { TILES } from "./fabric.ts";
import type { RoofSheet } from "./roofsheet.ts";
import { oriented } from "./turns.ts";
import type { PartName } from "./uses.ts";

/** What one tile is like where it lies, and whether something sets it apart from its neighbors. */
interface Tile {
  readonly isSlipped: boolean;
  readonly isMended: boolean;
  readonly isMossy: boolean;
  /** How far it has turned to the second ramp, and how firmly it is drawn. */
  readonly far: number;
  readonly draw: number;
  readonly tone: number;
}

/** How firmly a tile is drawn. A mended one stands out. */
const drawnOf = ({ draw, isMended }: Tile): number => draw + (isMended ? 1 : 0);

/** A place on the slope, in meters along and down, and its reach either way. */
interface Place {
  readonly u: number;
  readonly v: number;
  readonly a: number;
  readonly b: number;
}

/** A tile's place: shares along and down the sheet, and the number of its course. */
type Spot = readonly [t: number, k: number, j: number];

/** The number of a tile, by its course and its place in it. Those of a run stand on the same places. */
const nameOf = (j: number, u: number): number =>
  j * 2 ** 16 + Math.round(u * 4);

class Courses {
  readonly #sheet: RoofSheet;
  readonly #draw: Draw;
  readonly #wide: number;
  readonly #course: number;
  readonly #lipDeep: number;
  readonly #rows: number;
  readonly #isPan: boolean;
  readonly #isRough: boolean;
  /** A mended place, in tiles that never quite matched. */
  readonly #patch: Place | undefined;
  /** Where neglect has torn the coat: one or two places low on a slope, each a run of tiles with a stepped edge, and nothing missing elsewhere. */
  readonly #torn: readonly Place[];
  /** Which way along the course is right, seen from outside. */
  readonly #right: 1 | -1;
  readonly #laid = new Set<number>();

  constructor(sheet: RoofSheet) {
    const { roofing, asked } = sheet;
    const { cover } = roofing.site.t;
    this.#sheet = sheet;
    this.#draw = drawsFrom(asked.seed * 7 + 1);
    [this.#wide, this.#course, this.#lipDeep] = roofing.tile;
    this.#rows = Math.max(2, Math.round(asked.deep / this.#course));
    this.#isPan = cover === "pantile";
    this.#isRough = cover === "shingle";
    const mend = drawsFrom(asked.seed * 3 + 8);
    this.#patch = this.#patchOf(mend);
    this.#torn = this.#tornOf(mend);
    const n = sheet.normal(0.5, 0.5);
    this.#right = cross(n, sheet.across(0.5, 0.5))[1] < 0 ? -1 : 1;
  }

  #patchOf(draw: Draw): Place | undefined {
    const { isRound, deep, long } = this.#sheet.asked;
    const { worn } = this.#sheet.roofing.site.care;
    const isWorn = worn > 0.05 && worn < 0.9;
    if (!isWorn || isRound || deep <= 1.8 || draw() >= 0.3 + worn) {
      return undefined;
    }
    return {
      u: lerp(0.2, 0.8, draw()) * long,
      v: lerp(0.3, 0.75, draw()) * deep,
      a: 0.5 + 0.6 * draw(),
      b: 0.35 + 0.3 * draw(),
    };
  }

  #tornOf(draw: Draw): Place[] {
    const { isSmall, deep, long } = this.#sheet.asked;
    const { worn } = this.#sheet.roofing.site.care;
    if (worn <= 0.4 || isSmall || deep <= 1.6) return [];
    const many = (long > 6 ? 2 : 1) + (draw() < worn ? 1 : 0);
    return Array.from({ length: many }, (_, i) => ({
      u: draw() * long,
      v: lerp(i > 0 ? 0.3 : 0.55, 0.96, draw()) * deep,
      a: (0.45 + 0.6 * draw()) * (0.6 + worn),
      b: (0.26 + 0.34 * draw()) * (0.6 + worn),
    }));
  }

  /** How long a course is that lies a share `k` of the way down. */
  #lengthAt(k: number): number {
    const { isRound, long } = this.#sheet.asked;
    const half = this.#sheet.at(isRound ? 0.5 : 1, k);
    const chord = gapOf(this.#sheet.at(0, k), half);
    return chord * (isRound ? Math.PI / 2 : 1) || long;
  }

  #isGrown(t: number, k: number): boolean {
    return (
      this.#sheet.grown(t, k) > (this.#sheet.roofing.isOvergrown ? 0.52 : 0.72)
    );
  }

  /** How far course `j` is set in. Every row lies half a tile beside the last, but pantiles stand in line. */
  #setIn(j: number): number {
    return this.#isPan ? 0 : ((j % 2) - 0.5) * 0.5 * this.#right;
  }

  #tileAt([t, k, j]: Spot): Tile {
    const sheet = this.#sheet;
    const { seed, long, deep } = sheet.asked;
    const [u, v] = [t * long, k * deep];
    const stepped = 0.8 + 0.7 * (noise(u * 1.7 + seed, j * 1.9) - 0.4);
    const patch = this.#patch;
    const drift = (fbm(u * 0.6 + seed, v * 0.8, 3) - 0.5) * 0.14;
    return {
      isSlipped: this.#torn.some(
        (o) => Math.hypot((u - o.u) / o.a, (v - o.v) / o.b) < stepped,
      ),
      isMended:
        patch !== undefined &&
        Math.abs(u - patch.u) < patch.a &&
        Math.abs(v - patch.v) < patch.b,
      isMossy: sheet.damped(t, k) > 0.86,
      far: sheet.turned(t, k),
      draw:
        smooth(0.8, 0.95, k) +
        smooth(0.43, 0.58, fbm(u * 0.4 + seed + 9, v * 0.5, 2)),
      tone: sheet.roofing.cover.tone + 0.01 + sheet.sweep(t, k) + drift,
    };
  }

  /** The ramp of a tile, and how strongly it shows where its color lies between two. */
  #ownOf(far: number): { readonly row: number; readonly shows: number } {
    const { row, drift } = this.#sheet.roofing.cover;
    return { row: far > 0.5 ? drift : row, shows: smooth(0.48, 0.34, far) };
  }

  /** Lays tiles in runs, wherever the roof is whole, plain and flat enough. */
  runs(): void {
    const { cols, rows } = TILES;
    for (let j = 0; j + rows <= this.#rows + 1; j += rows) {
      const ks = [(j + 0.4) / this.#rows, (j + 1.4) / this.#rows] as const;
      if (ks[1] > 0.985) continue;
      const long = Math.min(...ks.map((k) => this.#lengthAt(k)));
      const many = Math.floor(long / this.#wide / cols) + 1;
      for (let i = -many; i < many; i++) this.#run(i, j, ks, long);
    }
  }

  /** The places of the tiles of a run. */
  #spotsOf(i: number, j: number, ks: readonly number[]): Spot[] {
    const { cols } = TILES;
    return ks.flatMap((k, b) =>
      Array.from({ length: cols }, (_, a): Spot => {
        const u = i * cols + a + 0.5 + this.#setIn(b);
        return [0.5 + (u * this.#wide) / this.#lengthAt(k), k, j + b];
      }),
    );
  }

  #run(
    i: number,
    j: number,
    ks: readonly [number, number],
    long: number,
  ): void {
    const sheet = this.#sheet;
    const spots = this.#spotsOf(i, j, ks);
    const edge = 0.11 / long;
    const isBare = spots.every(
      ([t, k]) =>
        t >= edge &&
        t <= 1 - edge &&
        !this.#isGrown(t, k) &&
        sheet.lost(t, k) <= -0.02,
    );
    if (!isBare) return;
    const k = (ks[0] + ks[1]) / 2;
    const t = 0.5 + ((i + 0.5) * TILES.cols * this.#wide) / long;
    const p = sheet.at(t, k);
    const n = sheet.normal(t, k);
    const points = spots.map(([a, b]) => sheet.at(a, b));
    const off = points.map((q) => dot(sub(q, p), n));
    const mean = off.reduce((a, b) => a + b, 0) / off.length;
    const isPlain =
      off.every((o) => Math.abs(o - mean) <= 0.035) &&
      !points.some((q) => sheet.hides(q)) &&
      spots.every((spot) => {
        const { isSlipped, isMended, isMossy } = this.#tileAt(spot);
        return !isSlipped && !isMended && !isMossy;
      });
    if (!isPlain) return;
    for (const [a, , b] of spots) {
      const u =
        ((a - 0.5) * this.#lengthAt((b + 0.4) / this.#rows)) / this.#wide;
      this.#laid.add(nameOf(b, u));
    }
    this.#layRun(this.#tileAt([t, k, j]), i * 7 + j * 5, {
      p: along(p, n, mean),
      n,
      way: scale(sheet.across(t, k), this.#right),
    });
  }

  #layRun(
    tile: Tile,
    nth: number,
    { p, n, way }: Readonly<Record<"p" | "n" | "way", Vec3>>,
  ): void {
    const { site } = this.#sheet.roofing;
    const draw = Math.min(1, tile.draw);
    const { row, shows } = this.#ownOf(tile.far);
    // How many of a tile's touches are its lips.
    const lips = this.#isPan ? 0.92 + 0.96 : 0.92;
    const own = Math.min(1, ((0.3 + 0.5 * draw) * shows) / 0.8) * 0.8;
    const name = `tiles of ${site.t.cover}` as PartName;
    const x = normalized(along(way, n, -dot(way, n)));
    site.uses.addNth(name, nth + Math.trunc(this.#sheet.asked.seed), {
      p,
      turn: oriented(x, n),
      row,
      tone: tile.tone + (1 - (0.55 + 0.45 * draw)) * 0.06,
      full: (lips + own) / (lips + 0.8),
    });
  }

  /** Lays tiles one by one: along an edge, under leaves and moss, and wherever the roof is mended, torn or bent. */
  singles(): void {
    const draw = this.#draw;
    for (let j = 0; j <= this.#rows; j++) {
      const k = Math.min(0.985, (j + 0.4) / this.#rows);
      const long = this.#lengthAt(k);
      const half = Math.floor(long / 2 / this.#wide);
      const pad = Math.min(0.4, 0.11 / long);
      for (let i = -half - 1; i <= half; i++) {
        const u = i + 0.5 + this.#setIn(j);
        const stray = (draw() - 0.5) * (this.#isRough ? 0.3 : 0.12);
        const at = 0.5 + ((u + stray) * this.#wide) / long;
        const t = clamp(at, pad, 1 - pad);
        const isDone =
          this.#laid.has(nameOf(j, u)) || Math.abs(u * this.#wide) > long / 2;
        if (isDone || this.#isGrown(t, k)) continue;
        if (this.#sheet.lost(t, k) > 0.12 * draw()) continue;
        this.#single([t, k, j], long);
      }
    }
  }

  #stroke(mark: Omit<Mark, "face" | "seed">): void {
    this.#sheet.roofing.site.paint.bags.solids.add({
      ...mark,
      face: 0,
      seed: this.#draw(),
    });
  }

  #single(spot: Spot, long: number): void {
    const [t, k, j] = spot;
    const p = this.#sheet.at(t, k);
    if (this.#sheet.hides(p)) return;
    const n = this.#sheet.normal(t, k);
    const dir = this.#sheet.across(t, k);
    const tile = this.#tileAt(spot);
    const down = normalized(cross(n, dir));
    const fall = down[1] > 0 ? scale(down, -1) : down;
    const lie: Lie = { p, n, dir, fall, t, k, over: j / this.#rows };
    if (tile.isSlipped) this.#slip(lie, tile.tone);
    else {
      this.#face(lie, tile);
      this.#lip(lie, tile);
      this.#roll(lie, tile, long);
    }
  }

  /** The gap a tile left, and now and then the tile, on its way down. */
  #slip({ p, n, dir, fall, over }: Lie, tone: number): void {
    const draw = this.#draw;
    this.#stroke({
      p: along(p, n, 0.035),
      n,
      dir,
      w: this.#wide * 0.62,
      h: this.#course * 2.1,
      mark: MARK.flat,
      row: R.timber,
      tone: tone - 0.13 + 0.03 * draw(),
      lift: 0.02 + 0.03 * over,
    });
    if (draw() >= 0.12) return;
    this.#stroke({
      p: along(along(p, fall, 0.14), n, 0.06),
      n,
      dir: along(dir, fall, 0.5 * (draw() - 0.3)),
      w: 0.11,
      h: 0.12,
      mark: MARK.dab,
      row: this.#sheet.roofing.cover.row,
      tone: tone + 0.02,
      lift: 0.05 + 0.03 * over,
    });
  }

  /** A tile shows its own color where the roof has kept it. Elsewhere the wash does it alone, for one bright tile on a brown roof is a chip. */
  #face({ p, n, dir, k, over }: Lie, tile: Tile): void {
    const draw = this.#draw;
    const { row, shows } = this.#ownOf(tile.far);
    const drawn = drawnOf(tile);
    if (tile.isMossy || draw() >= (0.3 + 0.5 * drawn) * shows) return;
    const isRough = this.#isRough;
    const wide = isRough ? 0.75 + 0.5 * draw() : 0.98 + 0.08 * draw();
    this.#stroke({
      p: along(p, n, 0.03),
      n,
      dir,
      w: (this.#wide / 2) * wide,
      h: this.#course * (isRough ? 1.75 : 0.62),
      mark: isRough ? MARK.flat : MARK.dab,
      row,
      tone:
        tile.tone -
        0.035 +
        (tile.isMended ? 0.05 : 0) +
        wobble(draw, 0.045) -
        0.03 * smooth(0.85, 1, k),
      lift: 0.01 + 0.03 * over,
    });
  }

  /** How firmly the lines about a tile are drawn. */
  #firm(tile: Tile): number {
    return 0.55 + 0.45 * Math.min(1, drawnOf(tile));
  }

  /** The lip of each course throws a thin line of shade on the next, along the whole row, firm in some places and faint in others. */
  #lip({ p, n, dir, fall, over }: Lie, tile: Tile): void {
    const draw = this.#draw;
    const { isMossy, far, tone } = tile;
    if (draw() >= 0.9 - (isMossy ? 0.65 : 0)) return;
    const stray: Vec3 = [draw() - 0.5, draw() - 0.5, draw() - 0.5];
    this.#stroke({
      p: along(along(p, fall, this.#course * 0.5), n, 0.05),
      n,
      dir: along(dir, stray, 0.08),
      w: this.#wide * (0.56 + 0.2 * draw()),
      h:
        (this.#sheet.asked.isSmall ? 0.75 : 1) *
        (this.#lipDeep + 0.01 * draw()),
      mark: MARK.streak,
      row: isMossy ? R.moss : this.#ownOf(far).row,
      tone: tone - 0.13 - 0.09 * this.#firm(tile),
      lift: 0.05 + 0.03 * over,
    });
  }

  /** Pantiles run in soft barrels from ridge to eave: a groove of shade beside each. */
  #roll({ p, n, fall, t, k, over }: Lie, tile: Tile, long: number): void {
    const draw = this.#draw;
    const { isMossy, far, tone } = tile;
    if (!this.#isPan || this.#sheet.asked.isSmall || isMossy) return;
    const drawn = drawnOf(tile);
    if (draw() >= 0.3 + 0.5 * drawn) return;
    const { row } = this.#ownOf(far);
    const firm = this.#firm(tile);
    const line = { n, dir: fall, mark: MARK.streak, row };
    const beside = this.#sheet.at(clamp(t + (0.5 * this.#wide) / long), k);
    this.#stroke({
      ...line,
      p: along(beside, n, 0.045),
      w: this.#course * 0.66,
      h: 0.024 + 0.012 * draw(),
      tone: tone - 0.13 * firm + 0.03 * draw(),
      lift: 0.055 + 0.03 * over,
    });
    if (draw() >= 0.6) return;
    this.#stroke({
      ...line,
      p: along(p, n, 0.05),
      w: this.#course * 0.5,
      h: 0.035,
      tone: tone + 0.045 * firm,
      lift: 0.055 + 0.03 * over,
    });
  }
}

/** How a single tile lies: along its course, down the slope, and how far down it is laid. */
interface Lie {
  readonly p: Vec3;
  readonly n: Vec3;
  readonly dir: Vec3;
  readonly fall: Vec3;
  readonly t: number;
  readonly k: number;
  readonly over: number;
}

export function courses(sheet: RoofSheet): void {
  const work = new Courses(sheet);
  if (!sheet.asked.isRound) work.runs();
  work.singles();
}

/** Moss on a hard roof lies along the lips of the courses, thick in the valleys and on the damp side, and thins out to a few tufts at its edge. */
export function mossed(sheet: RoofSheet): void {
  const { seed, deep } = sheet.asked;
  const { cover, site, tile } = sheet.roofing;
  const { worn, wild } = site.care;
  const [, course] = tile;
  const draw = drawsFrom(seed * 19 + 4);
  const much = 0.12 + 0.75 * worn + 0.25 * wild;
  const many = sheet.area * 110 * much;
  for (let i = 0; i < many; i++) {
    // One soft green for four tufts, and the tufts of twenty in one run.
    const isSoft = i % 5 === 0;
    if (!isSoft && i % 20 !== 1) continue;
    const t = draw();
    const row = Math.round((1 - draw() ** 1.3) * (deep / course));
    const lip = ((row + 0.9) * course) / deep;
    const k = clamp(lip + (0.07 * (draw() - 0.3)) / deep, 0.02, 0.985);
    if (sheet.grown(t, k) > 0.6 || sheet.lost(t, k) > 0) continue;
    const p = sheet.at(t, k);
    if (sheet.hides(p)) continue;
    const drift = sheet.damped(t, k);
    const lies = { t, k, p, drift };
    const tone = cover.tone + 0.03 + sheet.sweep(t, k) + (drift - 0.8) * 0.2;
    if (isSoft) softMoss(sheet, lies, tone, draw);
    else tufts(sheet, lies, tone, draw);
  }
}

interface Mossy {
  readonly t: number;
  readonly k: number;
  readonly p: Vec3;
  /** How much moss would settle there. */
  readonly drift: number;
}

function softMoss(
  sheet: RoofSheet,
  { t, k, p, drift }: Mossy,
  tone: number,
  draw: Draw,
): void {
  const { deep } = sheet.asked;
  const s = 0.12 + 0.2 * draw();
  if (drift < 0.74 + 0.2 * draw() || sheet.side(t, k) < s * 1.8) return;
  if (Math.min(k, 1 - k) * deep < s) return;
  const n = sheet.normal(t, k);
  const size = [s * 2.2, s * 0.6] as const;
  const dir = sheet.across(t, k);
  const at = along(p, n, 0.05);
  sheet.roofing.site.stain(draw, at, n, dir, size, R.moss, tone, 0.085);
}

/** Small tufts over the soft green, crowded where it is thickest. */
function tufts(
  sheet: RoofSheet,
  { t, k, p, drift }: Mossy,
  tone: number,
  draw: Draw,
): void {
  const full = clamp((drift - 0.74) / 0.2) * 0.95;
  if (full < 0.08 || sheet.side(t, k) < 0.25) return;
  const n = sheet.normal(t, k);
  const x = flatAcross(sheet.across(t, k), n);
  sheet.roofing.site.uses.add("moss", draw, {
    p,
    turn: oriented(x, n),
    full,
    tone,
  });
}

/** A way along a course laid flat on a face, so that what lies on it has its top up the slope. */
export function flatAcross(way: Vec3, n: Vec3): Vec3 {
  const x = cross(n, way)[1] < 0 ? scale(way, -1) : way;
  return normalized(along(x, n, -dot(x, n)));
}
