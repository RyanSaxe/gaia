// A small copy of a part of a picture that is read back from the chip: its colors, and
// how far off every spot is.

import { fetched } from "../gl/fetched.ts";
import type { Film } from "../gl/film.ts";
import { Program } from "../gl/program.ts";
import { VERSION } from "../light/text/index.ts";
import { dyeIn } from "../light/dyes.ts";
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
  // The chip counts rows from below. The first that is read is the uppermost.
  vec2 p = vec2((gl_VertexID & 1)*4 - 1, (gl_VertexID >> 1)*4 - 1);
  vAt = mix(uPart.xy, uPart.zw, p*.5 + .5);
  vAt.y = 1. - vAt.y;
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

/** The dye of each spot. A pixel at an edge has a mixture of two, which would be told for a third, so the clearest of the four in its middle is taken. */
const DYE = /* glsl */ `${VERSION}
uniform sampler2D uPicture;
in vec2 vAt;
out vec4 fragColor;
void main() {
  ivec2 size = textureSize(uPicture, 0);
  ivec2 at = ivec2(vAt*vec2(size) - .5);
  float clearest = -1.;
  for (int k = 0; k < 4; k++) {
    ivec2 pixel = clamp(at + ivec2(k & 1, k >> 1), ivec2(0), size - 1);
    vec3 c = texelFetch(uPicture, pixel, 0).rgb;
    vec3 off = abs(c - .5);
    float clear = min(off.r, min(off.g, off.b));
    if (clear > clearest) {
      clearest = clear;
      fragColor = vec4(c, 1.);
    }
  }
}
`;

/** Which spots are read: so many each way of a part. Of a picture with twice as many pixels each spot is the mean color of four. */
export interface Spots {
  readonly part: Part;
  readonly width: number;
  readonly height: number;
}

export interface GlimpseOrder extends Spots {
  /** The film with the picture, and the paper that finishes it. */
  readonly film: Film;
  readonly paper: Paper;
  /** The size of the film. */
  readonly size: Pick<Lens, "height" | "width">;
  readonly lens: Pick<Lens, "far" | "near">;
}

export class Glimpser {
  readonly programs: readonly Program[];
  readonly #gl: Gl;
  readonly #colors: Program;
  readonly #dyes: Program;

  constructor(gl: Gl) {
    this.#gl = gl;
    const text = (label: string, fragment: string): Program =>
      new Program(gl, { label, vertex: VERTEX, fragment });
    this.#colors = text("a glimpse", FRAGMENT);
    this.#dyes = text("the dyes of a glimpse", DYE);
    this.programs = [this.#colors, this.#dyes];
  }

  /** Copies the picture before it returns, so the film is free for another one, and doesn't hold up the page until the copy has come. It leaves the screen bound. */
  async take(order: GlimpseOrder): Promise<Glimpse> {
    const { film, paper, size, lens, width, height } = order;
    const gl = this.#gl;
    const deep = film.depths();
    const picture = this.#finished(film, paper, size);
    this.#colors.bind("uDeep", gl.TEXTURE_2D, deep);
    this.#colors.bind("uPicture", gl.TEXTURE_2D, picture);
    const reading = this.#read(order, this.#colors);
    gl.deleteTexture(picture);
    const read = await reading;
    const colors = new Float32Array(width * height * 3);
    const distances = new Float32Array(width * height);
    for (let to = 0; to < distances.length; to++) {
      colors.set(read.subarray(to * 4, to * 4 + 3), to * 3);
      distances[to] = film.metersAt(read[to * 4 + 3] as number, lens);
    }
    return { width, height, colors, distances };
  }

  /** The number of the dye of each spot (`Light.dyed`), row after row from the upper left. The film is free again as with `take`. */
  async dyes(film: Film, spots: Spots): Promise<Uint8Array> {
    this.#dyes.bind("uPicture", this.#gl.TEXTURE_2D, film.develop());
    const read = await this.#read(spots, this.#dyes);
    return Uint8Array.from({ length: spots.width * spots.height }, (_, k) => {
      const [red = 0, green = 0, blue = 0] = read.subarray(k * 4, k * 4 + 3);
      return dyeIn(red, green, blue);
    });
  }

  /** Reads four numbers for each spot, row after row from the upper left. */
  #read(
    { part, width, height }: Spots,
    program: Program,
  ): Promise<Float32Array> {
    const gl = this.#gl;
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
    program.use({ uPart: [left, top, right, bottom] });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    const read = new Float32Array(width * height * 4);
    const reading = fetched(gl, { width, height }, read);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(target);
    gl.deleteRenderbuffer(copy);
    return reading;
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
    for (const program of this.programs) program.drop();
  }
}
