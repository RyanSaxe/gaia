// Pictures that hold numbers for shaders, one item after another, row after row. An
// item is a mark, a use of a part or a texel of a head.

import { OWN } from "../../gl/units.ts";
import { Spans } from "./spans.ts";

type Gl = WebGL2RenderingContext;
type Numbers = Uint16Array | Uint32Array | Float32Array;

export interface Layout {
  /** Texels of an item, and items in a row. */
  readonly texels: number;
  readonly across: number;
  readonly format: "RGBA16UI" | "RGBA32UI" | "RGBA32F";
}

/** Numbers of a texel. */
const PER_TEXEL = 4;
const BYTES = { RGBA16UI: 8, RGBA32UI: 16, RGBA32F: 16 } as const;

export const bytesOf = ({ texels, format }: Layout): number =>
  texels * BYTES[format];

const TOLD = {
  RGBA16UI: ["RGBA_INTEGER", "UNSIGNED_SHORT"],
  RGBA32UI: ["RGBA_INTEGER", "UNSIGNED_INT"],
  RGBA32F: ["RGBA", "FLOAT"],
} as const;

/** Binds a picture where nobody counts on what lies there, so that those of the whole frame stay in their units. */
export function bindApart(gl: Gl, texture: WebGLTexture): void {
  gl.activeTexture(gl.TEXTURE0 + OWN[0]);
  gl.bindTexture(gl.TEXTURE_2D, texture);
}

/** One picture, and which of its places are free. */
export class Strip {
  readonly #gl: Gl;
  readonly #layout: Layout;
  readonly #spans: Spans;
  #texture: WebGLTexture;

  constructor(gl: Gl, layout: Layout, rows: number) {
    this.#gl = gl;
    this.#layout = layout;
    this.#spans = new Spans(rows * layout.across);
    this.#texture = this.#made(rows);
  }

  get texture(): WebGLTexture {
    return this.#texture;
  }

  get rows(): number {
    return this.#spans.size / this.#layout.across;
  }

  get left(): number {
    return this.#spans.left;
  }

  #made(rows: number): WebGLTexture {
    const gl = this.#gl;
    const { across, texels, format } = this.#layout;
    const texture = gl.createTexture();
    bindApart(gl, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl[format], across * texels, rows);
    for (const [what, value] of [
      [gl.TEXTURE_MIN_FILTER, gl.NEAREST],
      [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ] as const) {
      gl.texParameteri(gl.TEXTURE_2D, what, value);
    }
    return texture;
  }

  /** Puts so many items in and says at which place the first lies, or nothing if they find no room. They may take more `room` than they fill. */
  put(numbers: Numbers, count: number, room = count): number | undefined {
    const at = this.#spans.take(room);
    if (at !== undefined) this.#write(numbers, count, at);
    return at;
  }

  #write(numbers: Numbers, count: number, at: number): void {
    const { across } = this.#layout;
    bindApart(this.#gl, this.#texture);
    this.#gl.pixelStorei(this.#gl.UNPACK_ALIGNMENT, 1);
    // It may begin and end within a row.
    const first = Math.min(count, (across - (at % across)) % across);
    const whole = Math.floor((count - first) / across) * across;
    let done = 0;
    for (const part of [first, whole, count - first - whole]) {
      if (part === 0) continue;
      this.#rectangle(numbers, done, part, at + done);
      done += part;
    }
  }

  #rectangle(numbers: Numbers, from: number, count: number, at: number): void {
    const gl = this.#gl;
    const { across, texels, format } = this.#layout;
    const [order, type] = TOLD[format];
    const each = texels * PER_TEXEL;
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      (at % across) * texels,
      Math.floor(at / across),
      Math.min(count, across) * texels,
      Math.ceil(count / across),
      gl[order],
      gl[type],
      numbers.subarray(from * each, (from + count) * each),
    );
  }

  give(at: number, count: number): void {
    this.#spans.give(at, count);
  }

  /** Makes room for more. What is held is copied on the chip and stays in its place. */
  grow(rows: number): void {
    const gl = this.#gl;
    // Without it a picture of floats can't be copied from.
    gl.getExtension("EXT_color_buffer_float");
    const [was, height] = [this.#texture, this.rows];
    this.#texture = this.#made(height + rows);
    const from = gl.createFramebuffer();
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
    gl.framebufferTexture2D(
      gl.READ_FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      was,
      0,
    );
    if (
      gl.checkFramebufferStatus(gl.READ_FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE
    ) {
      throw new Error(
        `The chip can't copy a picture of ${this.#layout.format}.`,
      );
    }
    const wide = this.#layout.across * this.#layout.texels;
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, wide, height);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.deleteFramebuffer(from);
    gl.deleteTexture(was);
    this.#spans.widen(rows * this.#layout.across);
  }

  drop(): void {
    this.#gl.deleteTexture(this.#texture);
  }
}

/** Where something lies among several pictures. */
export interface Spot {
  readonly strip: Strip;
  /** The number of its picture. */
  readonly page: number;
  readonly at: number;
  readonly count: number;
}

/** As many pictures as are needed. One draw reads from one of them. */
export class Pages {
  readonly #gl: Gl;
  readonly #layout: Layout;
  readonly #rows: number;
  readonly #strips: Strip[] = [];

  constructor(gl: Gl, layout: Layout, rows: number) {
    this.#gl = gl;
    this.#layout = layout;
    this.#rows = rows;
  }

  put(numbers: Numbers, count: number): Spot {
    for (const [page, strip] of this.#strips.entries()) {
      const at = strip.put(numbers, count);
      if (at !== undefined) return { strip, page, at, count };
    }
    // What is larger than a page gets one that is as large as itself.
    const rows = Math.max(this.#rows, Math.ceil(count / this.#layout.across));
    const strip = new Strip(this.#gl, this.#layout, rows);
    const page = this.#strips.push(strip) - 1;
    return { strip, page, at: strip.put(numbers, count) as number, count };
  }

  give({ strip, at, count }: Spot): void {
    strip.give(at, count);
  }

  drop(): void {
    for (const strip of this.#strips) strip.drop();
    this.#strips.length = 0;
  }
}
