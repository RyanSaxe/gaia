// The pixels of a mark: a dab from the sheet of brushes in one color, or a soft wash.

import type { Touch } from "./form.ts";

/** Reads what the vertex shader packed. */
const unpacked = (low: string, high: string): string => /* glsl */ `
  vec3 vC = vec3(float(${low}&1048575u), float((${low}>>20u)|((${high}&255u)<<12u)), float((${high}>>8u)&1048575u))*(8./1048575.);`;

/** Two brushes are drawn with light and dark of their own, a flower's bell and a petal. */
const DRAWN = /* glsl */ `
  bool drawn = abs(vM - 12.) < .5 || abs(vM - 6.) < .5;`;

/** What a brush leaves open covers no sample of the pixel. A quad discards nothing, or the chip couldn't tell early what lies hidden. */
const COLORED = /* glsl */ `
  vec3 C = vC;
  if (drawn)
    C = br < .5 ? mix(vC*vec3(.74, .46, .55), vC, br*2.) : mix(vC, vec3(1., .96, .92)*(.35 + .65*max(vC.r, vC.g)), (br - .5)*1.5);`;

const across = (isBlade: boolean): string =>
  isBlade ? "max(vQ.y + .2, 0.)" : "vQ.y";

const quad = (isBlade: boolean): string => /* glsl */ `
#define sat(x) clamp(x, 0., 1.)
in vec2 vT, vQ;
flat in uvec2 vP;
uniform sampler2D uBrush;
uniform float uUneven, uGrad;
out vec4 fragColor;
void main() {${unpacked("vP.x", "vP.y")}
  float vM = float(vP.y>>28u);
  vec4 b = texture(uBrush, vT);
  float a = sat((b.a - .5)/max(fwidth(b.a), .002) + .5);
  float br = b.r;${DRAWN}${COLORED}
  fragColor = vec4(C*(drawn ? 1. : 1. + (br - .5)*uUneven*2.)*(1. + ${across(isBlade)}*uGrad*vec3(1.1, 1., .7)), a);
}
`;

/** Where on the mark a pixel of its square lies. */
const ON_MARK = /* glsl */ `
  vec2 at = (gl_PointCoord - .5)*vec2(vWide, -vWide);
  vec2 vQ = vec2(dot(vInv.xy, at), dot(vInv.zw, at));`;

const point = (isBlade: boolean): string => /* glsl */ `
#define sat(x) clamp(x, 0., 1.)
flat in vec4 vInv;
flat in uvec3 vCW;
uniform sampler2D uBrush;
uniform float uUneven, uGrad;
out vec4 fragColor;
void main() {
  float vWide = uintBitsToFloat(vCW.x);${unpacked("vCW.y", "vCW.z")}
  uint m = vCW.z>>28u;
  float vM = float(m);
  vec2 vTile = vec2(float(m&3u), float(m>>2u));${ON_MARK}
  if (max(abs(vQ.x), abs(vQ.y)) > 1.) discard;
  vec2 vT = (vTile + .004 + .992*(vQ*vec2(1., -1.)*.5 + .5))*.25;
  vec4 b = textureGrad(uBrush, vT, vec2(vInv.x, -vInv.z)*.124, vec2(-vInv.y, vInv.w)*.124);
  float a = sat((b.a - .5)/max(fwidth(b.a), .002) + .5);
  if (a < .03) discard;
  float br = b.r;${DRAWN}${COLORED}
  fragColor = vec4(C*(drawn ? 1. : 1. + (br - .5)*uUneven*2.)*(1. + ${across(isBlade)}*uGrad*vec3(1.1, 1., .7)), a);
}
`;

/** A wash is a disc whose rim dries unevenly. */
const soft = (isPoint: boolean): string => /* glsl */ `
${isPoint ? "flat in vec4 vInv;\nflat in float vWide;" : "in vec2 vQ;"}
in vec3 vC;
in float vR, vF;
uniform sampler2D uNoise;
uniform float uAlpha, uDryLo, uDryHi;
out vec4 fragColor;
void main() {${isPoint ? ON_MARK : ""}
  float R0 = length(vQ);
  if (R0 > 1.) discard;
  vec2 o = vec2(vR*17.3, vR*41.7);
  float k = texture(uNoise, vQ*.13 + o).g*.62 + texture(uNoise, vQ*.42 + o.yx).b*.38;
  float a = smoothstep(uDryLo, uDryHi, (1. - R0)*.95 + (k - .5)*1.5)*smoothstep(1., .8, R0);
  float fa = a*vF*uAlpha;
  if (fa < .003) discard;
  fragColor = vec4(vC*(1. + (k - .5)*.16), fa);
}
`;

const CAST = /* glsl */ `
in vec2 vT;
uniform sampler2D uBrush;
out vec4 fragColor;
void main() {
  if (texture(uBrush, vT).a < .5) discard;
  fragColor = vec4(1.);
}
`;

export function pixelsOf({
  form,
  isSoft = false,
  isBlade = false,
}: Touch): string {
  if (form === "cast") return CAST;
  if (isSoft) return soft(form === "point");
  return form === "point" ? point(isBlade) : quad(isBlade);
}
