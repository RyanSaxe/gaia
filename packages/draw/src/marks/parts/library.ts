// The shared parts of a world on the chip.

import { type Layout, Strip } from "../chip/strip.ts";
import { type Library, longOnes } from "./blocks.ts";

/** Width of both pictures, as a power of two. The shader knows the shared parts by it. */
export const WIDE = 11;

export interface HeldLibrary extends Library {
  readonly pictures: readonly [marks: Strip, heads: Strip];
}

function pictureOf(
  gl: WebGL2RenderingContext,
  format: Layout["format"],
  numbers: Uint32Array | Float32Array,
): Strip {
  const layout: Layout = { texels: 1, across: 2 ** WIDE, format };
  const count = numbers.length / 4;
  const strip = new Strip(gl, layout, Math.ceil(count / layout.across));
  strip.put(numbers, count);
  return strip;
}

export const holdLibrary = (
  gl: WebGL2RenderingContext,
  marks: Uint32Array,
  heads: Float32Array,
): HeldLibrary => ({
  heads,
  long: longOnes(marks, heads),
  pictures: [pictureOf(gl, "RGBA32UI", marks), pictureOf(gl, "RGBA32F", heads)],
});

export function dropLibrary(library: HeldLibrary | undefined): void {
  for (const picture of library?.pictures ?? []) picture.drop();
}
