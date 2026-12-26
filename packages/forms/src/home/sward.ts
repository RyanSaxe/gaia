import { add, clamp, drawsFrom, fbm, smooth } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { R } from "../paint/light.ts";
import type { RoofSheet } from "./roofsheet.ts";
import type { Site } from "./site.ts";
import { facing, sloped } from "./turns.ts";

const KINDS = [R.daisy, R.sun, R.rose, R.daisy, R.violet] as const;

type Spot = readonly [t: number, k: number];

/** Places set out in rows, for a place left out would show as a hole in the meadow. */
function inRows(
  { asked }: RoofSheet,
  count: number,
  draw: Draw,
): (i: number) => Spot {
  const { long, deep } = asked;
  const across = Math.max(1, Math.round(Math.sqrt((count * long) / deep)));
  const down = Math.ceil(count / across);
  const jittered = (i: number, of: number): number =>
    (i + 0.5 + wobble(draw, 0.9)) / of;
  return (i) => [
    clamp(jittered(i % across, across), 0.12 / long, 1 - 0.12 / long),
    clamp(jittered(Math.floor(i / across), down), 0.1 / deep, 1 - 0.12 / deep),
  ];
}

/** The places of a meadow: rows over the slope first, and then smaller tufts close together where the sod rolls over its edge, along the eave and down either verge. */
class Meadow {
  readonly #sheet: RoofSheet;
  readonly #draw: Draw;
  readonly #count: number;
  readonly #brow: number;
  readonly #sides: number;
  readonly #inRows: (i: number) => Spot;

  constructor(sheet: RoofSheet, draw: Draw) {
    const { long, deep, isRound, isSmall } = sheet.asked;
    const per = isSmall || sheet.roofing.site.isHut ? 260 : 185;
    this.#sheet = sheet;
    this.#draw = draw;
    this.#count = Math.round((sheet.area * per) / 24);
    this.#brow = Math.round(long * 5);
    this.#sides = isRound ? 0 : Math.round(deep * 5);
    this.#inRows = inRows(sheet, this.#count, draw);
  }

  get many(): number {
    return this.#count + this.#brow + 2 * this.#sides;
  }

  /** The number of a tuft along the edges, below 0 for one in the rows. */
  edgeOf(i: number): number {
    return i - this.#count;
  }

  spot(i: number): Spot {
    const { long, deep } = this.#sheet.asked;
    const inset = 0.04 + 0.26 * this.#draw() ** 1.5;
    const e = this.edgeOf(i);
    const [brow, sides] = [this.#brow, this.#sides];
    if (e < 0) return this.#inRows(i);
    if (e < brow) return [(e + this.#draw()) / brow, 1 - inset / deep];
    const t = e < brow + sides ? inset / long : 1 - inset / long;
    return [t, (((e - brow) % sides) + this.#draw()) / sides];
  }
}

/** How lush the grass is there, and how high it stands. It is higher where the sod rolls over its edge. */
function grassAt(
  { asked, roofing }: RoofSheet,
  [t, k]: Spot,
): { readonly lush: number; readonly h: number } {
  const { site } = roofing;
  const lush = fbm(t * asked.long * 0.8 + asked.seed, k * asked.deep * 0.9, 3);
  const rim = Math.max(
    smooth(0.93, 1, k),
    smooth(0.05, 0, t),
    smooth(0.95, 1, t),
  );
  const high = 0.07 + 0.11 * smooth(0.4, 0.7, lush) + 0.05 * rim;
  return { lush, h: high * wildOf(site) * (site.isHut ? 0.72 : 1) };
}

const wildOf = ({ care }: Site): number => 0.75 + 0.6 * care.wild;

/** Turf: a small meadow, with flowers where somebody lets them stand. */
export function sward(sheet: RoofSheet): void {
  const { long, deep, seed } = sheet.asked;
  const { site } = sheet.roofing;
  const { uses } = site;
  const draw = drawsFrom(seed * 7 + 1);
  const meadow = new Meadow(sheet, draw);
  const usual = clamp(1.1 / Math.sqrt(wildOf(site)), 0.85, 1.1);
  for (let i = 0; i < meadow.many; i++) {
    const e = meadow.edgeOf(i);
    const isEdge = e >= 0;
    const [t, k] = meadow.spot(i);
    if (sheet.grown(t, k) > 0.8 || sheet.lost(t, k) > 0) continue;
    const p = sheet.at(t, k);
    if (sheet.hides(p)) continue;
    const n = sheet.normal(t, k);
    const { lush, h } = grassAt(sheet, [t, k]);
    const size = isEdge ? 0.6 : usual;
    const foot = (h - 0.13) * 0.6;
    uses.add("turf", draw, {
      p: add(p, [0, foot, 0]),
      turn: sloped(n),
      mark: h / 0.13,
      size,
      full: isEdge ? 0.6 : 1,
      tone: -0.1 + sheet.sweep(t, k) + (lush - 0.5) * 0.4,
    });
    if (isEdge && e % 2 > 0) continue;
    // Two to six flowers of one kind in every patch.
    const kind = fbm(t * long * 0.7 + seed + 30, k * deep * 0.7, 2);
    const which = Math.floor(clamp((kind - 0.3) * 2.4) * 5);
    uses.add("sown", draw, {
      // Among the upper blades of this very tuft, which hide the stems.
      p: add(p, [0, foot + size * (0.09 + 0.4 * h), 0]),
      turn: facing(n, draw() * 6.28),
      size: 1.1,
      mark: 0.8,
      full: 3 * (0.05 + 0.08 * smooth(0.5, 0.62, lush)),
      row: KINDS[Math.min(4, which)] as number,
      tone: -0.06,
    });
  }
}
