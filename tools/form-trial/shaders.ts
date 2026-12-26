// The shader that paints the form of land's end, written in several ways. A trial only.

import { formText } from "../../packages/draw/src/sky/land-end/form.ts";

export const SEED = 7;
export const OPEN = 0.5;
export const WAYS = [
  "as-it-is",
  "tables",
  "one-look",
  "tables-one-look",
  "split",
  "steady",
] as const;
export type Way = (typeof WAYS)[number];

/** Numbers for the shader to fetch, four to a dot, one list in each row. */
export interface Table {
  readonly wide: number;
  readonly high: number;
  readonly numbers: Float32Array;
}
export interface Pass {
  readonly label: string;
  readonly fragment: string;
}
export interface Written {
  /** Whether each look is taken alone and `resolve` puts four together. */
  readonly isByLook: boolean;
  readonly passes: readonly Pass[];
  readonly table?: Table;
}

const between = (text: string, from: string, to: string): string => {
  const [a, b] = [text.indexOf(from), text.indexOf(to)];
  if (a < 0 || b <= a) throw new Error(`No text between ${from} and ${to}.`);
  return text.slice(a, b);
};

const LIST = /const (vec[24]) (\w+)\[\d+\] = \1\[\d+\]\((.*)\);\n/g;

/** Takes the lists of numbers out of the text. */
function tabled(text: string): { text: string; table: Table } {
  const lists: { name: string; rows: number[][] }[] = [];
  let out = text.replace(LIST, (_, type: string, name: string, all: string) => {
    const rows = [...all.matchAll(/vec[24]\(([^)]*)\)/g)].map((row) =>
      (row[1] ?? "").split(",").map(Number),
    );
    lists.push({ name, rows });
    const part = type === "vec2" ? ".xy" : "";
    return `${type} ${name}(int i) { return texelFetch(uTable, ivec2(i, ${lists.length - 1}), 0)${part}; }\n`;
  });
  const wide = Math.max(...lists.map(({ rows }) => rows.length));
  const numbers = new Float32Array(wide * lists.length * 4);
  for (const [k, { name, rows }] of lists.entries()) {
    out = out.replaceAll(
      new RegExp(`\\b${name}\\[([^\\]]+)\\]`, "g"),
      `${name}($1)`,
    );
    for (const [i, row] of rows.entries()) numbers.set(row, (k * wide + i) * 4);
  }
  const uniform = "uniform highp sampler2D uTable;\n";
  return {
    text: out.replace("in vec2 u;\n", `in vec2 u;\n${uniform}`),
    table: { wide, high: lists.length, numbers },
  };
}

/** Loops whose end nobody can work out beforehand. */
const steady = (text: string): string =>
  text
    .replaceAll(
      /for \(int (\w+) = ([^;]+); \1 (<=?) ([^;]+); /g,
      "for (int $1 = $2; $1 $3 $4 + uZero; ",
    )
    .replace("in vec2 u;\n", "in vec2 u;\nuniform int uZero;\n");

const WHERE = /* glsl */ `
  vec2 wide = vec2(dFdx(u.x*uStrip.y + uStrip.x), dFdy(mix(uStrip.z, uStrip.w, u.y)));
  vec2 q = vec2(uStrip.x + u.x*uStrip.y, mix(uStrip.z, uStrip.w, u.y));
  q += (vec2(float(uLook & 1), float(uLook >> 1))*.5 - .25 + vec2(.0, .12)*(float(uLook & 1)*2. - 1.))*wide;
`;
const MAIN = "// Four looks for a pixel.\n";

const byLook = (text: string): string =>
  `${text.slice(0, text.indexOf(MAIN))}
uniform int uLook;
void main() {${WHERE}
  vec4 l, w, r;
  look(q, l, w, r);
  oLean = vec4(l.xyz*l.w, l.w);
  oWhat = w*l.w;
  oFar = vec4(r.xy*l.w, r.z, r.z*r.w);
}
`;

const resolveOf = (isSplit: boolean): Pass => ({
  label: "putting the looks together",
  fragment: /* glsl */ `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;
uniform sampler2DArray uA, uB, uC, uD;
uniform int uLeft;
layout(location = 0) out vec4 oLean;
layout(location = 1) out vec4 oWhat;
layout(location = 2) out vec4 oFar;
#define sat(x) clamp(x, 0., 1.)
void main() {
  vec4 a = vec4(0.), b = vec4(0.), c = vec4(0.);
  float low = 0., lit = 0.;
  for (int i = 0; i < 4; i++) {
    ivec3 at = ivec3(ivec2(gl_FragCoord.xy) - ivec2(uLeft, 0), i);
    vec4 r = texelFetch(uC, at, 0);
    ${isSplit ? "vec4 d = texelFetch(uD, at, 0); r.z *= d.x; r.w = r.z*d.y;" : ""}
    a += texelFetch(uA, at, 0);
    b += texelFetch(uB, at, 0);
    c.xy += r.xy;
    low += r.z;
    lit += r.w;
  }
  float k = 1./max(a.w, 1e-4);
  oLean = vec4(a.xyz*k*vec3(.5, .5, 1.) + .5, a.w*.25);
  oWhat = b*k;
  oFar = vec4(c.xy*k, low*.25, sat(lit/max(low, 1e-4)));
  if (a.w < .01) oLean = vec4(.5, .5, .5, 0.);
}
`,
});

const LOOK = "// Kilometers above the valley at which snow begins to lie.\n";

/** The way along each look, what stands at its end, and the low cloud, each with a shader of its own. */
function splitUp(text: string): readonly Pass[] {
  const head = text.slice(0, text.indexOf("layout(location = 0)"));
  const land = between(text, "#define sat(x)", "vec4 lowAt(");
  const clouds = between(text, "vec4 lowAt(", LOOK);
  const brush = between(text, "#define sat(x)", "vec4 mount(");
  const body = between(text, LOOK, MAIN);
  const over = body.slice(0, body.indexOf("void look("));
  const start = between(body, "  vec2 way = ", "  vec2 p = way*t;");
  const end = between(
    body,
    "  vec2 p = way*t;",
    "  // Low cloud lies in front",
  );
  const rays = "  float az = q.x*TAU, el = q.y;\n";
  return [
    {
      label: "the way along a look",
      fragment: `${head}uniform int uLook;\nlayout(location = 0) out vec4 oEnd;\n${land}${over}
void main() {${WHERE}${rays}  oEnd = vec4(0.);
  if (el > .34) return;
${start}  oEnd = vec4(1., t, 0., 0.);
}
`,
    },
    {
      label: "what stands at its end",
      fragment: `${head}uniform int uLook;
uniform highp sampler2D uEnd;
layout(location = 0) out vec4 oLean;
layout(location = 1) out vec4 oWhat;
layout(location = 2) out vec4 oFar;
${land}${over}
void main() {${WHERE}${rays}  vec4 lean = vec4(0.), what = vec4(0.);
  oLean = oWhat = vec4(0.);
  oFar = vec4(0., 0., 1., 0.);
  vec4 ended = texelFetch(uEnd, ivec2(gl_FragCoord.xy), 0);
  if (ended.x < .5) return;
  vec2 way = vec2(cos(az), sin(az));
  float up = tan(el), t = ended.y;
${end}
  oLean = vec4(lean.xyz*lean.w, lean.w);
  oWhat = what*lean.w;
  oFar = vec4(vec2(veil, t/26.)*lean.w, smoothstep(7., 8.2, t), 0.);
}
`,
    },
    {
      label: "the low cloud",
      fragment: `${head}uniform int uLook;\nlayout(location = 0) out vec4 oCloud;\n${brush}${clouds.replace(/\/\/ [^\n]*\n$/, "")}
void main() {${WHERE}${rays}  oCloud = vec4(lowCloud(q, az, el), 0., 0.);
}
`,
    },
  ];
}

const form = (fragment: string): Pass => ({
  label: "the form of land's end",
  fragment,
});

export function writtenAs(way: Way): Written {
  const text = formText(SEED, OPEN);
  const { text: short, table } = tabled(text);
  const looks = (fragment: string): readonly Pass[] => [
    form(byLook(fragment)),
    resolveOf(false),
  ];
  const ways: Record<Way, Written> = {
    "as-it-is": { isByLook: false, passes: [form(text)] },
    tables: { isByLook: false, passes: [form(short)], table },
    "one-look": { isByLook: true, passes: looks(text) },
    "tables-one-look": { isByLook: true, passes: looks(short), table },
    split: {
      isByLook: true,
      passes: [...splitUp(short), resolveOf(true)],
      table,
    },
    steady: { isByLook: true, passes: looks(steady(short)), table },
  };
  return ways[way];
}
