// The shader of land's end, with its lists of mountains in a picture or in a block of
// numbers, and with one text for every land or one of its own. A trial only.

import { FORM, formOf } from "../../packages/draw/src/sky/land-end/form.ts";

const ONE = formOf(7, 0.5);
export const WAYS = [
  "picture-own-text",
  "picture-one-text",
  "block-own-text",
  "block-one-text",
] as const;
export type Way = (typeof WAYS)[number];

const number = (v: number): string =>
  Number.isInteger(v) ? `${v}.` : String(v);
const vec = (v: unknown): string =>
  `vec2(${(v as readonly number[]).map(number).join(", ")})`;

/** Puts in the numbers of this land, as a text of its own has them. */
function owned(text: string): string {
  const { uLay, uOpenWay, uMountains, uCrests, uWreaths } = ONE.values;
  return swapped(text, [
    [
      "uniform vec2 uLay, uOpenWay;",
      `const vec2 uLay = ${vec(uLay)}, uOpenWay = ${vec(uOpenWay)};`,
    ],
    [
      "uniform int uMountains, uCrests;",
      `const int uMountains = ${uMountains as number}, uCrests = ${uCrests as number};`,
    ],
    ["uniform int uWreaths;", `const int uWreaths = ${uWreaths as number};`],
  ]);
}

function swapped(
  text: string,
  pairs: readonly (readonly [string, string])[],
): string {
  let out = text;
  for (const [from, to] of pairs) {
    if (!out.includes(from)) throw new Error(`The text has no ${from}`);
    out = out.replace(from, to);
  }
  return out;
}

const BLOCKED = ["mount", "crestA", "crestH"] as const;

/** The lists of mountains in a block. A chip promises room for 1,024 rows. */
function blocked(text: string): string {
  const sizes = BLOCKED.map((name) => ONE.lists[name].length);
  const members = BLOCKED.map((name, k) => `  vec4 ${name}Of[${sizes[k]}];\n`);
  let out = text.replace(
    "uniform highp sampler2D uLists;\n",
    `uniform highp sampler2D uLists;\nlayout(std140) uniform Mountains {\n${members.join("")}};\n`,
  );
  for (const name of BLOCKED) {
    const own = new RegExp(`vec4 ${name}\\(int i\\) \\{[^}]*\\}`);
    if (!own.test(out)) throw new Error(`The text has no ${name}.`);
    out = out.replace(own, `vec4 ${name}(int i) { return ${name}Of[i]; }`);
  }
  return out;
}

export function writtenAs(way: Way): string {
  const text = way.endsWith("own-text") ? owned(FORM) : FORM;
  return way.startsWith("block") ? blocked(text) : text;
}

/** What the block holds. */
export const BLOCK = new Float32Array(
  BLOCKED.flatMap((name) =>
    ONE.lists[name].flatMap((row) =>
      [0, 1, 2, 3].map((k) => Number((row[k] ?? 0).toFixed(5))),
    ),
  ),
);
export const { values: VALUES, lists: LISTS } = ONE;
