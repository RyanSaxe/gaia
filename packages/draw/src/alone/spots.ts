// Turns two films of one thing, on black and on white, into the spots of a small
// picture: the color of the thing and how much of each spot it covers. What is black
// on the one and white on the other is empty, so the edges are exactly those that the
// thing has in a whole picture, and its shaders know nothing of it.

import { Program, drawn } from "../gl/program.ts";
import { VERSION } from "../light/text/index.ts";
import { TONED } from "../paper/paper.ts";

type Gl = WebGL2RenderingContext;

const VERTEX = `${VERSION}
void main() {
  vec2 p = vec2((gl_VertexID & 1)*4 - 1, (gl_VertexID >> 1)*4 - 1);
  gl_Position = vec4(p, 0., 1.);
}
`;

const FRAGMENT = `${VERSION}
uniform highp sampler2D uOnBlack, uOnWhite;
// How many pixels of the films make up a spot, each way.
uniform int uFine;
out vec4 fragColor;
${TONED}
void main() {
  ivec2 from = ivec2(gl_FragCoord.xy)*uFine;
  vec3 sum = vec3(0.);
  float covered = 0.;
  for (int y = 0; y < uFine; y++) {
    for (int x = 0; x < uFine; x++) {
      vec3 dark = texelFetch(uOnBlack, from + ivec2(x, y), 0).rgb;
      vec3 light = texelFetch(uOnWhite, from + ivec2(x, y), 0).rgb;
      float share = clamp(1. - dot(light - dark, vec3(1./3.)), 0., 1.);
      if (share < 1./255.) continue;
      sum += toned(clamp(dark/share, 0., 1.))*share;
      covered += share;
    }
  }
  fragColor = covered > 0. ? vec4(sum/covered, covered/float(uFine*uFine)) : vec4(0.);
}
`;

export interface Films {
  readonly onBlack: WebGLTexture;
  readonly onWhite: WebGLTexture;
}

export class Spots {
  readonly program: Program;
  readonly #gl: Gl;

  constructor(gl: Gl) {
    this.#gl = gl;
    this.program = new Program(gl, {
      label: "the spots of a thing",
      vertex: VERTEX,
      fragment: FRAGMENT,
    });
  }

  /** Four bytes for each spot, row by row from the lower left. It waits for the chip without holding up its thread. */
  async of(
    { onBlack, onWhite }: Films,
    { width, height }: { readonly width: number; readonly height: number },
    fine: number,
  ): Promise<Uint8Array<ArrayBuffer>> {
    const gl = this.#gl;
    const paper = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, paper);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, width, height);
    const target = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    const at = gl.COLOR_ATTACHMENT0;
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, paper);
    gl.viewport(0, 0, width, height);
    gl.disable(gl.DEPTH_TEST);
    this.program.use({ uFine: fine });
    this.program.bind("uOnBlack", gl.TEXTURE_2D, onBlack);
    this.program.bind("uOnWhite", gl.TEXTURE_2D, onWhite);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);

    const kind = gl.PIXEL_PACK_BUFFER;
    const bytes = new Uint8Array(width * height * 4);
    const fetched = gl.createBuffer();
    gl.bindBuffer(kind, fetched);
    gl.bufferData(kind, bytes.length, gl.STREAM_READ);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(kind, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(target);
    gl.deleteRenderbuffer(paper);
    await drawn(gl);
    gl.bindBuffer(kind, fetched);
    gl.getBufferSubData(kind, 0, bytes);
    gl.bindBuffer(kind, null);
    gl.deleteBuffer(fetched);
    return bytes;
  }

  drop(): void {
    this.program.drop();
  }
}
