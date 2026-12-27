// The clumps on the chip. Every set of them lies there once, however many cells use it.
// Whoever uses some has a table with a head for each (heads.ts).

import type { ClumpSet } from "@gaia/pieces";
import { type Layout, Strip, bytesOf } from "../chip/strip.ts";
import { FAR_STEP, HEAD_NUMBERS, MOST_MARKS, placed } from "../heads.ts";

/** Texels added when a picture is full: 16 MB of marks, 4 of heads. */
const STEP = { marks: 2 ** 20, heads: 2 ** 18 } as const;
/** Largest shift of a clump picture's width. Shared parts use 11, so clumps use 12 or 13. */
const WIDE = { small: 12, large: 13 } as const;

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
  maxRows?: number,
): number | undefined {
  const at = put();
  if (at !== undefined) return at;
  const need = Math.ceil(count / layout.across);
  const want = Math.max(more, need);
  const grow =
    maxRows === undefined ? want : Math.min(want, maxRows - strip.rows);
  if (grow < need) return undefined;
  strip.grow(grow);
  return put();
}

export class Clumps {
  /** Width of both pictures, as a power of two. The shader asks for it, and tells clumps from parts by it. */
  readonly wide: number;
  readonly #marksLayout: Layout;
  readonly #headsLayout: Layout;
  readonly #more: { readonly marks: number; readonly heads: number };
  /** Most marks that fit in the picture and can still be addressed by a head. */
  readonly #limit: number;
  readonly #marks: Strip;
  readonly #heads: Strip;
  readonly #sets = new Map<string, HeldSet>();

  constructor(gl: WebGL2RenderingContext) {
    const biggest = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    const maxTex =
      typeof biggest === "number" && biggest >= 2 ** WIDE.small
        ? biggest
        : 2 ** WIDE.small;
    this.wide = maxTex >= 2 ** WIDE.large ? WIDE.large : WIDE.small;
    const across = 2 ** this.wide;
    this.#marksLayout = { texels: 1, across, format: "RGBA32UI" };
    this.#headsLayout = { texels: 1, across, format: "RGBA32F" };
    this.#more = {
      marks: STEP.marks / across,
      heads: STEP.heads / across,
    };
    this.#limit = Math.min(MOST_MARKS, across * maxTex);
    this.#marks = new Strip(gl, this.#marksLayout, this.#more.marks);
    this.#heads = new Strip(gl, this.#headsLayout, this.#more.heads);
  }

  get textures(): readonly [marks: WebGLTexture, heads: WebGLTexture] {
    return [this.#marks.texture, this.#heads.texture];
  }

  /** Marks that can still lie in the picture before it reaches its limit. */
  get roomLeft(): number {
    const used = this.#marks.rows * this.#marksLayout.across - this.#marks.left;
    return Math.max(0, this.#limit - used);
  }

  /** Makes sure that so many more marks fit, up to what the chip allows. */
  makeRoom(marks: number): void {
    const lacks = marks - this.#marks.left;
    if (lacks <= 0) return;
    const { across } = this.#marksLayout;
    const maxRows = Math.floor(this.#limit / across);
    const grow = Math.min(
      Math.ceil(lacks / across),
      maxRows - this.#marks.rows,
    );
    if (grow > 0) this.#marks.grow(grow);
  }

  #put(set: ClumpSet): HeldSet {
    const count = marksOf(set);
    const room = rounded(count);
    const strip = this.#marks;
    const { across } = this.#marksLayout;
    const maxRows = Math.floor(this.#limit / across);
    const put = (): number | undefined => strip.put(set.marks, count, room);
    const at = roomIn(
      strip,
      this.#marksLayout,
      this.#more.marks,
      put,
      room,
      maxRows,
    );
    if (at === undefined || at + room > this.#limit) {
      if (at !== undefined) strip.give(at, room);
      throw new Error(`There are more than ${this.#limit} marks in clumps.`);
    }
    return { at, room, heads: set.heads, users: 0 };
  }

  holdSet(name: string, set: ClumpSet): number {
    if (this.#sets.has(name)) this.releaseSet(name);
    this.#sets.set(name, this.#put(set));
    return marksOf(set) * bytesOf(this.#marksLayout);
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
    const at = roomIn(
      this.#heads,
      this.#headsLayout,
      this.#more.heads,
      put,
      count,
    ) as number;
    for (const set of named) set.users++;
    const bytes =
      heads.byteLength + (own ? marksOf(own) * bytesOf(this.#marksLayout) : 0);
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
