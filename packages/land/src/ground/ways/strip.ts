// The worn earth of a way as a strip that lies just over the land. At its rim it has the
// lawn's own color, so nothing shows where it ends.

import type { Paint } from "@gaia/forms";
import { clamp, lerp, smooth } from "@gaia/numbers";
import { type Worn, skinOf } from "../coat.ts";
import { type Square, isIn } from "../dice.ts";
import type { Cut, Site } from "./site.ts";
import { STEP } from "./tracks.ts";
import type { Walk } from "./walk.ts";
import { BANK, LIFT, type Ways } from "./ways.ts";

/** How far a strip runs on past the end of a way, coming down to the lawn, so that no stone there shows its side under the edge. */
const OVER = 0.5;

/** Points and triangles of earth. */
export class Strip {
  readonly positions: number[] = [];
  readonly index: number[] = [];

  get count(): number {
    return this.positions.length / 3;
  }

  /** The x and z of a point. */
  at(point: number): readonly [x: number, z: number] {
    return [
      this.positions[point * 3] as number,
      this.positions[point * 3 + 2] as number,
    ];
  }

  /** Paints it, if there is anything of it. */
  paint({ washes }: Paint, { field }: Ways, worn: Worn): void {
    if (this.index.length > 0) washes.push(...skinOf(field, this, worn));
  }
}

/** Paints a strip as bare as feet have worn it. */
export function wearStrip({ paint, ways, q }: Site, strip: Strip): void {
  strip.paint(paint, ways, (point) => {
    const [x, z] = strip.at(point);
    const wear = ways.wear(x, z);
    return [
      q.detail === 0 ? smooth(0.22, 0.78, wear) : wear,
      wear > 0.05 ? ways.village(x, z) : 0,
    ];
  });
}

/** The earth of all ways of a square, close to. The steps of a flight bring their own. */
export function earthOn(site: Site): void {
  const { ways, q } = site;
  const gap = 0.125;
  const n = Math.round(q.size / gap);
  const x0 = q.x - q.size / 2;
  const z0 = q.z - q.size / 2;
  const strip = new Strip();
  const had = new Map<number, number>();
  const node = (i: number, j: number): number => {
    const id = j * (n + 1) + i;
    const known = had.get(id);
    if (known !== undefined) return known;
    const x = x0 + i * gap;
    const z = z0 + j * gap;
    const own = strip.count;
    strip.positions.push(x, ways.drawn(x, z, q.detail) + LIFT[q.detail], z);
    had.set(id, own);
    return own;
  };
  const isBare = (x: number, z: number): boolean => {
    const on = ways.on(x, z);
    if (on === undefined) return false;
    const { half } = on.walk;
    const out = Math.abs(on.off);
    if (out > half + 0.6 + gap) return false;
    if (out >= half + BANK - 0.5 * gap) return true;
    return ways.tread(on.walk, on.s) === undefined;
  };
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      if (!isBare(x0 + (i + 0.5) * gap, z0 + (j + 0.5) * gap)) continue;
      const a = node(i, j);
      const b = node(i + 1, j);
      const c = node(i, j + 1);
      const d = node(i + 1, j + 1);
      strip.index.push(a, c, b, b, c, d);
    }
  }
  wearStrip(site, strip);
}

/** How a way is drawn from a few strides off. */
interface Ribbon {
  /** Where its points lie across it, in meters from its middle. */
  readonly across: readonly number[];
  /** How many samples lie from one row to the next. */
  readonly skip: number;
  /** Whether it is single stones seen from afar, which are one thin line. */
  readonly isLine: boolean;
}

function ribbonOf({ half, isStepping }: Walk, { detail }: Square): Ribbon {
  const wide = half + 0.45;
  if (detail < 2) {
    const n = Math.ceil((2 * wide) / 0.13);
    return {
      across: Array.from({ length: n + 1 }, (_, i) => lerp(-wide, wide, i / n)),
      skip: 1,
      isLine: false,
    };
  }
  if (isStepping) {
    return { across: [-0.6, -0.2, 0.2, 0.6], skip: 2, isLine: true };
  }
  const [out, mid] = [half * 0.86, half * 0.45];
  return {
    across: [-wide, -out, -mid, 0, mid, out, wide],
    skip: 2,
    isLine: false,
  };
}

/** Lays the rows of a ribbon one after another. */
class RibbonRows {
  readonly strip = new Strip();
  readonly worn: number[] = [];
  readonly #ribbon: Ribbon;
  readonly #ways: Ways;
  readonly #walk: Walk;
  readonly #detail: Square["detail"];
  /** The first point of each row. */
  readonly #first = new Map<number, number>();

  constructor({ ways, q }: Site, walk: Walk, ribbon: Ribbon) {
    this.#ways = ways;
    this.#walk = walk;
    this.#ribbon = ribbon;
    this.#detail = q.detail;
  }

  #wornAt(x: number, z: number, off: number): number {
    const ways = this.#ways;
    if (this.#ribbon.isLine) {
      return Math.abs(off) < 0.3 && !ways.isWet(x, z) ? 0.55 : 0;
    }
    const most = this.#detail === 2 ? 0.75 : 0.9;
    return smooth(0.1, most, ways.wear(x, z));
  }

  /** Meters past the end of the way at which a row lies. The one before the first sample and the one after the last lie on the lawn itself. */
  #pastEnd(i: number): number {
    if (i < 0) return -OVER;
    return i === this.#walk.count ? OVER : 0;
  }

  row(i: number): number {
    const had = this.#first.get(i);
    if (had !== undefined) return had;
    const past = this.#pastEnd(i);
    const lift = past === 0 ? LIFT[this.#detail] : 0;
    const c = this.#walk.at(clamp(i, 0, this.#walk.count - 1) * STEP);
    const first = this.strip.count;
    for (const o of this.#ribbon.across) {
      const x = c.x - c.dz * o + c.dx * past;
      const z = c.z + c.dx * o + c.dz * past;
      const y = this.#ways.drawn(x, z, this.#detail) + lift;
      this.strip.positions.push(x, y, z);
      this.worn.push(this.#wornAt(x, z, o));
    }
    this.#first.set(i, first);
    return first;
  }

  join(i: number, k: number): void {
    const a = this.row(i);
    const b = this.row(k);
    for (let o = 0; o < this.#ribbon.across.length - 1; o++) {
      this.strip.index.push(a + o, b + o, a + o + 1);
      this.strip.index.push(a + o + 1, b + o, b + o + 1);
    }
  }
}

/** A way seen from a few strides off, drawn along its own line and never along a grid, or its edge would run in steps. */
export function ribbonOn(site: Site, { walk, own }: Cut): void {
  const { paint, ways, q } = site;
  const ribbon = ribbonOf(walk, q);
  const { skip } = ribbon;
  const wide = walk.half + 0.45;
  const rows = new RibbonRows(site, walk, ribbon);
  // It runs on a little past the square, or a way that leaves at a slant would show a gap where the next square's strip begins.
  const over = { ...q, size: q.size + 2 * wide + 2 * skip * STEP };
  const last = walk.count - 1;
  for (const i of own) {
    const isOn = isIn(over, walk.x[i] as number, walk.z[i] as number);
    if (i % skip > 0 || !isOn) continue;
    const next = Math.min(i + skip, last);
    if (i === 0) rows.join(-1, 0);
    if (next <= i) continue;
    rows.join(i, next);
    if (next === last) rows.join(next, walk.count);
  }
  const { strip, worn } = rows;
  strip.paint(paint, ways, (point) => {
    const wear = worn[point] as number;
    return [wear, wear > 0.05 ? ways.village(...strip.at(point)) : 0];
  });
}
