// The pixels of a mark: a dab from the sheet of brushes in one color, or a soft wash.

import type { Touch } from "./form.ts";

/** Reads what the vertex shader packed. */
const unpacked = (low: string, high: string): string => /* glsl */ `
  vec3 vC = vec3(float(${low}&1048575u), float((${low}>>20u)|((${high}&255u)<<12u)), float((${high}>>8u)&1048575u))*(8./1048575.);`;

/** Two brushes are drawn with light and dark of their own, a flower's bell and a petal. */
const DRAWN = /* glsl */ `
  bool drawn = abs(vM - 12.) < .5 || abs(vM - 6.) < .5;`;

const COLORED = /* glsl */ `
  if (a < .03) discard;
  vec3 C = vC;
  if (drawn)
    C = br < .5 ? mix(vC*vec3(.74, .46, .55), vC, br*2.) : mix(vC, vec3(1., .96, .92)*(.35 + .65*max(vC.r, vC.g)), (br - .5)*1.5);`;

const across = (isBlade: boolean): string =>
  isBlade ? "max(vQ.y + .2, 0.)" : "vQ.y";

/**
 * A mark of a crown that is larger than 42 points of the screen shows its flat edge.
 * There it breaks into smaller leaves that overlap, and its inside stays whole, so no
 * hole opens.
 */
const SPLIT = /* glsl */ `
  bool wholeMark = drawn || abs(vM) < .5 || abs(vM - 3.) < .5 || abs(vM - 11.) < .5 || abs(vM - 13.) < .5;
  float subTone = 0.0;
  if (uSplitNear > 0.5 && !wholeMark && vPx > 42.0) {
    float splitAmt = smoothstep(42.0, 78.0, vPx);
    float env = smoothstep(0.08, 0.38, b.a);
    float solidCore = smoothstep(0.52, 0.76, b.a);
    if (env > 0.01) {
      float cells = clamp(vPx/32.0, 1.6, 2.8);
      vec2 sp = vQ*cells + vec2(vR*13.7, vR*29.3);
      vec2 baseId = floor(sp + 0.5);
      vec2 tileOrig = vec2(mod(vM, 4.), floor(vM/4.));
      float bestA = 0.0;
      float bestR = br;
      float bestTone = 0.0;
      float overlap = 0.0;
      for (int ox = -1; ox <= 0; ox++) {
        for (int oy = -1; oy <= 0; oy++) {
          vec2 cid = baseId + vec2(float(ox), float(oy));
          vec2 h1 = hash2(cid + vR*19.3);
          vec2 h2 = hash2(cid*1.7 + vR*43.1);
          vec2 ctr = cid + (h1 - 0.5)*0.42;
          vec2 rel = sp - ctr;
          float ang = (h2.x - 0.5)*1.8;
          float cs = cos(ang), sn = sin(ang);
          float subSc = 0.92 + h2.y*0.38;
          vec2 loc = mat2(cs, -sn, sn, cs)*rel/subSc;
          if (abs(loc.x) < 0.5 && abs(loc.y) < 0.5) {
            vec2 uv = (tileOrig + 0.006 + 0.988*(loc*vec2(1., -1.) + 0.5))*0.25;
            vec4 sb = texture(uBrush, uv);
            float sa = sat((sb.a - 0.40)/max(fwidth(sb.a), 0.015) + 0.5);
            if (sa > 0.25) overlap += 1.0;
            if (sa > bestA) {
              bestA = sa;
              bestR = sb.r;
              bestTone = (h1.x - 0.5)*0.14 + (h2.y - 0.5)*0.06;
            }
          }
        }
      }
      if (overlap > 1.5) bestTone -= 0.035;
      float splitA = max(solidCore, bestA*env);
      a = mix(a, splitA, splitAmt);
      br = mix(br, bestR, splitAmt);
      subTone = bestTone*splitAmt;
    }
  }`;

const quad = (isBlade: boolean): string => /* glsl */ `
#define sat(x) clamp(x, 0., 1.)
in vec2 vT, vQ;
flat in uvec4 vP;
uniform sampler2D uBrush;
uniform float uUneven, uGrad, uSplitNear;
out vec4 fragColor;
vec2 hash2(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p)*43758.5453);
}
void main() {${unpacked("vP.x", "vP.y")}
  float vM = float(vP.y>>28u);
  float vR = uintBitsToFloat(vP.z);
  float vPx = uintBitsToFloat(vP.w);
  vec4 b = texture(uBrush, vT);
  float a = sat((b.a - .5)/max(fwidth(b.a), .002) + .5);
  float br = b.r;${DRAWN}${SPLIT}${COLORED}
  fragColor = vec4(C*(1.0 + subTone)*(drawn ? 1. : 1. + (br - .5)*uUneven*2.)*(1. + ${across(isBlade)}*uGrad*vec3(1.1, 1., .7)), a);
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
