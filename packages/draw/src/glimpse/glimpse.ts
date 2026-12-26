// A small copy of a part of a picture that is read back from the chip: its colors, and
// how far off every spot is.

import type { Film } from "../gl/film.ts";
import { Program } from "../gl/program.ts";
import { VERSION } from "../light/text/index.ts";
import type { Paper } from "../paper/paper.ts";
import type { Lens } from "../view/camera.ts";

type Gl = WebGL2RenderingContext;

/** Every list has its spots row after row from the upper left. */
export interface Glimpse {
  readonly width: number;
  readonly height: number;
  /** Red, green and blue from 0 to 1. */
  readonly colors: Float32Array;
  /** Meters ahead of the eye, and Infinity where there is only sky. */
  readonly distances: Float32Array;
}

/** A part of a picture, from 0 to 1 from its upper left. */
export interface Part {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

const VERTEX = /* glsl */ `${VERSION}
uniform vec4 uPart;
out vec2 vAt;
void main() {
  vec2 p = vec2((gl_VertexID & 1)*4 - 1, (gl_VertexID >> 1)*4 - 1);
  vAt = mix(uPart.xy, uPart.zw, p*.5 + .5);
  gl_Position = vec4(p, 0., 1.);
}
`;

const FRAGMENT = /* glsl */ `${VERSION}
uniform sampler2D uPicture;
uniform highp sampler2D uDeep;
in vec2 vAt;
out vec4 fragColor;
void main() {
  fragColor = vec4(texture(uPicture, vAt).rgb, texture(uDeep, vAt).r);
}
`;

export interface GlimpseOrder {
  /** The film with the picture, and the paper that finishes it. */
  readonly film: Film;
  readonly paper: Paper;
  /** The size of the film. */
  readonly size: Pick<Lens, "height" | "width">;
  readonly lens: Pick<Lens, "far" | "near">;
  readonly part: Part;
  /** How many spots there are each way. Of a picture with twice as many pixels each spot is the mean color of four. */
  readonly width: number;
  readonly height: number;
}

export class Glimpser {
  readonly program: Program;
  readonly #gl: Gl;

  constructor(gl: Gl) {
    this.#gl = gl;
    this.program = new Program(gl, {
      label: "a glimpse",
      vertex: VERTEX,
      fragment: FRAGMENT,
    });
  }

  /** Waits for the chip, so it holds up the page. It leaves the screen bound. */
  take(order: GlimpseOrder): Glimpse {
    const { film, paper, size, lens, part, width, height } = order;
    const gl = this.#gl;
    const deep = film.depths();
    const picture = this.#finished(film, paper, size);
    const copy = gl.createRenderbuffer();
    const target = gl.createFramebuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, copy);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA32F, width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    const at = gl.COLOR_ATTACHMENT0;
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, copy);
    gl.viewport(0, 0, width, height);
    gl.disable(gl.DEPTH_TEST);
    const { left, right, top, bottom } = part;
    this.program.use({ uPart: [left, 1 - bottom, right, 1 - top] });
    this.program.bind("uPicture", gl.TEXTURE_2D, picture);
    this.program.bind("uDeep", gl.TEXTURE_2D, deep);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    const read = new Float32Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, read);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(target);
    gl.deleteRenderbuffer(copy);
    gl.deleteTexture(picture);
    const colors = new Float32Array(width * height * 3);
    const distances = new Float32Array(width * height);
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++) {
        // The chip counts its rows from below.
        const from = ((height - 1 - j) * width + i) * 4;
        const to = j * width + i;
        colors.set(read.subarray(from, from + 3), to * 3);
        distances[to] = film.metersAt(read[from + 3] as number, lens);
      }
    }
    return { width, height, colors, distances };
  }

  /** The picture as it comes on the screen. */
  #finished(
    film: Film,
    paper: Paper,
    { width, height }: GlimpseOrder["size"],
  ): WebGLTexture {
    const gl = this.#gl;
    const kind = gl.TEXTURE_2D;
    const picture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(kind, picture);
    gl.texStorage2D(kind, 1, gl.RGBA8, width, height);
    gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(kind, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const target = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    const at = gl.COLOR_ATTACHMENT0;
    gl.framebufferTexture2D(gl.FRAMEBUFFER, at, kind, picture, 0);
    paper.bring(film.develop(), { target, width, height });
    gl.deleteFramebuffer(target);
    return picture;
  }

  drop(): void {
    this.program.drop();
  }
}
