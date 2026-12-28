// Courses of dressed stone. Where a wall is bare every stone lies in its own bed, long
// and short, with open joints between. From there the drawing fades into the plain
// face by losing contrast, and never by stopping.

import {
  type Vec3,
  along,
  clamp,
  drawsFrom,
  fbm,
  noise,
  smooth,
} from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import {
  type Face,
  type Field,
  type Sheet,
  planOn,
  wayAlong,
} from "./sheet.ts";
import type { Site } from "./site.ts";
import { Corners, type Shade } from "./skin.ts";

/** One stone to be dressed: from where to where it lies along a face, its middle, and how high it is. */
interface Dressed {
  readonly from: number;
  readonly to: number;
  readonly v: number;
  readonly high: number;
  /** How far it stands out. */
  readonly out: number;
  readonly row: number;
  readonly tone: number;
  /** The joint left round it, how much lighter its upper edge is, and how far its corners are worn. */
  readonly gap?: number;
  readonly soft?: number;
  readonly worn?: number;
  readonly moss?: number;
}

const DRESSED = { gap: 0.02, soft: 0.012, worn: 0.045, moss: 0 } as const;

type Corner = readonly [p: Vec3, n: Vec3, tone: number];

/** Stones that are laid together as one surface. */
export class Quarry {
  readonly #corners = new Corners();

  /** Dresses one stone, its corners worn round, along the bend of the wall it is laid in. */
  dress(face: Face, draw: Draw, asked: Dressed): void {
    const { from, to, v, high, out, row, tone, gap, soft, worn, moss } = {
      ...DRESSED,
      ...asked,
    };
    const long = face.long(v);
    const w = (to - from) / 2 - gap / long;
    const h = high / 2 - gap;
    const t = (from + to) / 2;
    const cx = Math.min(worn, w * long * 0.3) / long;
    const cy = Math.min(worn, h * 0.3);
    const stray = (): number => wobble(draw, 0.022);
    const at = (a: number, b: number, k: number): Corner => {
      const n = face.normal(a, b);
      return [along(face.at(a, b), n, out), n, tone + soft * k];
    };
    const outline: readonly (readonly [number, number])[] = [
      [-w, -h + cy],
      [-w + cx, -h],
      [0, -h],
      [w - cx, -h],
      [w, -h + cy],
      [w, h - cy],
      [w - cx, h],
      [0, h],
      [-w + cx, h],
      [-w, h - cy],
    ];
    // On a wall that runs all the way round a stone bends too, from its middle. On any other it needs no middle.
    const corners = outline
      .filter(([a]) => face.isClosed || a !== 0)
      .map(([a, b]) => at(t + a + stray() / long, v + b + stray(), b / h));
    if (face.isClosed) corners.push(corners[0] as Corner);
    const [first, ...rest] = face.isClosed
      ? [at(t, v, 0.2), ...corners]
      : (corners as [Corner, ...Corner[]]);
    for (const [i, b] of rest.slice(1).entries()) {
      for (const [p, n, value] of [first, rest[i] as Corner, b]) {
        this.#corners.add(p, n, row, value, moss);
      }
    }
  }

  /** Lays them all. Their own drift goes toward `second`. */
  lay(site: Site, second = R.moss): void {
    const { count, rows, tone, mix } = this.#corners;
    if (count === 0) return;
    site.paint.washes.push({
      mesh: this.#corners.mesh(),
      row: rows,
      second: { row: second, mix },
      tone,
      patch: 2.6,
      rough: 0.045,
      cast: false,
    });
  }
}

interface Coursing {
  readonly shade: Shade;
  readonly field: Field | undefined;
  /** Where the stone is bare. Without it every course is of one height. */
  readonly bare?: Field | undefined;
  /** How high a course is, and how long a stone. */
  readonly course: number;
  readonly long: number;
  /** How much of the wall is drawn. */
  readonly drawn: number;
  readonly row?: number;
  readonly second?: number;
  readonly contrast?: number;
}

/** How far stones stand out from a wall, and their joints before them. */
const OUT = 0.012;

/** One stone in its course: its middle on the sheet, its ends in meters along the wall, how long the wall is there and how high the course. */
interface Bed {
  readonly t: number;
  readonly v: number;
  readonly a: number;
  readonly b: number;
  readonly long: number;
  readonly high: number;
  /** Meters to the nearest edge of the wall. */
  readonly room: number;
}

/** How a stone is drawn: how near it is to an edge, how open its joints are, how strongly it shows, and its value and moss. */
interface Drawn {
  readonly edge: number;
  readonly open: number;
  readonly k: number;
  readonly n: Vec3;
  readonly dir: Vec3;
  readonly tone: number;
  readonly mix: number;
  /** Where the pattern of the wall is asked. */
  readonly x: number;
  readonly z: number;
}

class Coursed {
  readonly #site: Site;
  readonly #sheet: Sheet;
  readonly #how: Coursing &
    Readonly<Record<"row" | "second" | "contrast", number>>;
  readonly #seed: number;
  readonly #draw: Draw;
  readonly #base: number;
  readonly #laid = new Quarry();
  readonly #grays = new Quarry();
  readonly #reds = new Quarry();

  constructor(site: Site, sheet: Sheet, seed: number, asked: Coursing) {
    const { main } = site.hue;
    this.#site = site;
    this.#sheet = sheet;
    this.#how = { row: main, second: main, contrast: 1, ...asked };
    this.#seed = seed;
    this.#draw = drawsFrom(seed * 13 + 7);
    this.#base = Math.max(0, sheet.low);
  }

  /** Courses differ in height, because each was cut from its own bed of the quarry. */
  #courses(): (readonly [foot: number, high: number])[] {
    const { low, high } = this.#sheet;
    const { course, bare } = this.#how;
    const out: (readonly [number, number])[] = [];
    for (let y = low; y < high - 0.02;) {
      const own = bare === undefined ? 1 : 0.7 + 0.62 * this.#draw();
      const h = Math.min(high - y, course * own);
      const bed = high - y - h < course * 0.3 ? high - y : h;
      out.push([y, bed]);
      y += bed;
    }
    return out;
  }

  build(): void {
    for (const [j, [foot, high]] of this.#courses().entries()) {
      const y = foot + high / 2;
      if (this.#sheet.long(y) >= 0.3) this.#course(j, y, high);
    }
    const { gray, red } = this.#site.hue;
    this.#laid.lay(this.#site);
    this.#grays.lay(this.#site, gray[0]);
    this.#reds.lay(this.#site, red[0]);
  }

  #course(j: number, y: number, high: number): void {
    const { long, bare } = this.#how;
    const draw = this.#draw;
    const whole = this.#sheet.long(y);
    for (let u = -draw() * long; u < whole - 0.05;) {
      const w =
        long *
        (bare === undefined
          ? 0.55 + 0.9 * draw()
          : 0.42 + 1.35 * draw() ** 1.4);
      const a = Math.max(0, u);
      const b = Math.min(whole, u + w);
      u += w;
      if (b - a < 0.08) continue;
      const t = (a + b) / 2 / whole;
      const wave = (noise(t * whole * 0.4, j * 0.31 + this.#seed) - 0.5) * 0.07;
      const v = bare === undefined ? y + wave : y;
      const room = this.#room(t, a / whole, b / whole, v, high);
      if (room >= 0.04) this.#stone({ t, v, a, b, long: whole, high, room });
    }
  }

  #room(t: number, a: number, b: number, v: number, high: number): number {
    const { field } = this.#how;
    if (field === undefined) return 9;
    const low = v - high * 0.5;
    const top = v + high * 0.5;
    const leftMid = (a + t) * 0.5;
    const rightMid = (t + b) * 0.5;
    let least = Infinity;
    for (const u of [a, leftMid, t, rightMid, b]) {
      for (const y of [low, v, top]) {
        least = Math.min(least, field(u, y));
      }
    }
    return least;
  }

  #drawn({ t, v, a, b, long, room }: Bed): Drawn {
    const sheet = this.#sheet;
    const seed = this.#seed;
    const { drawn, bare, contrast, shade } = this.#how;
    const [x, z] = planOn(sheet, t, long);
    const cloud =
      fbm(x / 2.4 + seed * 1.3, z / 2.4 + v / 1.9, 3) -
      0.5 +
      (drawn - 0.5) * 0.3;
    const corner = sheet.isClosed
      ? 0
      : 0.8 * smooth(1, 0.1, Math.min(a, long - b));
    const edge = Math.max(
      smooth(1.5, 0.1, room),
      0.85 * smooth(1.7, 0.1, v - this.#base),
      corner,
    );
    const open = bare === undefined ? 0 : bare(t, v);
    const k =
      clamp(
        0.16 +
          0.62 * edge +
          1.3 * Math.max(0, cloud) * (0.5 + 0.5 * edge) +
          0.3 * open,
      ) * contrast;
    const dir = wayAlong(sheet, t, v, 0.01);
    const [tone, mix] = shade(t, v);
    const n = sheet.normal(t, v);
    return { edge, open, k, n, dir, tone, mix, x, z };
  }

  #stone(bed: Bed): void {
    const seed = this.#seed;
    const { row, second, contrast } = this.#how;
    const draw = this.#draw;
    const drawn = this.#drawn(bed);
    const { edge, open, k, tone, mix, x, z } = drawn;
    const { v, a, b, long, high, room } = bed;
    if (open > 0.12 && room > 0.05) this.#bare(bed, drawn);
    else {
      // Whole stones show in loose companies, and are laid as part of the wall, so they keep its light and stay when their joints are too far to see.
      const company = fbm(x / 1.5 + seed * 2.1, z / 1.5 + v / 1.1 + 40, 2);
      const flock =
        smooth(0.5, 0.62, company) * (0.6 + 0.4 * edge) + 0.3 * edge;
      if (room > 0.1 && b - a > 0.16 && draw() < flock) {
        this.#laid.dress(this.#sheet, draw, {
          from: a / long,
          to: b / long,
          v,
          high,
          out: OUT + 0.004,
          row: draw() < 0.14 ? second : row,
          tone: tone + (draw() - 0.46) * (0.035 + 0.035 * k) * contrast,
          moss: mix,
        });
      }
    }
    this.#joints(bed, drawn);
  }

  /** A stone in its own bed. Lichen has turned some companies of them half gray, and iron in the rock has turned others half rose. */
  #bare({ v, a, b, long, high }: Bed, { open, tone, mix, x, z }: Drawn): void {
    const seed = this.#seed;
    const old = this.#site.wild;
    const draw = this.#draw;
    const { row, contrast } = this.#how;
    const isGray =
      fbm(x / 1.9 + seed + 60, z / 1.9 + v / 2.6, 2) + wobble(draw, 0.07) >
        0.58 && old > 0.4;
    const isRed =
      fbm(x / 1.6 + seed + 90, z / 1.6 + v / 1.5, 2) + wobble(draw, 0.1) >
        0.6 &&
      old > 0.4 &&
      !isGray;
    const own =
      wobble(draw, 0.045 + 0.06 * open) + (draw() < 0.1 * old ? -0.05 : 0);
    const [quarry, turned] = this.#from(isGray, isRed);
    const shift = turned === undefined ? 0 : turned * 0.6;
    const gap = 0.006 + 0.02 * draw() * open;
    quarry.dress(this.#sheet, draw, {
      from: a / long,
      to: b / long,
      v,
      high,
      out: OUT + 0.004,
      row,
      tone: tone + shift + 0.012 + own * contrast,
      gap,
      soft: 0.015 + 0.02 * open,
      worn: 0.026,
      moss: isGray || isRed ? 0.4 + 0.35 * draw() : mix,
    });
  }

  #from(
    isGray: boolean,
    isRed: boolean,
  ): readonly [quarry: Quarry, tone: number | undefined] {
    const { gray, red } = this.#site.hue;
    if (isGray) return [this.#grays, gray[1]];
    return isRed ? [this.#reds, red[1]] : [this.#laid, undefined];
  }

  /** The joints beneath and beside a stone, and the light along its upper edge. */
  #joints(
    { t, v, a, b, long, high }: Bed,
    { open, k, n, dir, tone }: Drawn,
  ): void {
    const { solids } = this.#site.paint.bags;
    const { row } = this.#how;
    const draw = this.#draw;
    const line = { n, mark: MARK.streak, row, face: 0, lift: 0.012 };
    const at = (u: number, y: number): Vec3 =>
      along(this.#sheet.at(u, y), n, OUT + 0.008);
    const dark = tone - 0.045 - 0.1 * k - 0.03 * draw() * k;
    if (draw() < 0.62 + 0.36 * k) {
      solids.add({
        ...line,
        p: at(t, v - high / 2),
        dir,
        w: ((b - a) / 2) * (0.95 + 0.3 * draw()),
        h: 0.009 + 0.008 * k + 0.008 * draw() + 0.006 * open,
        tone: dark,
        seed: draw(),
      });
    }
    if (b < long - 0.05 && draw() < 0.34 + 0.56 * k) {
      solids.add({
        ...line,
        p: at(b / long, v),
        dir: UP,
        w: high * 0.44,
        h: 0.009 + 0.008 * draw() + 0.005 * open,
        tone: dark + 0.02,
        seed: draw(),
      });
    }
    if (draw() >= 0.12 + 0.35 * k) return;
    solids.add({
      ...line,
      p: at(t, v + high * 0.36),
      dir,
      w: ((b - a) / 2) * 0.6,
      h: 0.014 + 0.014 * draw(),
      tone: tone + 0.025 + 0.045 * k,
      seed: draw(),
    });
  }
}

/** Lays stones in courses over a whole sheet. */
export const stones = (
  site: Site,
  sheet: Sheet,
  seed: number,
  asked: Coursing,
): void => new Coursed(site, sheet, seed, asked).build();
