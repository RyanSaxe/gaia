// The pictures of the easel as the graphics chip has them.

type Gl = WebGL2RenderingContext;
export type Source = ImageBitmap | HTMLCanvasElement | OffscreenCanvas;

export interface Putting {
  /** It is shown one to one, or so small that nothing finer is needed. */
  readonly isExact?: boolean;
  /** Its colors are to be laid over others by how much they cover. */
  readonly covers?: boolean;
}

/** A picture that is changed now and then. */
export class ChipPicture {
  readonly #gl: Gl;
  readonly texture: WebGLTexture;

  constructor(gl: Gl) {
    this.#gl = gl;
    this.texture = gl.createTexture();
    this.#bind();
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) {
      gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.clear();
  }

  #bind(): void {
    const gl = this.#gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
  }

  put(source: Source, { isExact = false, covers = false }: Putting = {}): void {
    const gl = this.#gl;
    this.#bind();
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, covers);
    const { TEXTURE_2D: target, RGBA, UNSIGNED_BYTE } = gl;
    gl.texImage2D(target, 0, gl.RGBA8, RGBA, UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    this.#finish(isExact);
  }

  /** One color everywhere, or nothing at all. Whatever it showed is let go. */
  clear(color: readonly [number, number, number, number] = [0, 0, 0, 0]): void {
    const gl = this.#gl;
    this.#bind();
    const { TEXTURE_2D: target, RGBA, UNSIGNED_BYTE } = gl;
    const one = Uint8Array.from(color);
    gl.texImage2D(target, 0, gl.RGBA8, 1, 1, 0, RGBA, UNSIGNED_BYTE, one);
    this.#finish(true);
  }

  #finish(isExact: boolean): void {
    const gl = this.#gl;
    if (!isExact) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      isExact ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR,
    );
  }

  drop(): void {
    this.#gl.deleteTexture(this.texture);
  }
}

/** The last frame of the world, with smaller ones of itself for the soft land behind the easel. */
export class KeptFrame {
  readonly #gl: Gl;
  #kept:
    | { readonly texture: WebGLTexture; width: number; height: number }
    | undefined;

  constructor(gl: Gl) {
    this.#gl = gl;
  }

  get texture(): WebGLTexture {
    if (this.#kept === undefined) throw new Error("No frame was kept yet.");
    return this.#kept.texture;
  }

  /** Takes what the canvas shows. */
  take(width: number, height: number): void {
    const gl = this.#gl;
    const had = this.#kept;
    if (had?.width !== width || had.height !== height) {
      this.drop();
      this.#kept = { texture: this.#made(width, height), width, height };
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, width, height);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  #made(width: number, height: number): WebGLTexture {
    const gl = this.#gl;
    const texture = gl.createTexture();
    const levels = Math.floor(Math.log2(Math.max(width, height))) + 1;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGB8, width, height);
    for (const [what, how] of [
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR],
    ] as const) {
      gl.texParameteri(gl.TEXTURE_2D, what, how);
    }
    return texture;
  }

  drop(): void {
    if (this.#kept) this.#gl.deleteTexture(this.#kept.texture);
    this.#kept = undefined;
  }
}
