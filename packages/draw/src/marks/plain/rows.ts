// The rows of plain marks: for every bag of a thing, and each place it stands at, one
// row for up to 2,048 marks. They are written anew for every picture.

import { STILL, PER_STAND } from "../../view/stand.ts";
import type { Look } from "../bags.ts";
import { type Alike, Calls, LEAST, MOST, type Order } from "../chip/calls.ts";
import type { Country } from "../patch.ts";
import type { Fade } from "./fades.ts";
import type { Level } from "./level.ts";

/** Numbers of a row, ten attributes of four:
 *   0  the stand
 *   8  low corner 3, the height up to which it leans
 *  12  size of the box 3, below zero where marks have a rank of their own, and else one over their number
 *  16  what the largest step of each stands for: radius, lift, sway, twig
 *  20  tone 2, the pixels at which marks leave, the least pixels of a mark
 *  24  where it fades in and out
 *  28  its first mark on the chip, its number in the bag, how many, two palettes or -1
 *  32  rectangle of the palettes, and their shares at its corners */
const ROW = 40;

/** Soft marks lie on each other in the order in which they are drawn, so theirs are in few sizes. */
const SOFT = { least: 64, step: 8 } as const;

const hard: Order = (a, b) =>
  Number(a.isSmall) - Number(b.isSmall) ||
  Number(b.isShaded) - Number(a.isShaded) ||
  a.look.number - b.look.number ||
  a.id - b.id;
const soft: Order = (a, b) =>
  a.look.number - b.look.number ||
  Number(b.isShaded) - Number(a.isShaded) ||
  a.id - b.id;

function roomFor(count: number, isSoft: boolean): number {
  let room: number = isSoft ? SOFT.least : LEAST;
  while (room < count && room < MOST) room *= isSoft ? SOFT.step : 2;
  return Math.min(room, MOST);
}

/** Things that are drawn alike. */
export interface Lot {
  readonly stands: Float32Array;
  readonly first: number;
  readonly count: number;
  readonly drape: number;
}

/** What lies in the world's own meters. */
export const HERE: Lot = { stands: STILL, first: 0, count: 1, drape: 1000 };

export interface Shown {
  readonly look: Look;
  readonly fade: Fade;
  /** How many of its marks. */
  readonly count: number;
  readonly country?: Country;
  readonly isShaded: boolean;
  readonly isSmall: boolean;
  /** Pixels at which marks leave, and the least that one has. */
  readonly leave: number;
  readonly least: number;
}

export class MarkRows {
  readonly #calls: Calls;
  #rows = new Float32Array(ROW * 1024);
  #used = 0;

  constructor(gl: WebGL2RenderingContext, squares: WebGLBuffer) {
    this.#calls = new Calls(gl, ROW, squares);
  }

  begin(): void {
    this.#calls.begin();
    this.#used = 0;
  }

  /** Finds room for one more row. Rows that are gathered already stay in the list they were written to. */
  #next(): number {
    const o = this.#used * ROW;
    if (o + ROW > this.#rows.length) {
      const more = new Float32Array(this.#rows.length * 2);
      more.set(this.#rows);
      this.#rows = more;
    }
    this.#used++;
    return o;
  }

  add(level: Level, lot: Lot, shown: Shown): void {
    const { look, isShaded, isSmall, count } = shown;
    const { page, strip } = level.spot;
    const alike: Omit<Alike, "room"> = {
      look,
      page,
      texture: strip.texture,
      isClumps: false,
      isShaded,
      isSmall: isSmall && !look.isSoft,
    };
    for (let first = 0; first < count; first += MOST) {
      const marks = Math.min(MOST, count - first);
      const room = roomFor(marks, look.isSoft);
      const call = this.#calls.of({ ...alike, room });
      const start = this.#used;
      for (let i = 0; i < lot.count; i++) {
        this.#write(level, lot, shown, { stand: lot.first + i, first, marks });
      }
      call.show(this.#rows, start, lot.count);
    }
  }

  #write(
    level: Level,
    { stands, drape }: Lot,
    { fade, country, leave, least }: Shown,
    {
      stand,
      first,
      marks,
    }: {
      readonly stand: number;
      readonly first: number;
      readonly marks: number;
    },
  ): void {
    const o = this.#next();
    const rows = this.#rows;
    const s = stand * PER_STAND;
    for (let k = 0; k < PER_STAND; k++) rows[o + k] = stands[s + k] as number;
    const { low, size, most, tone, count, reach, spot } = level;
    rows.set(low, o + 8);
    rows[o + 11] = drape;
    rows.set(size, o + 12);
    rows[o + 15] = reach === undefined ? 1 / count : -1;
    rows[o + 16] = most.radius;
    rows[o + 17] = most.lift;
    rows[o + 18] = most.flex;
    rows[o + 19] = most.stem;
    rows[o + 20] = tone.low;
    rows[o + 21] = tone.span;
    rows[o + 22] = leave;
    rows[o + 23] = least;
    rows.set(fade, o + 24);
    rows[o + 28] = spot.at + first;
    rows[o + 29] = first;
    rows[o + 30] = marks;
    rows[o + 31] = country ? country.first + country.second * 256 : -1;
    if (country) {
      rows.set(country.box, o + 32);
      rows.set(country.shares, o + 36);
    } else {
      rows.fill(0, o + 32, o + ROW);
    }
  }

  draw(isSoft: boolean, prepare: Parameters<Calls["draw"]>[2]): void {
    this.#calls.draw(isSoft, isSoft ? soft : hard, prepare);
  }

  drop(): void {
    this.#calls.drop();
  }
}
