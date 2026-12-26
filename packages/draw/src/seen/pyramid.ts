// What is hidden behind what. Before a picture is drawn, the depth alone of all that is
// large enough to hide other things is drawn, half as wide and as high. The first level
// is an eighth as wide and as high as the picture, and keeps of all that was drawn in a
// texel what is farthest away. Each level above it is half as large and does the same
// with every four texels. So a shader that asks for a ball needs few of them to know
// whether something nearer covers all of it.
//
// Were the depth drawn as small as the first level, a gap of a few pixels between a
// column and a wall would fall between its texels, and what is seen through it would be
// left out.
//
// It is made from the same picture that it serves, so nothing comes a picture late.

import type { Film } from "../gl/film.ts";
import { Program } from "../gl/program.ts";
import { UNITS } from "../gl/units.ts";
import { VERSION } from "../light/text/index.ts";

type Gl = WebGL2RenderingContext;

const SMALLER = 8;
/** Texels of the drawn depth along a side of one of the first level. */
const FINER = 4;
/** Texels on each side at the least, and about how many the longer side has on the last level. */
const LEAST = 16;
const LAST = 15;

const WHOLE = `${VERSION}
void main() {
  vec2 p = vec2((gl_VertexID & 1)*4 - 1, (gl_VertexID >> 1)*4 - 1);
  gl_Position = vec4(p, 0., 1.);
}`;

/** The first level. Each texel takes what is farthest away of all that was drawn in it and right beside it, because edges are drawn up to a texel off. */
const first = (farther: "min" | "max"): string => `${VERSION}
uniform highp sampler2D uFrom;
out float outZ;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy)*${FINER};
  ivec2 last = textureSize(uFrom, 0) - 1;
  float z = texelFetch(uFrom, at, 0).r;
  for (int y = -1; y <= ${FINER}; y++) {
    for (int x = -1; x <= ${FINER}; x++) {
      z = ${farther}(z, texelFetch(uFrom, clamp(at + ivec2(x, y), ivec2(0), last), 0).r);
    }
  }
  outZ = z;
}`;

/** The level above another. Where that has an odd number of texels, the last one here also takes the one that is left over. */
const next = (farther: "min" | "max"): string => `${VERSION}
uniform highp sampler2D uFrom;
out float outZ;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  ivec2 size = textureSize(uFrom, 0);
  ivec2 last = size - 1;
  ivec2 wide = 2 + (size & 1)*ivec2(equal(at, max(size/2, 1) - 1));
  float z = texelFetch(uFrom, min(at*2, last), 0).r;
  for (int y = 0; y < wide.y; y++) {
    for (int x = 0; x < wide.x; x++) {
      z = ${farther}(z, texelFetch(uFrom, min(at*2 + ivec2(x, y), last), 0).r);
    }
  }
  outZ = z;
}`;

interface Sheet {
  readonly width: number;
  readonly height: number;
  /** The number of the last level. */
  readonly last: number;
  readonly depth: WebGLTexture;
  readonly drawn: WebGLFramebuffer;
  readonly levels: WebGLTexture;
  readonly lowest: WebGLFramebuffer;
  /** A level is made here first, because a picture can't be read and written at once. */
  readonly made: WebGLTexture;
  readonly making: WebGLFramebuffer;
}

function textureOf(
  gl: Gl,
  format: GLenum,
  [width, height]: readonly [number, number],
  levels = 1,
): WebGLTexture {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, levels, format, width, height);
  for (const [what, how] of [
    [
      gl.TEXTURE_MIN_FILTER,
      levels > 1 ? gl.NEAREST_MIPMAP_NEAREST : gl.NEAREST,
    ],
    [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ] as const) {
    gl.texParameteri(gl.TEXTURE_2D, what, how);
  }
  return texture;
}

function targetOf(
  gl: Gl,
  part: GLenum,
  texture: WebGLTexture,
): WebGLFramebuffer {
  const target = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, part, gl.TEXTURE_2D, texture, 0);
  return target;
}

export class Pyramid {
  readonly #gl: Gl;
  readonly #film: Film;
  /** Whether a depth can be drawn as a color. Without that nothing counts as hidden. */
  readonly #canDraw: boolean;
  readonly #first: Program;
  readonly #next: Program;
  /** What `uOccInfo` asks for. */
  readonly info = new Float32Array(4);
  #sheet: Sheet | undefined;

  constructor(gl: Gl, film: Film) {
    this.#gl = gl;
    this.#film = film;
    this.#canDraw = gl.getExtension("EXT_color_buffer_float") !== null;
    const farther = film.isTurned ? "min" : "max";
    const [vertex, label] = [WHOLE, "what hides others"];
    this.#first = new Program(gl, { label, vertex, fragment: first(farther) });
    this.#next = new Program(gl, { label, vertex, fragment: next(farther) });
  }

  get programs(): readonly Program[] {
    return [this.#first, this.#next];
  }

  /** Takes the size of the film. It has to be known before anybody reads `info`. */
  fit(width: number, height: number): void {
    if (!this.#canDraw) return;
    const wide = Math.max(LEAST, Math.floor(width / SMALLER));
    const high = Math.max(LEAST, Math.floor(height / SMALLER));
    if (this.#sheet?.width === wide && this.#sheet.height === high) return;
    this.#letGo();
    const last = Math.max(
      1,
      Math.floor(Math.log2(Math.max(wide, high) / LAST)),
    );
    this.#sheet = this.#sheetOf(wide, high, last);
    this.info.set([wide, high, last, this.#film.isTurned ? -1 : 1]);
  }

  #sheetOf(width: number, height: number, last: number): Sheet {
    const gl = this.#gl;
    gl.activeTexture(gl.TEXTURE0 + UNITS.uOccPyr);
    const half = [Math.max(1, width >> 1), Math.max(1, height >> 1)] as const;
    const drawnSize = [width * FINER, height * FINER] as const;
    const depth = textureOf(gl, this.#film.depth, drawnSize);
    const drawn = targetOf(gl, gl.DEPTH_ATTACHMENT, depth);
    gl.drawBuffers([gl.NONE]);
    const made = textureOf(gl, gl.R32F, half);
    const making = targetOf(gl, gl.COLOR_ATTACHMENT0, made);
    const levels = textureOf(gl, gl.R32F, [width, height], last + 1);
    const lowest = targetOf(gl, gl.COLOR_ATTACHMENT0, levels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { width, height, last, depth, drawn, levels, lowest, made, making };
  }

  /** Makes it anew from what `hide` draws, with the depth of the open film. Afterward the usual state is back, and no target is bound. */
  make(hide: () => void): void {
    const sheet = this.#sheet;
    if (sheet === undefined) return;
    const gl = this.#gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.drawn);
    gl.viewport(0, 0, sheet.width * FINER, sheet.height * FINER);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.colorMask(false, false, false, false);
    hide();
    gl.colorMask(true, true, true, true);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    this.#fill(sheet);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0 + UNITS.uOccPyr);
    gl.bindTexture(gl.TEXTURE_2D, sheet.levels);
  }

  #fill({ width, height, last, depth, levels, lowest, making }: Sheet): void {
    const gl = this.#gl;
    this.#first.use({});
    this.#first.bind("uFrom", gl.TEXTURE_2D, depth);
    gl.bindFramebuffer(gl.FRAMEBUFFER, lowest);
    gl.viewport(0, 0, width, height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.#next.use({});
    this.#next.bind("uFrom", gl.TEXTURE_2D, levels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, making);
    for (let level = 1; level <= last; level++) {
      const [w, h] = [
        Math.max(1, width >> level),
        Math.max(1, height >> level),
      ];
      this.#read(level - 1, level - 1);
      gl.viewport(0, 0, w, h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.copyTexSubImage2D(gl.TEXTURE_2D, level, 0, 0, 0, 0, w, h);
    }
    this.#read(0, last);
  }

  /** Says from which levels of the bound picture shaders read. */
  #read(from: number, to: number): void {
    const gl = this.#gl;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_BASE_LEVEL, from);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, to);
  }

  #letGo(): void {
    const sheet = this.#sheet;
    if (sheet === undefined) return;
    for (const target of [sheet.drawn, sheet.lowest, sheet.making]) {
      this.#gl.deleteFramebuffer(target);
    }
    for (const texture of [sheet.depth, sheet.levels, sheet.made]) {
      this.#gl.deleteTexture(texture);
    }
    this.#sheet = undefined;
  }

  drop(): void {
    this.#letGo();
    for (const program of this.programs) program.drop();
  }
}
