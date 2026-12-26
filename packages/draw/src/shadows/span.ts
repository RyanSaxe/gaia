// How near and how far the casters lie round each small tile of a shadow map, as far as
// its soft edge reaches. What lies before all of them is in the sun and what lies
// behind all of them in the shade, so the many taps are needed only in between.

import { Program } from "../gl/program.ts";
import { UNITS } from "../gl/units.ts";
import { SPAN_TILE, VERSION } from "../light/text/index.ts";
import { bare, textureOn } from "../light/texture.ts";
import { SIZE } from "./view.ts";

type Gl = WebGL2RenderingContext;

/** The radius of a shadow's soft edge, as a share of its map. */
export const SOFT = 0.0026;
const TILES = Math.ceil(SIZE / SPAN_TILE);
/** Tiles that the soft edge reaches past its own. */
const AROUND = Math.ceil((SOFT * SIZE + 1) / SPAN_TILE);

const VERTEX = /* glsl */ `${VERSION}
void main() {
  gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.);
}
`;

// Rounded outwards, so what the picture calls sure is sure.
const FROM_MAP = /* glsl */ `${VERSION}
uniform sampler2D uFrom;
out uvec2 span;
void main() {
  ivec2 o = ivec2(gl_FragCoord.xy)*${SPAN_TILE};
  float a = 1., b = 0.;
  for (int y = 0; y < ${SPAN_TILE}; y++) for (int x = 0; x < ${SPAN_TILE}; x++) {
    float d = texelFetch(uFrom, o + ivec2(x, y), 0).r;
    a = min(a, d);
    b = max(b, d);
  }
  span = uvec2(floor(a*65535.), ceil(b*65535.));
}
`;

const WIDER = /* glsl */ `${VERSION}
uniform usampler2D uFrom;
uniform vec2 uAlong;
out uvec2 span;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy), last = textureSize(uFrom, 0) - 1;
  uvec2 s = uvec2(65535u, 0u);
  for (int i = ${-AROUND}; i <= ${AROUND}; i++) {
    uvec2 d = texelFetch(uFrom, clamp(at + ivec2(uAlong)*i, ivec2(0), last), 0).rg;
    s = uvec2(min(s.x, d.x), max(s.y, d.y));
  }
  span = s;
}
`;

interface Step {
  readonly picture: WebGLTexture;
  readonly target: WebGLFramebuffer;
}

export class ShadeSpan {
  readonly programs: readonly [fromMap: Program, wider: Program];
  readonly #gl: Gl;
  readonly #tiles: Step;
  readonly #rows: Step;
  /** One layer for each map. */
  readonly #spans: WebGLTexture;
  readonly #targets: readonly WebGLFramebuffer[];

  constructor(gl: Gl, maps: number) {
    this.#gl = gl;
    const program = (label: string, fragment: string): Program =>
      new Program(gl, { label, vertex: VERTEX, fragment });
    this.programs = [
      program("the spans of a shadow map", FROM_MAP),
      program("the spans round a tile", WIDER),
    ];
    this.#tiles = this.#step();
    this.#rows = this.#step();
    const target = gl.TEXTURE_2D_ARRAY;
    this.#spans = textureOn(gl, UNITS.uShadeSpan, target, bare(gl));
    gl.texStorage3D(target, 1, gl.RG16UI, TILES, TILES, maps);
    this.#targets = Array.from({ length: maps }, (_, layer) => {
      const made = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, made);
      const at = gl.COLOR_ATTACHMENT0;
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, at, this.#spans, 0, layer);
      return made;
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Lays it where shaders read it. */
  bind(): void {
    const gl = this.#gl;
    gl.activeTexture(gl.TEXTURE0 + UNITS.uShadeSpan);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.#spans);
  }

  #step(): Step {
    const gl = this.#gl;
    const picture = textureOn(gl, 0, gl.TEXTURE_2D, bare(gl));
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG16UI, TILES, TILES);
    const target = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    const at = gl.COLOR_ATTACHMENT0;
    gl.framebufferTexture2D(gl.FRAMEBUFFER, at, gl.TEXTURE_2D, picture, 0);
    return { picture, target };
  }

  /** Works out the layer of a finished map, whose bare depth can be read while this runs. */
  draw(map: WebGLTexture, layer: number): void {
    const gl = this.#gl;
    const [fromMap, wider] = this.programs;
    gl.viewport(0, 0, TILES, TILES);
    gl.disable(gl.DEPTH_TEST);
    const pass = (
      program: Program,
      from: WebGLTexture,
      to: WebGLFramebuffer,
      along: readonly [number, number],
    ): void => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, to);
      program.use({ uAlong: along });
      program.bind("uFrom", gl.TEXTURE_2D, from);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    pass(fromMap, map, this.#tiles.target, [0, 0]);
    pass(wider, this.#tiles.picture, this.#rows.target, [1, 0]);
    const last = this.#targets[layer] as WebGLFramebuffer;
    pass(wider, this.#rows.picture, last, [0, 1]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.DEPTH_TEST);
  }

  drop(): void {
    const gl = this.#gl;
    for (const program of this.programs) program.drop();
    for (const { picture, target } of [this.#tiles, this.#rows]) {
      gl.deleteFramebuffer(target);
      gl.deleteTexture(picture);
    }
    for (const target of this.#targets) gl.deleteFramebuffer(target);
    gl.deleteTexture(this.#spans);
  }
}
