import { drawn } from "./program.ts";

type Gl = WebGL2RenderingContext;

/** Pixels of the target that is bound for reading, from the lower left, without holding up the page: the chip copies them, and they are fetched once that is done. */
export async function fetched(
  gl: Gl,
  { width, height }: { readonly width: number; readonly height: number },
  into: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const buffer = gl.createBuffer();
  const kind = gl.PIXEL_PACK_BUFFER;
  gl.bindBuffer(kind, buffer);
  gl.bufferData(kind, into.byteLength, gl.STREAM_READ);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, 0);
  gl.bindBuffer(kind, null);
  await drawn(gl);
  gl.bindBuffer(kind, buffer);
  gl.getBufferSubData(kind, 0, into);
  gl.bindBuffer(kind, null);
  gl.deleteBuffer(buffer);
  return into;
}
