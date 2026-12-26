// A picture that is larger than a film, put together from parts that were drawn one
// after the other. It is brought to paper as a whole, and read back smaller.

import { fetched } from "../gl/fetched.ts";
import type { Film } from "../gl/film.ts";
import { Program } from "../gl/program.ts";
import { VERSION } from "../light/text/index.ts";
import type { Paper } from "../paper/paper.ts";
import type { Lens, Opening } from "../view/camera.ts";

type Gl = WebGL2RenderingContext;

/** Some rows of a finished picture, from the row `top` on. */
export interface Strip {
  readonly top: number;
  readonly width: number;
  readonly height: number;
  /** Red, green, blue and an alpha of 255 for each pixel, from the upper left. The next strip comes in the same memory. */
  readonly data: Uint8ClampedArray<ArrayBuffer>;
}

export interface Taking {
  /** Is given every strip, from the top. */
  readonly take: (strip: Strip) => void;
  /** Is called before each. It may give up by throwing. */
  readonly pause: () => Promise<void>;
}

export interface MosaicSize {
  /** The size of the finished picture. */
  readonly width: number;
  readonly height: number;
  /** So many pixels are drawn each way for one of it. */
  readonly fine: number;
}

const VERTEX = /* glsl */ `${VERSION}
void main() {
  vec2 p = vec2((gl_VertexID & 1)*4 - 1, (gl_VertexID >> 1)*4 - 1);
  gl_Position = vec4(p, 0., 1.);
}
`;

/** The mean of all pixels that were drawn for one, with the uppermost row first. */
const SMALLER = /* glsl */ `${VERSION}
uniform sampler2D uPicture;
uniform float uFine, uHigh;
out vec4 fragColor;
void main() {
  int n = int(uFine);
  ivec2 from = ivec2(gl_FragCoord.x, uHigh - gl_FragCoord.y)*n;
  vec3 sum = vec3(0.);
  for (int j = 0; j < n; j++) {
    for (int i = 0; i < n; i++) sum += texelFetch(uPicture, from + ivec2(i, j), 0).rgb;
  }
  fragColor = vec4(sum/float(n*n), 1.);
}
`;

/** The most rows of a strip. Paper for all of them at once would hold up a walk, and so would the browser as it tidies up after a whole picture. */
const STRIP = 180;

interface Sheet {
  readonly texture: WebGLTexture;
  readonly target: WebGLFramebuffer;
}

/** The program that all mosaics share. */
export const smallerOn = (gl: Gl): Program =>
  new Program(gl, {
    label: "a mosaic made smaller",
    vertex: VERTEX,
    fragment: SMALLER,
  });

export class Mosaic {
  readonly #gl: Gl;
  readonly #smaller: Program;
  readonly #size: MosaicSize;
  /** All parts side by side, as they were developed. */
  readonly #whole: Sheet;

  constructor(gl: Gl, smaller: Program, size: MosaicSize) {
    const { width, height, fine } = size;
    this.#gl = gl;
    this.#smaller = smaller;
    this.#size = size;
    const large = { width: width * fine, height: height * fine };
    // The glow of the paper reads smaller copies of it.
    const levels = Math.floor(Math.log2(Math.max(large.width, large.height)));
    this.#whole = this.#sheet(gl.RGBA8, large, levels + 1);
  }

  #sheet(
    format: GLenum,
    { width, height }: Pick<Lens, "height" | "width">,
    levels = 1,
  ): Sheet {
    const gl = this.#gl;
    const kind = gl.TEXTURE_2D;
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(kind, texture);
    gl.texStorage2D(kind, levels, format, width, height);
    const small = levels > 1 ? gl.LINEAR_MIPMAP_NEAREST : gl.NEAREST;
    const large = levels > 1 ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, small);
    gl.texParameteri(kind, gl.TEXTURE_MAG_FILTER, large);
    gl.texParameteri(kind, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(kind, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const target = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    const at = gl.COLOR_ATTACHMENT0;
    gl.framebufferTexture2D(gl.FRAMEBUFFER, at, kind, texture, 0);
    return { texture, target };
  }

  /** Lays the picture on a film where it was cut out of the whole. */
  lay(film: Film, { x, y, width, height }: Opening): void {
    const gl = this.#gl;
    const high = this.#size.height * this.#size.fine;
    const picture = film.develop();
    const from = gl.createFramebuffer();
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
    const at = gl.COLOR_ATTACHMENT0;
    const kind = gl.TEXTURE_2D;
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, at, kind, picture, 0);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.#whole.target);
    const low = high - y - height;
    const to = [x, low, x + width, low + height] as const;
    const all = [0, 0, width, height] as const;
    gl.blitFramebuffer(...all, ...to, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.deleteFramebuffer(from);
  }

  /** Makes a strip of the finished picture smaller, and turns it over, since the chip counts its rows from below. */
  #shrink(finished: Sheet, small: Sheet, top: number, high: number): void {
    const gl = this.#gl;
    const { width, height, fine } = this.#size;
    gl.bindFramebuffer(gl.FRAMEBUFFER, small.target);
    gl.viewport(0, 0, width, height);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, top, width, high);
    gl.disable(gl.DEPTH_TEST);
    this.#smaller.use({ uFine: fine, uHigh: height });
    this.#smaller.bind("uPicture", gl.TEXTURE_2D, finished.texture);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.SCISSOR_TEST);
  }

  /** Brings all of it to paper and reads it back, strip by strip. It waits for the chip after each. */
  async take(paper: Paper, { take, pause }: Taking): Promise<void> {
    const gl = this.#gl;
    const { width, height, fine } = this.#size;
    const large = { width: width * fine, height: height * fine };
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.#whole.texture);
    gl.generateMipmap(gl.TEXTURE_2D);
    const finished = this.#sheet(gl.RGBA8, large);
    const small = this.#sheet(gl.RGBA8, this.#size);
    const memory = new Uint8ClampedArray(width * STRIP * 4);
    try {
      for (let top = 0; top < height; top += STRIP) {
        await pause();
        const high = Math.min(STRIP, height - top);
        const low = (height - top - high) * fine;
        paper.bring(this.#whole.texture, {
          target: finished.target,
          ...large,
          strip: { low, high: high * fine },
        });
        this.#shrink(finished, small, top, high);
        const data = memory.subarray(0, width * high * 4);
        const fetching = fetched(gl, { low: top, width, height: high }, data);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        await fetching;
        take({ top, width, height: high, data });
      }
    } finally {
      this.#drop(finished);
      this.#drop(small);
    }
  }

  #drop({ texture, target }: Sheet): void {
    this.#gl.deleteTexture(texture);
    this.#gl.deleteFramebuffer(target);
  }

  drop(): void {
    this.#drop(this.#whole);
  }
}
