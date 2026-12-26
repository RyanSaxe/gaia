// The three pictures that hold the form of land's end. The chip paints them once, which
// takes it about a second, so it does it in strips and others draw in between.

import { sunAt } from "@gaia/sky";
import { Program, drawn, prepared } from "../../gl/program.ts";
import { textureOf } from "../../light/texture.ts";
import { VERSION } from "../../light/text/index.ts";
import { FORM, formOf } from "./form.ts";
import { listsOnChip } from "./lists.ts";
import { SPAN } from "./shown.ts";

type Gl = WebGL2RenderingContext;

const WIDE = 8192;
const HIGH = 608;
const STRIPS = 16;
/** The hour by whose sun the woods throw their shade on the meadows. */
const NOON = 13;

const VERTEX = /* glsl */ `${VERSION}
out vec2 u;
void main() {
  vec2 p = vec2((gl_VertexID & 1)*4 - 1, (gl_VertexID >> 1)*4 - 1);
  u = p*.5 + .5;
  gl_Position = vec4(p, 0., 1.);
}
`;

export const LAND_PICTURES = ["uLean", "uWhat", "uFar"] as const;
export type LandPictures = Readonly<
  Record<(typeof LAND_PICTURES)[number], WebGLTexture>
>;

/** What makes a land's end: its seed, and the way in which the land lies open, in radians from +x toward +z. */
export interface LandEndOf {
  readonly seed: number;
  readonly open: number;
}

function targetOf(gl: Gl, pictures: LandPictures): WebGLFramebuffer {
  const target = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  for (const [k, name] of LAND_PICTURES.entries()) {
    const at = gl.COLOR_ATTACHMENT0 + k;
    const picture = pictures[name];
    gl.framebufferTexture2D(gl.FRAMEBUFFER, at, gl.TEXTURE_2D, picture, 0);
  }
  gl.drawBuffers(LAND_PICTURES.map((_, k) => gl.COLOR_ATTACHMENT0 + k));
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return target;
}

/** Paints it. A page has one as soon as it has a chip, since some compilers take long for the shader, and it is then done before the world is. */
export class LandEndPainter {
  readonly #gl: Gl;
  readonly #form: Program;

  constructor(gl: Gl) {
    this.#gl = gl;
    this.#form = new Program(gl, {
      label: "the form of land's end",
      vertex: VERTEX,
      fragment: FORM,
    });
    this.#form.start();
  }

  async paint({ seed, open }: LandEndOf): Promise<LandPictures> {
    const gl = this.#gl;
    const form = this.#form;
    await prepared([form]);
    const { values, lists } = formOf(seed, open);
    const listed = listsOnChip(gl, lists);
    const round = (): WebGLTexture =>
      textureOf(gl, {
        wide: WIDE,
        high: HIGH,
        format: gl.RGBA8,
        isRound: true,
      });
    const pictures = { uLean: round(), uWhat: round(), uFar: round() };
    const target = targetOf(gl, pictures);
    const wide = WIDE / STRIPS;
    for (let i = 0; i < STRIPS; i++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.viewport(i * wide, 0, wide, HIGH);
      gl.disable(gl.DEPTH_TEST);
      const uStrip = [i / STRIPS, 1 / STRIPS, ...SPAN];
      form.use({ ...values, uSun: sunAt(NOON), uStrip });
      form.bind("uLists", gl.TEXTURE_2D, listed);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      await drawn(gl);
    }
    gl.deleteFramebuffer(target);
    gl.deleteTexture(listed);
    return pictures;
  }

  drop(): void {
    this.#form.drop();
  }
}
