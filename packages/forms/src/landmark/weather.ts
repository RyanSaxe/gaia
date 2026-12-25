// What the years leave on a wall: broad clouds of light and dirt, bare places where
// the joints lie open, rain that has run down from every ledge, and cracks.

import {
  TAU,
  along,
  drawsFrom,
  fbm,
  lerp,
  mix,
  noise,
  smooth,
  sub,
} from "@gaia/numbers";
import { type Draw, UP, gapOf, wobble } from "../beds/chance.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { normalized } from "../paint/turns.ts";
import { type Field, type Sheet, planOn } from "./sheet.ts";
import { type Site, at5 } from "./site.ts";
import type { Shade } from "./skin.ts";

interface Weathered {
  /** Heights that throw shade on what is beneath them. */
  readonly ledges: readonly number[];
  /** How high the ground is on it, and how far up the damp goes. */
  readonly base: number;
  readonly foot?: number | undefined;
  readonly tone: number;
}

/** The slow light and dirt of an old wall: broad clouds, a top the sun has bleached, a damp foot, and shade beneath each ledge. */
export function weather(
  site: Site,
  sheet: Sheet,
  seed: number,
  { ledges, base, foot = 1.6, tone }: Weathered,
): Shade {
  const wild = 0.35 + 0.65 * site.wild;
  const top = Math.max(base + 1, sheet.high);
  return (t, v) => {
    const long = sheet.long(v);
    const [x, z] = planOn(sheet, t, long);
    const broad = fbm(x / 3.4 + seed, z / 3.4 + v / 3.6, 3) - 0.5;
    const hue = fbm(x / 2.6 + seed + 31, z / 2.6 + v / 4.4, 3);
    const u = t * long;
    const run =
      noise(u * 1.7 + seed, v * 0.1 + 3) -
      0.5 +
      0.6 * (noise(u * 4.1 + seed, v * 0.16) - 0.5);
    let value =
      site.hue.tone +
      tone +
      broad * 0.36 +
      run * 0.12 * wild +
      0.05 * smooth(0.45, 1, (v - base) / (top - base)) -
      (0.1 + 0.08 * wild) * smooth(foot, 0, v - base + (hue - 0.5) * 1.6);
    for (const y of ledges) {
      if (v < y) value -= 0.08 * smooth(1.5, 0, y - v) * (0.7 + run);
    }
    // Moss and the green light of the grass creep up from the foot, higher in some places than in others.
    const up = v - base - 0.1;
    const damp = smooth(0.5 + 0.9 * wild, 0, up + (hue - 0.5) * 3 + run * 0.8);
    return [value, (0.08 + 0.26 * site.wild) * damp];
  };
}

/**
 * Where the stone shows bare and its joints lie open, from 0 to 1: beside breaks,
 * corners and doorways, along the foot, and in broad drifts between. A ruin shows it
 * over half its walls, and a wall that is cared for only here and there.
 */
export function bareness(
  site: Site,
  sheet: Sheet,
  seed: number,
  field: Field | undefined,
  base: number,
): Field {
  const most = at5([1, 0.8, 0.5, 0.3, 0.24], site.care);
  return (t, v) => {
    const long = sheet.long(v);
    const [x, z] = planOn(sheet, t, long);
    const room = field === undefined ? 9 : field(t, v);
    const corner = sheet.isClosed
      ? 0
      : 0.9 * smooth(1.3, 0.1, Math.min(t, 1 - t) * long);
    const edge = Math.max(
      smooth(1.7, 0.2, room),
      0.7 * smooth(1.9, 0.2, v - base),
      corner,
    );
    const n = fbm(x / 2.9 + seed * 1.7, z / 2.9 + v / 2.3, 3) - 0.5;
    const bare = 0.05 + most * 0.36 + n * 1.5 + edge * (0.16 + 0.3 * most);
    return smooth(0.36, 0.6, bare) * (0.45 + 0.55 * most);
  };
}

interface Stained {
  readonly shade: Shade;
  readonly field: Field | undefined;
  readonly ledges: readonly number[];
  readonly base: number;
}

/** How many stains lie on a square meter, and how large they are. */
const STAINS = 0.8;
const SIZE = 0.8;

class Stains {
  readonly #site: Site;
  readonly #sheet: Sheet;
  readonly #how: Stained;
  readonly #seed: number;
  readonly #draw: Draw;

  constructor(site: Site, sheet: Sheet, seed: number, how: Stained) {
    this.#site = site;
    this.#sheet = sheet;
    this.#how = how;
    this.#seed = seed;
    this.#draw = drawsFrom(seed + 3);
  }

  /** How wide a flat mark may be before it shows outside the outline of the wall. */
  #wide(t: number, v: number, size: number, isDamp: boolean): number {
    const { isClosed } = this.#sheet;
    const long = this.#sheet.long(v);
    if (isClosed) return Math.min(size * 0.5, Math.sqrt((0.05 * long) / TAU));
    const room = Math.min(t, 1 - t) * long * 0.9;
    return Math.min(size * (isDamp ? 0.9 : 0.5), room);
  }

  /** Where a stain comes to lie: a damp one low on the wall, any other all over it. */
  #spot(isDamp: boolean): readonly [t: number, v: number] {
    const { low, high } = this.#sheet;
    const draw = this.#draw;
    const t = draw();
    if (isDamp) return [t, this.#how.base + 0.8 * draw()];
    return [t, lerp(low + 0.3, high - 0.2, draw())];
  }

  /** Damp green at the foot, and clouds of older color. */
  cloud(): void {
    const { hue, wild, paint } = this.#site;
    const { shade, field, base } = this.#how;
    const { low, high, isClosed } = this.#sheet;
    const draw = this.#draw;
    const isDamp = draw() < 0.22;
    const [t, v] = this.#spot(isDamp);
    if (field !== undefined && field(t, v) < SIZE * 0.5) return;
    const n = this.#sheet.normal(t, v);
    const [tone] = shade(t, v);
    const size = SIZE * (0.5 + 0.8 * draw());
    // Only a wall that stands in the earth is green at its foot.
    const isAtFoot = isDamp && low < -0.9 && v < base + 0.35;
    const isGreen = isAtFoot && draw() < 0.15 + 0.85 * wild;
    paint.bags.stains.add({
      // On a round wall a flat mark would show against the sky, so it is set back a little.
      p: along(this.#sheet.at(t, v), n, isClosed ? -0.01 : 0),
      n,
      dir: UP,
      w: isDamp
        ? size * 0.42
        : Math.min(size * 1.3, Math.max(0.1, (high - v) * 0.9)),
      h: this.#wide(t, v, size, isDamp),
      mark: MARK.puff,
      row: isGreen ? R.moss : hue.main,
      tone: tone + (isGreen ? 0.02 : wobble(draw, 0.1)),
      face: 0,
      lift: 0.03,
      seed: draw(),
    });
  }

  /** Rain that has run down the wall in long close threads, more of it from under the ledges. */
  thread(from: readonly number[]): void {
    const { hue, wild, paint } = this.#site;
    const { shade, field, base } = this.#how;
    const sheet = this.#sheet;
    const { low, high } = sheet;
    const draw = this.#draw;
    const t = draw();
    const isFree = draw() < 0.4;
    const top = from[Math.floor(draw() * from.length)] as number;
    const long = 0.22 + 0.62 * draw() ** 1.5;
    const v = isFree
      ? lerp(low + 0.5, high - 0.1, draw())
      : top - long * 0.9 - 2.6 * draw() ** 2.2;
    const [x, z] = planOn(sheet, t, sheet.long(v));
    if (v < base + 0.1) return;
    const drift = fbm(x * 1.3 + this.#seed, z * 1.3 + v * 0.1, 3);
    if (draw() > smooth(0.36, 0.66, drift) * (0.5 + 0.5 * wild)) return;
    const above = Math.min(high, v + long);
    if (
      field !== undefined &&
      Math.min(field(t, v), field(t, v - long), field(t, above)) < 0.05
    ) {
      return;
    }
    const n = sheet.normal(t, v);
    const isLight = draw() < 0.2;
    const up = sheet.at(t, Math.min(high, v + 0.2));
    paint.bags.solids.add({
      p: along(sheet.at(t, v), n, 0.028),
      n,
      dir: normalized(sub(up, sheet.at(t, Math.max(low, v - 0.2)))),
      w: long,
      h: 0.014 + 0.032 * draw(),
      mark: MARK.streak,
      row: hue.main,
      tone:
        shade(t, v)[0] +
        (isLight ? 0.012 + 0.02 * draw() : -0.025 - 0.055 * draw()),
      face: 0,
      lift: 0.016,
      seed: draw(),
    });
  }
}

/** Large soft weathering over a whole wall. */
export function stain(
  site: Site,
  sheet: Sheet,
  seed: number,
  how: Stained,
): void {
  const { low, high } = sheet;
  const stains = new Stains(site, sheet, seed, how);
  const area = sheet.long((low + high) / 2) * (high - low);
  for (let i = 0; i < area * STAINS; i++) stains.cloud();
  const from = [high, ...how.ledges.filter((y) => y < high - 1)];
  for (let i = 0; i < area * STAINS * 7; i++) stains.thread(from);
}

/** Long cracks that wander up from the ground, along the joints of the stone. */
export function cracks(
  site: Site,
  sheet: Sheet,
  seed: number,
  {
    shade,
    field,
    count,
  }: Pick<Stained, "shade" | "field"> & { readonly count: number },
): void {
  const draw = drawsFrom(seed + 57);
  const { low, high } = sheet;
  for (let i = 0; i < count; i++) {
    let t = draw();
    let v = lerp(Math.max(0, low), high, 0.1 + 0.5 * draw());
    const long = (high - v) * (0.3 + 0.5 * draw());
    for (let k = 0; k < long / 0.16; k++) {
      const side = wobble(draw, 0.9);
      const a = sheet.at(t, v);
      const next = t + (side * 0.2) / sheet.long(v);
      const b = sheet.at(next, v + 0.16);
      const room =
        field === undefined ? 9 : Math.min(field(t, v), field(next, v + 0.16));
      if (room < 0.05) break;
      const n = sheet.normal(t, v);
      site.paint.bags.solids.add({
        p: along(mix(a, b, 0.5), n, 0.03),
        n,
        dir: normalized(sub(b, a)),
        w: gapOf(a, b) * 0.7,
        h: 0.012 + 0.03 * (1 - (k * 0.16) / long),
        mark: MARK.streak,
        row: site.hue.main,
        tone: shade(t, v)[0] - 0.26,
        face: 0,
        lift: 0.02,
        seed: draw(),
      });
      t = next;
      v += 0.16;
    }
  }
}
