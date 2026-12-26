// The rows of plain marks: for every bag of a thing, and each place it stands at, one
// row for up to 2,048 marks. All of a row but its stand is kept from picture to picture.

import { STILL, PER_STAND } from "../../view/stand.ts";
import type { Look } from "../bags.ts";
import {
  type Alike,
  type Call,
  Calls,
  LEAST,
  MOST,
  type Order,
} from "../chip/calls.ts";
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
/** Those that its stand doesn't say. */
const REST = ROW - PER_STAND;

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

/** Where things stand that are drawn alike. */
export interface Lot {
  readonly stands: Float32Array;
  readonly first: number;
  readonly count: number;
}

/** What lies in the world's own meters. */
export const HERE: Lot = { stands: STILL, first: 0, count: 1 };

/** What stays the same of a level while the sizes of the picture do. */
export interface Lasting {
  readonly look: Look;
  readonly fade: Fade;
  readonly drape: number;
  readonly country?: Country | undefined;
  /** Pixels at which marks leave, and the least that one has. */
  readonly leave: number;
  readonly least: number;
}

/**
 * The rows of a level, but for where they stand. They are kept from picture to picture
 * and written anew only when the level is shown in another way. Their numbers are read
 * when the picture is drawn, so nobody may show the same ones in two ways in a picture.
 */
export class LevelRows {
  #sizes: object | undefined;
  #largest = 0;
  lasting!: Lasting;
  /** How many of its marks. */
  #count = 0;
  #isShaded = false;
  #isSmall = false;
  readonly calls: Call[] = [];
  numbers = new Float32Array(0);

  /** Whether `lasting` holds for these sizes, of a picture or of a map of shadows, and for things of which the largest has this scale. */
  isFor(sizes: object, largest: number): boolean {
    return this.#sizes === sizes && this.#largest === largest;
  }

  start(sizes: object, largest: number, lasting: Lasting): void {
    this.#sizes = sizes;
    this.#largest = largest;
    this.lasting = lasting;
    this.#count = 0;
  }

  /** Whether it has to be written anew to be shown like this. */
  changes(count: number, isShaded: boolean, isSmall: boolean): boolean {
    if (
      this.#count === count &&
      this.#isShaded === isShaded &&
      this.#isSmall === isSmall
    ) {
      return false;
    }
    this.#count = count;
    this.#isShaded = isShaded;
    this.#isSmall = isSmall;
    return true;
  }
}

export class MarkRows {
  readonly #calls: Calls;

  constructor(gl: WebGL2RenderingContext, squares: WebGLBuffer) {
    this.#calls = new Calls(gl, ROW, squares);
  }

  begin(): void {
    this.#calls.begin();
  }

  /** Shows so many marks of a level at all places of a lot. `rows` has to be started. */
  add(
    level: Level,
    rows: LevelRows,
    { stands, first, count: places }: Lot,
    count: number,
    isShaded: boolean,
    isSmall: boolean,
  ): void {
    if (count === 0) return;
    if (rows.changes(count, isShaded, isSmall)) {
      this.#write(level, rows, count, isShaded, isSmall);
    }
    const { calls, numbers } = rows;
    for (let i = 0; i < calls.length; i++) {
      (calls[i] as Call).showAt(numbers, i, stands, first, places);
    }
  }

  #write(
    level: Level,
    rows: LevelRows,
    count: number,
    isShaded: boolean,
    isSmall: boolean,
  ): void {
    const { look } = rows.lasting;
    const { page, strip } = level.spot;
    const alike: Omit<Alike, "room"> = {
      look,
      page,
      texture: strip.texture,
      isClumps: false,
      isShaded,
      isSmall: isSmall && !look.isSoft,
    };
    const parts = Math.ceil(count / MOST);
    if (rows.numbers.length < parts * REST) {
      rows.numbers = new Float32Array(parts * REST);
    }
    rows.calls.length = parts;
    for (let i = 0; i < parts; i++) {
      const first = i * MOST;
      const marks = Math.min(MOST, count - first);
      const room = roomFor(marks, look.isSoft);
      rows.calls[i] = this.#calls.of({ ...alike, room });
      writeRow(rows.numbers, i * REST, level, rows.lasting, first, marks);
    }
  }

  draw(isSoft: boolean, prepare: Parameters<Calls["draw"]>[2]): void {
    this.#calls.draw(isSoft, isSoft ? soft : hard, prepare);
  }

  drop(): void {
    this.#calls.drop();
  }
}

/** Writes a row but for its stand, from number `o` on. */
function writeRow(
  into: Float32Array,
  o: number,
  { low, size, most, tone, count, reach, spot }: Level,
  { fade, drape, country, leave, least }: Lasting,
  first: number,
  marks: number,
): void {
  into.set(low, o);
  into[o + 3] = drape;
  into.set(size, o + 4);
  into[o + 7] = reach === undefined ? 1 / count : -1;
  into[o + 8] = most.radius;
  into[o + 9] = most.lift;
  into[o + 10] = most.flex;
  into[o + 11] = most.stem;
  into[o + 12] = tone.low;
  into[o + 13] = tone.span;
  into[o + 14] = leave;
  into[o + 15] = least;
  into.set(fade, o + 16);
  into[o + 20] = spot.at + first;
  into[o + 21] = first;
  into[o + 22] = marks;
  into[o + 23] = country ? country.first + country.second * 256 : -1;
  if (country) {
    into.set(country.box, o + 24);
    into.set(country.shares, o + 28);
  } else {
    into.fill(0, o + 24, o + REST);
  }
}
