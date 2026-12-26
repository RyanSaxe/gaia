// The shade of the clouds on the land round the eye, worked out once for a picture and
// then read by every mark and pixel. It lies on a grid of the world, so that a place
// finds the same shade wherever the eye is.

import { Program } from "../gl/program.ts";
import { UNITS } from "../gl/units.ts";
import { smoothly, textureOn } from "./texture.ts";

/** Texels along a side, and the meters they cover. */
const RES = 768;
const SPAN = 1024;
/** Its middle lies on a grid of so many meters, so the eye is never near its edge. */
const GRID = 128;

const VERTEX = /* glsl */ `#version 300 es
precision highp float;
void main() {
  vec2 p = vec2((gl_VertexID & 1)*4 - 1, (gl_VertexID & 2)*2 - 1);
  gl_Position = vec4(p, 0., 1.);
}
`;

const FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uNoise;
uniform vec4 uCloudInfo;
// How far the wind has carried the shade along x and z, and the seconds that slowly change its shape.
uniform vec3 uBlown;
uniform float uCloudRes;
out vec4 fragColor;
void main() {
  vec2 uv = gl_FragCoord.xy/uCloudRes;
  vec2 still = uCloudInfo.xy + (uv - .5)*uCloudInfo.w;
  vec2 g = still - uBlown.xy;
  float s = uBlown.z;
  vec2 n = textureLod(uNoise, g*.0092 + .13, 2.).rg - .5, q = g + n*16.;
  float c = sin(q.x*.061 + q.y*.031 - s*.011) + sin(q.y*.083 - q.x*.029 + 1.7 + s*.014)
    + .8*sin(q.x*.127 + q.y*.071 + 4.1 + s*.019) + .7*sin(q.y*.171 - q.x*.109 + 2.3 - s*.023);
  float veil = smoothstep(-.1, .65, sin(q.x*.213 + q.y*.094 + .7)*sin(q.y*.157 - q.x*.048 + 2.));
  float l = mix(.27 + .14*n.y + .13*veil, .82 + .34*n.y - .20*veil, smoothstep(-.52, .08, c));
  // Two chances go along for the edges of the glades.
  fragColor = vec4(l, n.x + .5, n.y + .5, 1.);
}
`;

const middle = (v: number): number => Math.round(v / GRID) * GRID;

export type Blown = readonly [x: number, z: number, seconds: number];
/** The middle of the picture, 1 through the meters it covers, and those meters. */
export type CloudInfo = readonly [
  x: number,
  z: number,
  perMeter: number,
  span: number,
];

export class CloudShade {
  readonly program: Program;
  readonly #gl: WebGL2RenderingContext;
  readonly #picture: WebGLTexture;
  readonly #target: WebGLFramebuffer;
  #has: readonly number[] = [];

  constructor(gl: WebGL2RenderingContext) {
    this.#gl = gl;
    this.program = new Program(gl, {
      label: "the shade of the clouds",
      vertex: VERTEX,
      fragment: FRAGMENT,
    });
    this.#picture = textureOn(gl, UNITS.uCloudTex, gl.TEXTURE_2D, smoothly(gl));
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, RES, RES);
    this.#target = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#target);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      this.#picture,
      0,
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Draws the shade round a place, unless the picture shows it already. */
  round(x: number, z: number, blown: Blown): CloudInfo {
    const info = [middle(x), middle(z), 1 / SPAN, SPAN] as const;
    const asked = [...info, ...blown];
    if (asked.every((v, i) => v === this.#has[i])) return info;
    this.#has = asked;
    const gl = this.#gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#target);
    gl.viewport(0, 0, RES, RES);
    gl.disable(gl.DEPTH_TEST);
    this.program.use({ uCloudInfo: info, uBlown: blown, uCloudRes: RES });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return info;
  }

  drop(): void {
    this.program.drop();
    this.#gl.deleteFramebuffer(this.#target);
    this.#gl.deleteTexture(this.#picture);
  }
}
