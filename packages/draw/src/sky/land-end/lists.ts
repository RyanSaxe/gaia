// The lists of numbers that the shader of land's end looks up. They lie in a small
// picture and not in the shader's text, for with them as constants Microsoft's compiler
// takes minutes over it, on every Windows computer.

import { bare, textureOn } from "../../light/texture.ts";

/** Fine enough for kilometers and radians, and the same on every system. */
export const rounded = (x: number): number => Number(x.toFixed(5));

type Row = readonly [number, number, number?, number?];

/** The names by which the shader reads them. Each list is a row of the picture. */
const NAMES = [
  "mount",
  "crestA",
  "crestH",
  "lowAt",
  "lowOf",
  "lowBillow",
  "lowHead",
] as const;
type Name = (typeof NAMES)[number];
export type Lists<Own extends Name = Name> = Readonly<
  Record<Own, readonly Row[]>
>;

/** Text for the shader, so that `mount(i)` is row `i` of the list `mount`. */
export const LISTS = [
  "uniform highp sampler2D uLists;\n",
  ...NAMES.map(
    (name, y) =>
      `vec4 ${name}(int i) { return texelFetch(uLists, ivec2(i, ${y}), 0); }\n`,
  ),
].join("");

/** The picture that has to lie in `uLists`. */
export function listsOnChip(
  gl: WebGL2RenderingContext,
  lists: Lists,
): WebGLTexture {
  const wide = Math.max(...NAMES.map((name) => lists[name].length));
  const high = NAMES.length;
  const numbers = new Float32Array(wide * high * 4);
  for (const [y, name] of NAMES.entries()) {
    for (const [x, row] of lists[name].entries()) {
      numbers.set(
        row.map((v = 0) => rounded(v)),
        (y * wide + x) * 4,
      );
    }
  }
  const picture = textureOn(gl, 0, gl.TEXTURE_2D, bare(gl));
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, wide, high);
  const all = [0, 0, 0, wide, high] as const;
  gl.texSubImage2D(gl.TEXTURE_2D, ...all, gl.RGBA, gl.FLOAT, numbers);
  return picture;
}
