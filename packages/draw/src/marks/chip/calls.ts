// Gathers what one picture draws into few calls. A row is one instance of a call: up
// to 2,048 marks of one thing. Rows that need the same program, the same pictures and
// the same number of corners are drawn at once.
//
// Nothing here makes an object for each row. The browser would have to clear them
// away every few pictures, and a person who walks would feel that as a jerk.

import { PER_STAND } from "../../view/stand.ts";
import type { Look } from "../bags.ts";

type Gl = WebGL2RenderingContext;

/** The most marks of a row, and the fewest that a call has corners for. */
export const MOST = 2048;
export const LEAST = 32;

const CORNERS = 6;
const FLOAT = 4;
/** Numbers of an attribute. */
const VEC4 = 4;
/** The chip may still read what it was given for the last pictures, so each picture writes into another buffer. */
const RING = 6;

/** What all rows of a call have in common. */
export interface Alike {
  readonly look: Look;
  readonly page: number;
  readonly texture: WebGLTexture;
  /** Whether its marks come from the library of clumps. */
  readonly isClumps: boolean;
  /** Whether it is so near that its shadow may be in the maps. */
  readonly isShaded: boolean;
  /** Whether its marks are so small that each is drawn as one point. */
  readonly isSmall: boolean;
  /** The marks that each row has room for. */
  readonly room: number;
}

const PAGES = 1024;

/** A number that is the same for what can be drawn at once. */
const idOf = ({
  look,
  page,
  isClumps,
  isShaded,
  isSmall,
  room,
}: Alike): number => {
  const paint = (look.number * PAGES + page) * 2 + Number(isClumps);
  const way = (paint * 2 + Number(isShaded)) * 2 + Number(isSmall);
  return way * 16 + Math.log2(room / LEAST);
};

/** The rows of one call, as runs of rows in the lists they lie in. */
export class Call implements Alike {
  readonly id: number;
  readonly look: Look;
  readonly page: number;
  readonly isClumps: boolean;
  readonly isShaded: boolean;
  readonly isSmall: boolean;
  readonly room: number;
  texture: WebGLTexture;
  /** How many rows it has in this picture, and in how many runs. */
  rows = 0;
  runs = 0;
  readonly lists: Float32Array[] = [];
  /** For each run where its rows stand, if its list doesn't say so. */
  readonly stands: (Float32Array | undefined)[] = [];
  readonly places: number[] = [];
  readonly firsts: number[] = [];
  readonly counts: number[] = [];

  constructor(id: number, alike: Alike) {
    this.id = id;
    this.look = alike.look;
    this.page = alike.page;
    this.texture = alike.texture;
    this.isClumps = alike.isClumps;
    this.isShaded = alike.isShaded;
    this.isSmall = alike.isSmall;
    this.room = alike.room;
  }

  /** Adds rows of a list to this picture. */
  show(list: Float32Array, first: number, count: number): void {
    this.stands[this.runs] = undefined;
    this.#add(list, first, count);
  }

  /** Adds row `first` of a list that leaves out the stand, once for each of `count` stands from `place` on. */
  showAt(
    list: Float32Array,
    first: number,
    stands: Float32Array,
    place: number,
    count: number,
  ): void {
    this.stands[this.runs] = stands;
    this.places[this.runs] = place;
    this.#add(list, first, count);
  }

  #add(list: Float32Array, first: number, count: number): void {
    this.lists[this.runs] = list;
    this.firsts[this.runs] = first;
    this.counts[this.runs++] = count;
    this.rows += count;
  }
}

const alikeOf = ({
  look,
  page,
  texture,
  isClumps,
  isShaded,
  isSmall,
  room,
}: Call): Alike => ({
  look,
  page,
  texture,
  isClumps,
  isShaded,
  isSmall,
  room,
});

export type Order = (a: Call, b: Call) => number;

/** The index list of squares, four corners each, for all who draw marks. */
export function squaresOn(gl: Gl): WebGLBuffer {
  const index = new Uint16Array(MOST * CORNERS);
  for (let i = 0; i < MOST; i++) {
    const o = i * 4;
    index.set([o, o + 1, o + 2, o + 1, o + 3, o + 2], i * CORNERS);
  }
  const buffer = gl.createBuffer();
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
  return buffer;
}

interface Ring {
  readonly buffer: WebGLBuffer;
  bytes: number;
}

export class Calls {
  readonly #gl: Gl;
  /** Numbers of a row. */
  readonly #wide: number;
  readonly #vao: WebGLVertexArrayObject;
  readonly #ring: Ring[];
  #turn = 0;
  readonly #calls = new Map<number, Call>();
  readonly #busy: Call[] = [];
  #all = new Float32Array(0);

  constructor(gl: Gl, wide: number, squares: WebGLBuffer) {
    this.#gl = gl;
    this.#wide = wide;
    this.#ring = Array.from({ length: RING }, () => ({
      buffer: gl.createBuffer(),
      bytes: 0,
    }));
    this.#vao = gl.createVertexArray();
    gl.bindVertexArray(this.#vao);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, squares);
    for (let a = 0; a < wide / VEC4; a++) {
      gl.enableVertexAttribArray(a);
      gl.vertexAttribDivisor(a, 1);
    }
    gl.bindVertexArray(null);
  }

  begin(): void {
    for (const call of this.#calls.values()) {
      call.rows = 0;
      call.runs = 0;
    }
  }

  of(alike: Alike): Call {
    const id = idOf(alike);
    const had = this.#calls.get(id);
    if (had) return had;
    const call = new Call(id, alike);
    this.#calls.set(id, call);
    return call;
  }

  /** The same call for rows with room for another number of marks. */
  sized(call: Call, room: number): Call {
    if (room === call.room) return call;
    const had = this.#calls.get(call.id + Math.log2(room / call.room));
    return had ?? this.of({ ...alikeOf(call), room });
  }

  /** Puts all rows of the calls that are drawn one after another, and says how many there are. */
  #gather(isSoft: boolean, order: Order): number {
    const busy = this.#busy;
    busy.length = 0;
    let rows = 0;
    for (const call of this.#calls.values()) {
      if (call.rows === 0 || call.look.isSoft !== isSoft) continue;
      busy.push(call);
      rows += call.rows;
    }
    busy.sort(order);
    const wide = this.#wide;
    if (this.#all.length < rows * wide) {
      this.#all = new Float32Array(Math.ceil(rows * 1.5) * wide);
    }
    let to = 0;
    for (const call of busy) {
      for (let i = 0; i < call.runs; i++) to = this.#lay(call, i, to);
    }
    return rows;
  }

  /** Copies a run of rows to where the numbers from `to` on lie, and says where the next begins. */
  #lay(call: Call, run: number, to: number): number {
    const all = this.#all;
    const from = call.lists[run] as Float32Array;
    const stands = call.stands[run];
    const first = call.firsts[run] as number;
    const count = call.counts[run] as number;
    let next = to;
    if (stands === undefined) {
      const end = (first + count) * this.#wide;
      for (let o = first * this.#wide; o < end; o++) {
        all[next++] = from[o] as number;
      }
      return next;
    }
    const rest = this.#wide - PER_STAND;
    const start = first * rest;
    let stand = (call.places[run] as number) * PER_STAND;
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < PER_STAND; k++) {
        all[next++] = stands[stand++] as number;
      }
      for (let k = 0; k < rest; k++) all[next++] = from[start + k] as number;
    }
    return next;
  }

  #upload(rows: number): void {
    const gl = this.#gl;
    const ring = this.#ring[this.#turn] as Ring;
    this.#turn = (this.#turn + 1) % RING;
    const bytes = rows * this.#wide * FLOAT;
    gl.bindBuffer(gl.ARRAY_BUFFER, ring.buffer);
    if (bytes > ring.bytes) {
      ring.bytes = this.#all.byteLength;
      gl.bufferData(gl.ARRAY_BUFFER, ring.bytes, gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.#all, 0, rows * this.#wide);
  }

  /** Draws the soft rows or all others. `prepare` makes the program of a call ready. */
  draw(isSoft: boolean, order: Order, prepare: (call: Call) => void): void {
    const rows = this.#gather(isSoft, order);
    if (rows === 0) return;
    const gl = this.#gl;
    gl.bindVertexArray(this.#vao);
    this.#upload(rows);
    const stride = this.#wide * FLOAT;
    let first = 0;
    for (const call of this.#busy) {
      prepare(call);
      for (let a = 0; a < this.#wide / VEC4; a++) {
        const at = first * stride + a * VEC4 * FLOAT;
        gl.vertexAttribPointer(a, VEC4, gl.FLOAT, false, stride, at);
      }
      if (call.isSmall) {
        gl.drawArraysInstanced(gl.POINTS, 0, call.room, call.rows);
      } else {
        const count = call.room * CORNERS;
        const type = gl.UNSIGNED_SHORT;
        gl.drawElementsInstanced(gl.TRIANGLES, count, type, 0, call.rows);
      }
      first += call.rows;
    }
    gl.bindVertexArray(null);
  }

  drop(): void {
    for (const { buffer } of this.#ring) this.#gl.deleteBuffer(buffer);
    this.#gl.deleteVertexArray(this.#vao);
  }
}
