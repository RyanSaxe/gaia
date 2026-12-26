// The clumps on the chip. Every set of them lies there once, however many cells use it.
// Whoever uses some has a table with a head for each (heads.ts).

import type { ClumpSet } from "@gaia/pieces";
import { type Layout, Strip, bytesOf } from "../chip/strip.ts";
import { FAR_STEP, HEAD_NUMBERS, MOST_MARKS, placed } from "../heads.ts";

/** Both pictures are so wide, as a power of two. The shader asks for it, and tells clumps from parts by it. */
export const WIDE = 12;
const MARKS: Layout = { texels: 1, across: 2 ** WIDE, format: "RGBA32UI" };
const HEADS: Layout = { texels: 1, across: 2 ** WIDE, format: "RGBA32F" };
/** Rows that a picture gets more of when it is full: 16 MB of marks, 4 of heads. */
const MORE = { marks: 256, heads: 64 } as const;

/** A set on the chip, and how many tables name it. */
interface HeldSet {
  readonly at: number;
  readonly room: number;
  readonly heads: Float32Array;
  users: number;
}

/** The heads of one who uses clumps. */
export interface Table {
  readonly at: number;
  readonly heads: Float32Array;
  /** The sets it names, and one of its own. */
  readonly sets: readonly string[];
  readonly own: HeldSet | undefined;
  readonly bytes: number;
}

const rounded = (count: number): number =>
  Math.ceil(count / FAR_STEP) * FAR_STEP;

const marksOf = ({ marks }: ClumpSet): number => marks.length / 4;

/** Puts numbers in, and makes the picture larger if they find no room. */
function roomIn(
  strip: Strip,
  layout: Layout,
  more: number,
  put: () => number | undefined,
  count: number,
): number {
  const at = put();
  if (at !== undefined) return at;
  strip.grow(Math.max(more, Math.ceil(count / layout.across)));
  return put() as number;
}

export class Clumps {
  readonly #marks: Strip;
  readonly #heads: Strip;
  readonly #sets = new Map<string, HeldSet>();

  constructor(gl: WebGL2RenderingContext) {
    this.#marks = new Strip(gl, MARKS, MORE.marks);
    this.#heads = new Strip(gl, HEADS, MORE.heads);
  }

  get textures(): readonly [marks: WebGLTexture, heads: WebGLTexture] {
    return [this.#marks.texture, this.#heads.texture];
  }

  /** Makes sure that so many more marks fit. */
  makeRoom(marks: number): void {
    const lacks = marks - this.#marks.left;
    if (lacks > 0) this.#marks.grow(Math.ceil(lacks / MARKS.across));
  }

  #put(set: ClumpSet): HeldSet {
    const count = marksOf(set);
    const room = rounded(count);
    const strip = this.#marks;
    const put = (): number | undefined => strip.put(set.marks, count, room);
    const at = roomIn(strip, MARKS, MORE.marks, put, room);
    if (at + room > MOST_MARKS) {
      strip.give(at, room);
      throw new Error(`There are more than ${MOST_MARKS} marks in clumps.`);
    }
    return { at, room, heads: set.heads, users: 0 };
  }

  holdSet(name: string, set: ClumpSet): number {
    if (this.#sets.has(name)) this.releaseSet(name);
    this.#sets.set(name, this.#put(set));
    return marksOf(set) * bytesOf(MARKS);
  }

  /** A set that somebody still uses can't be let go, or another's marks would be drawn in its place. */
  releaseSet(name: string): void {
    const set = this.#sets.get(name);
    if (!set) return;
    if (set.users > 0) throw new Error(`Clumps still in use: ${name}.`);
    this.#marks.give(set.at, set.room);
    this.#sets.delete(name);
  }

  /** The sets with these names. Throws if one of them is not there. */
  expect(names: readonly string[]): readonly HeldSet[] {
    return names.map((name) => {
      const set = this.#sets.get(name);
      if (!set) throw new Error(`Clumps are not there yet: ${name}.`);
      return set;
    });
  }

  /** Makes a table for the clumps of some sets, one set after another, and then for those of `own`. */
  tableFor(names: readonly string[], own?: ClumpSet): Table {
    const named = this.expect(names);
    const held = own && this.#put(own);
    const sets = held ? [...named, held] : named;
    const heads = joined(sets);
    const count = heads.length / 4;
    const put = (): number | undefined => this.#heads.put(heads, count);
    const at = roomIn(this.#heads, HEADS, MORE.heads, put, count);
    for (const set of named) set.users++;
    const bytes = heads.byteLength + (own ? marksOf(own) * bytesOf(MARKS) : 0);
    return { at, heads, sets: names, own: held, bytes };
  }

  releaseTable({ at, heads, sets, own }: Table): void {
    this.#heads.give(at, heads.length / 4);
    for (const name of sets) {
      const set = this.#sets.get(name);
      if (set) set.users--;
    }
    if (own) this.#marks.give(own.at, own.room);
  }

  drop(): void {
    this.#marks.drop();
    this.#heads.drop();
  }
}

/** The heads of all sets, their marks counted one set after another. */
function joined(sets: readonly HeldSet[]): Float32Array {
  const heads = new Float32Array(
    sets.reduce((sum, set) => sum + set.heads.length, 0),
  );
  let [first, count] = [0, 0];
  for (const { at, room, heads: own } of sets) {
    heads.set(own, first);
    for (let h = first; h < first + own.length; h += HEAD_NUMBERS) {
      placed(heads, h, count, at - count);
    }
    first += own.length;
    count += room;
  }
  return heads;
}
