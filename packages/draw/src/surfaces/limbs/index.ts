// Draws trunks, branches and beams from their words. Many builds at many stands are
// some tens of draws.

import type { PackedSweeps } from "@gaia/pieces";
import { Program, type Values } from "../../gl/program.ts";
import type { Frame, Slice } from "../../view/frame.ts";
import type { Group, Seen } from "../../view/seen.ts";
import { PER_STAND } from "../../view/stand.ts";
import { LIMB_PART_TEXT, LIMB_SHADE_TEXT, LIMB_TEXT } from "../text/index.ts";
import { type Blocks, listsOf } from "./lists.ts";
import { STRAY } from "./measure.ts";
import { type Batch, Batches, roundedUp } from "./order.ts";
import { type Place, Pages, bytesOf, texelOf } from "./pages.ts";
import { PER_LIMBED, Sheaves } from "./sheaf.ts";

type Gl = WebGL2RenderingContext;

/** The limbs of a build with the paper they are painted on. */
export interface Limbed {
  readonly patch: number;
  readonly rough: number;
  readonly packed: PackedSweeps;
}

/** A list with the draws it goes to. */
interface Listed extends Blocks {
  readonly solidly: Batch;
  readonly palely: Batch;
}

/** The lists for some stray, as `List` says. */
interface SeenList {
  readonly stray: number;
  readonly solidTo: number;
  readonly solid: Listed;
  readonly fading: Listed;
}

/** Limbs on the chip. */
interface Held {
  /** The finest comes first. */
  readonly seen: readonly SeenList[];
  readonly shade: Listed;
  readonly hasRopes: boolean;
  readonly place: Place;
  /** Where its words begin, in texels, and its blocks, in blocks. */
  readonly words: number;
  readonly blocks: number;
  readonly low: PackedSweeps["low"];
  readonly high: PackedSweeps["high"];
  readonly across: number;
}

interface HeldBuild {
  readonly limbs: readonly Held[];
  readonly drape: number;
}

/** One list at one stand. */
interface Entry {
  batch: Batch;
  held: Held;
  list: Blocks;
  drape: number;
  /** Where its stand lies among the numbers of all. */
  from: number;
}

interface Room {
  readonly buffer: WebGLBuffer;
  /** In bytes. */
  size: number;
}

/** A chip may still read what the last pictures were drawn from, so buffers take turns. */
const TURNS = 6;

const outside = (v: number, low: number, high: number): number =>
  Math.max(0, low - v, v - high);

export class Limbs {
  readonly #gl: Gl;
  readonly #seen: Program;
  readonly #parting: Program;
  readonly #shade: Program;
  readonly #pages: Pages;
  readonly #sheaves: Sheaves;
  readonly #builds = new Map<string, HeldBuild>();
  readonly #styles: Pick<Limbed, "patch" | "rough">[] = [];
  readonly #batches = new Batches();
  readonly #buffers: readonly Room[];
  #turn = 0;
  /** Kept from picture to picture. Only the first `#count` count. */
  readonly #entries: Entry[] = [];
  #count = 0;
  #numbers = new Float32Array(1024 * PER_LIMBED);
  #names = new Uint32Array(this.#numbers.buffer);

  constructor(gl: Gl) {
    this.#gl = gl;
    this.#seen = new Program(gl, LIMB_TEXT);
    this.#parting = new Program(gl, LIMB_PART_TEXT);
    this.#shade = new Program(gl, LIMB_SHADE_TEXT);
    this.#pages = new Pages(gl);
    this.#sheaves = new Sheaves(gl);
    this.#buffers = Array.from({ length: TURNS }, () => ({
      buffer: gl.createBuffer(),
      size: 0,
    }));
  }

  get programs(): readonly Program[] {
    return [this.#seen, this.#shade];
  }

  get parting(): readonly Program[] {
    return [this.#parting];
  }

  /** Gives the bytes that they take on the chip. */
  hold(build: string, limbs: readonly Limbed[], drape: number): number {
    const held = limbs.map((own) => this.#hold(own));
    this.#builds.set(build, { limbs: held, drape });
    return held.reduce((sum, { place }) => sum + bytesOf(place), 0);
  }

  #hold({ patch, rough, packed }: Limbed): Held {
    const { words, low, high } = packed;
    const { blocks, seen, shade, hasRopes } = listsOf(packed);
    const place = this.#pages.put([words, blocks]);
    for (const { solid, fading } of [
      ...seen,
      { solid: shade, fading: shade },
    ]) {
      for (const { quads, count } of [solid, fading]) {
        if (count > 0) this.#sheaves.reach(quads, roundedUp(count));
      }
    }
    const alike = { page: place.page, style: this.#styleOf(patch, rough) };
    const listed = (list: Blocks): Listed => {
      const own = { ...alike, quads: list.quads };
      const batchFor = (isFading: boolean): Batch =>
        this.#batches.of(list.count, { ...own, isFading });
      return { ...list, solidly: batchFor(false), palely: batchFor(true) };
    };
    return {
      place,
      words: texelOf(place),
      blocks: texelOf(place) * 2 + words.length,
      seen: seen.map(({ stray, solidTo, solid, fading }) => ({
        stray,
        solidTo,
        solid: listed(solid),
        fading: listed(fading),
      })),
      shade: listed(shade),
      hasRopes,
      low,
      high,
      across: Math.hypot(...high.map((v, a) => v - (low[a] as number))),
    };
  }

  #styleOf(patch: number, rough: number): number {
    const had = this.#styles.findIndex(
      (style) => style.patch === patch && style.rough === rough,
    );
    return had < 0 ? this.#styles.push({ patch, rough }) - 1 : had;
  }

  release(build: string): void {
    for (const { place } of this.#builds.get(build)?.limbs ?? []) {
      this.#pages.release(place);
    }
    this.#builds.delete(build);
  }

  draw({ camera, from, seen, values, isOfParts }: Frame): void {
    /** Meters that a limb may stray for each meter from the eye. */
    const stray = (STRAY.pixels * camera.lens.fine) / camera.pixels;
    this.#begin();
    for (const group of [...seen.near, ...seen.limbs]) {
      this.#place(group, (held, at, drape) => {
        const near = this.#nearest(seen.stands, at, held, from);
        // A stand on a slope leans a little, so it may be somewhat nearer than its box.
        const list = listFor(held.seen, stray * 0.95 * Math.max(0, near - 1));
        const farthest = stray * (near + held.across + 1);
        const isFading = farthest >= list.solidTo;
        this.#add(held, list.solid, at, drape, isFading);
        this.#add(held, list.fading, at, drape, true);
      });
    }
    const program = isOfParts ? this.#parting : this.#seen;
    this.#drawAll(seen, program, values, () => {
      program.set("uShadowOn", 1);
      program.set("uStray", stray);
    });
  }

  /** Draws what the sun sees of them. */
  cast({ seen, values }: Slice): void {
    this.#begin();
    for (const group of seen.near) {
      this.#place(group, (held, at, drape) =>
        this.#add(held, held.shade, at, drape, false),
      );
    }
    this.#drawAll(seen, this.#shade, values);
  }

  #begin(): void {
    this.#batches.clear();
    this.#count = 0;
  }

  /** Meters of its own from the eye to the nearest that a build's limbs may be. */
  #nearest(
    stands: Float32Array,
    at: number,
    { low, high }: Held,
    [ex, ey, ez]: Frame["from"],
  ): number {
    const scale = stands[at + 3] as number;
    const yaw = stands[at + 4] as number;
    const x = (ex - (stands[at] as number)) / scale;
    const y = (ey - (stands[at + 1] as number)) / scale;
    const z = (ez - (stands[at + 2] as number)) / scale;
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    const dx = outside(x * c - z * s, low[0], high[0]);
    const dy = outside(y, low[1], high[1]);
    const dz = outside(x * s + z * c, low[2], high[2]);
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  #place(
    { build, first, count }: Group,
    each: (held: Held, at: number, drape: number) => void,
  ): void {
    const own = this.#builds.get(build);
    if (!own) return;
    for (let i = first; i < first + count; i++) {
      for (const held of own.limbs) each(held, i * PER_STAND, own.drape);
    }
  }

  #add(
    held: Held,
    list: Listed,
    from: number,
    drape: number,
    isFading: boolean,
  ): void {
    if (list.count === 0) return;
    const batch = isFading ? list.palely : list.solidly;
    this.#batches.add(batch);
    const entry = this.#entries[this.#count++];
    if (entry === undefined) {
      this.#entries.push({ batch, held, list, drape, from });
      return;
    }
    entry.batch = batch;
    entry.held = held;
    entry.list = list;
    entry.drape = drape;
    entry.from = from;
  }

  /** Lays the instances in the order of their draws. */
  #lay({ stands }: Seen): void {
    if (this.#count * PER_LIMBED > this.#numbers.length) {
      this.#numbers = new Float32Array(this.#count * 2 * PER_LIMBED);
      this.#names = new Uint32Array(this.#numbers.buffer);
    }
    for (let i = 0; i < this.#count; i++) {
      const { batch, held, list, drape, from } = this.#entries[i] as Entry;
      const at = batch.into.next++ * PER_LIMBED;
      for (let k = 0; k < PER_STAND; k++) {
        this.#numbers[at + k] = stands[from + k] as number;
      }
      this.#names[at + 8] = held.blocks + list.start;
      this.#names[at + 9] = list.count * 2 + Number(held.hasRopes);
      this.#names[at + 10] = held.words;
      this.#numbers[at + 11] = drape;
    }
  }

  #upload(): void {
    const gl = this.#gl;
    this.#turn = (this.#turn + 1) % TURNS;
    const own = this.#buffers[this.#turn] as Room;
    const count = this.#count * PER_LIMBED;
    gl.bindBuffer(gl.ARRAY_BUFFER, own.buffer);
    if (count * 4 > own.size) {
      own.size = count * 6;
      gl.bufferData(gl.ARRAY_BUFFER, own.size, gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.#numbers, 0, count);
  }

  #drawAll(
    seen: Seen,
    program: Program,
    values: Values,
    more: () => void = () => {},
  ): void {
    if (this.#count === 0) return;
    const gl = this.#gl;
    const draws = this.#batches.laid();
    this.#lay(seen);
    this.#upload();
    program.use(values);
    more();
    for (const { page, style, quads, blocks, isFading, ...where } of draws) {
      const { patch, rough } = this.#styles[style] as Limbed;
      // Four samples show a pixel that is only partly covered.
      if (isFading) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      program.set("uPatch", patch);
      program.set("uRough", rough);
      program.set("uQuads", quads);
      program.bind("uSweeps", gl.TEXTURE_2D, this.#pages.textureOf(page));
      this.#sheaves.draw(quads, blocks, where);
    }
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.bindVertexArray(null);
  }

  drop(): void {
    this.#builds.clear();
    const all = [...this.programs, ...this.parting];
    for (const program of all) program.drop();
    this.#pages.drop();
    this.#sheaves.drop();
    for (const { buffer } of this.#buffers) this.#gl.deleteBuffer(buffer);
  }
}

/** The coarsest list that strays no farther, or the finest. */
function listFor(lists: readonly SeenList[], stray: number): SeenList {
  let i = lists.length - 1;
  while (i > 0 && (lists[i] as SeenList).stray > stray) i--;
  return lists[i] as SeenList;
}
