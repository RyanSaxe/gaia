// Pictures that stay bound to their unit, so nobody has to bind them for each draw.

type Gl = WebGL2RenderingContext;

export interface Reading {
  /** The filter where it is drawn small, and where it is drawn large. */
  readonly small: GLenum;
  readonly large: GLenum;
  /** What lies past its edge. */
  readonly past: GLenum;
}

export const smoothly = (gl: Gl): Reading => ({
  small: gl.LINEAR,
  large: gl.LINEAR,
  past: gl.CLAMP_TO_EDGE,
});

export const bare = (gl: Gl): Reading => ({
  small: gl.NEAREST,
  large: gl.NEAREST,
  past: gl.CLAMP_TO_EDGE,
});

/** A new texture, bound to its unit. The unit is active, so that whoever calls can give it a size. */
export function textureOn(
  gl: Gl,
  unit: number,
  target: GLenum,
  { small, large, past }: Reading,
): WebGLTexture {
  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(target, texture);
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, small);
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, large);
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, past);
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, past);
  gl.texParameteri(target, gl.TEXTURE_WRAP_R, past);
  return texture;
}

/** The unit in which textures are made that belong to one program alone. Nobody counts on what lies there. */
const WORKBENCH = 0;

/** A new smooth picture without its paint yet, bound where the next upload goes. One that is round goes on from its right edge at its left. */
export function textureOf(
  gl: Gl,
  {
    wide,
    high,
    format,
    isRound = false,
  }: {
    readonly wide: number;
    readonly high: number;
    readonly format: GLenum;
    readonly isRound?: boolean;
  },
): WebGLTexture {
  const made = textureOn(gl, WORKBENCH, gl.TEXTURE_2D, smoothly(gl));
  if (isRound) {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  }
  gl.texStorage2D(gl.TEXTURE_2D, 1, format, wide, high);
  return made;
}
