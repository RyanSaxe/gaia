import { drawn } from "./program.ts";

type Gl = WebGL2RenderingContext;

/** Fetches rows of the target that is bound for reading, from the row `low` on, without holding up the page: the chip copies them, and they are fetched once that is done. */
export async function fetched<
  Pixels extends Float32Array | Uint8Array | Uint8ClampedArray,
>(
  gl: Gl,
  {
    low = 0,
    width,
    height,
  }: {
    readonly low?: number;
    readonly width: number;
    readonly height: number;
  },
  into: Pixels,
): Promise<Pixels> {
  const buffer = gl.createBuffer();
  const kind = gl.PIXEL_PACK_BUFFER;
  gl.bindBuffer(kind, buffer);
  gl.bufferData(kind, into.byteLength, gl.STREAM_READ);
  const each = into instanceof Float32Array ? gl.FLOAT : gl.UNSIGNED_BYTE;
  gl.readPixels(0, low, width, height, gl.RGBA, each, 0);
  gl.bindBuffer(kind, null);
  await drawn(gl);
  gl.bindBuffer(kind, buffer);
  gl.getBufferSubData(kind, 0, into);
  gl.bindBuffer(kind, null);
  gl.deleteBuffer(buffer);
  return into;
}
