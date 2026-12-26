// The painted clouds on the chip: their gray pictures, four and four laid into the
// channels of one, so that a cloud is read with three reads and not with nine.

import type { Sky as PaintedSky } from "@gaia/sky";
import { Program, drawn, prepared } from "../gl/program.ts";
import { VERSION } from "../light/text/index.ts";
import { textureOf } from "../light/texture.ts";

type Gl = WebGL2RenderingContext;
type Name = keyof PaintedSky["pictures"];

const VERTEX = /* glsl */ `${VERSION}
void main() {
  gl_Position = vec4(vec2((gl_VertexID & 1)*4 - 1, (gl_VertexID >> 1)*4 - 1), 0., 1.);
}
`;
const FRAGMENT = /* glsl */ `${VERSION}
uniform sampler2D uRed, uGreen, uBlue, uAlpha;
uniform vec2 uSize;
out vec4 o;
void main() {
  vec2 q = gl_FragCoord.xy/uSize;
  o = vec4(texture(uRed, q).r, texture(uGreen, q).r, texture(uBlue, q).r, texture(uAlpha, q).r);
}
`;
const CHANNELS = ["uRed", "uGreen", "uBlue", "uAlpha"] as const;

/** What stands in the channels of each. */
const FULL = ["cover", "open", "first", "lasts"] as const;
const REST = ["rest0", "rest1", "rest2", "rest3"] as const;

export interface CloudPictures {
  readonly uFull: WebGLTexture;
  readonly uRest: WebGLTexture;
  readonly uFifth: WebGLTexture;
}

/** Brings them to the chip one after another, and lets others draw in between. */
export async function cloudPictures(
  gl: Gl,
  { size: [wide, high], pictures }: PaintedSky,
): Promise<CloudPictures> {
  const together = new Program(gl, {
    label: "the clouds' pictures together",
    vertex: VERTEX,
    fragment: FRAGMENT,
  });
  await prepared([together]);
  const target = gl.createFramebuffer();
  const gray = async (name: Name): Promise<WebGLTexture> => {
    const bytes = pictures[name];
    const [w, h] =
      bytes.length === wide * high ? [wide, high] : [wide / 2, high / 2];
    const made = textureOf(gl, { wide: w, high: h, format: gl.R8 });
    const all = [0, 0, 0, w, h] as const;
    gl.texSubImage2D(gl.TEXTURE_2D, ...all, gl.RED, gl.UNSIGNED_BYTE, bytes);
    await drawn(gl);
    return made;
  };
  const four = async (
    names: typeof FULL | typeof REST,
    w: number,
    h: number,
  ): Promise<WebGLTexture> => {
    const grays: WebGLTexture[] = [];
    for (const name of names) grays.push(await gray(name));
    const made = textureOf(gl, { wide: w, high: h, format: gl.RGBA8 });
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    const at = gl.COLOR_ATTACHMENT0;
    gl.framebufferTexture2D(gl.FRAMEBUFFER, at, gl.TEXTURE_2D, made, 0);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.DEPTH_TEST);
    together.use({ uSize: [w, h] });
    for (const [k, channel] of CHANNELS.entries()) {
      together.bind(channel, gl.TEXTURE_2D, grays[k] as WebGLTexture);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    for (const texture of grays) gl.deleteTexture(texture);
    await drawn(gl);
    return made;
  };
  const uFull = await four(FULL, wide, high);
  const uRest = await four(REST, wide / 2, high / 2);
  const uFifth = await gray("rest4");
  gl.deleteFramebuffer(target);
  together.drop();
  return { uFull, uRest, uFifth };
}
