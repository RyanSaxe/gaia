// The vertex shader of plain marks. They lie in a picture as `@gaia/pieces` packs them
// (marks.ts there), and one row of a draw holds up to 2,048 of one thing.

import { RAMPS } from "@gaia/palettes";
import { HIDDEN } from "../../light/text/hidden.ts";
import { VERSION, lightOfMarks } from "../../light/text/index.ts";
import { GONE, type Touch, cornersOf, endOf, outputsOf } from "./form.ts";
import {
  COUNTRY_OF_CELL,
  HOLES,
  STANDING,
  distanceOf,
  faded,
  fading,
  leaningAt,
  towardEye,
  twigged,
  vitalityShedding,
} from "./stand.ts";

const WATER_ROW = `${RAMPS.indexOf("water")}.`;
const FOAM_ROW = `${RAMPS.indexOf("foam")}.`;
const LAMP_ROW = `${RAMPS.indexOf("lamp")}.`;

/** GPU motion for water/foam mist, falling streaks, splash boil, forge embers and lantern halos. */
function liveMark(isCast: boolean, isSoft: boolean): string {
  if (isCast) return "";
  const waterBody = isSoft
    ? /* glsl */ `float age = fract(uTime*.24 + seed);
    p.y += (age - .35)*.75;
    p.xz += vec2(.86, -.50)*((age - .35)*.28)
      + vec2(sin(uTime*.9 + seed*19.), cos(uTime*.8 + seed*27.))*(.06*age);
    float env = sin(3.14159265*age);
    sc *= max(env, 0.);
    vF *= smoothstep(0., .18, age)*(1. - smoothstep(.78, 1., age));
    if (sc <= .002) ${GONE}`
    : /* glsl */ `if (st.upright || abs(dW.y) > .32) {
      vec3 dir = st.upright ? vec3(0., -1., 0.) : (dW.y > 0. ? -normalize(dW) : normalize(dW));
      float cycle = fract(uTime*(1.8 + .7*fract(seed*7.3)) + seed);
      p += dir*((cycle - .5)*.55);
      vec3 lat = normalize(cross(dir, abs(dir.x) < .8 ? vec3(1., 0., 0.) : vec3(0., 0., 1.)));
      p += lat*(sin(uTime*6.2 + seed*29.)*.018);
      sc *= .50 + .50*sin(3.14159265*cycle);
      liveTone += .03*sin(uTime*7. + seed*31.);
    } else {
      p.y += sin(uTime*4.8 + seed*19. + p.x*2.1)*.028;
      sc *= .82 + .24*sin(uTime*3.9 + seed*13.7);
      liveTone += .045*sin(uTime*5.2 + seed*29. + p.z*1.7);
    }`;
  const lampBody = isSoft
    ? /* glsl */ `float dusk = sat((.72 - beam().g)*2.5);
    float breath = .88 + .14*sin(uTime*5.4 + seed*23.) + .05*sin(uTime*11.1 + seed*41.);
    sc *= breath*mix(.18, 1., dusk);
    vF *= mix(.20, 1., dusk);
    liveTone += .05*sin(uTime*6.2 + seed*31.);`
    : /* glsl */ `float age = fract(uTime*.75 + seed);
    p.y += age*.62;
    float ang = uTime*3.8 + seed*37. + age*5.;
    p.xz += vec2(sin(ang), cos(ang))*(.09*(.35 + .65*age));
    float env = sin(3.14159265*age);
    sc *= max(env, 0.);
    liveTone += .08*sin(uTime*9. + seed*43.);
    if (sc <= .002) ${GONE}`;
  return /* glsl */ `
  float liveTone = 0.;
  if (abs(st.row - ${FOAM_ROW}) < .5 || abs(st.row - ${WATER_ROW}) < .5) {
    ${waterBody}
  } else if (abs(st.row - ${LAMP_ROW}) < .5) {
    ${lampBody}
  }`;
}

const UNPACKED = /* glsl */ `
vec3 wayFrom(float ex, float ey) {
  vec2 f = vec2(ex, ey)*(2.0/2047.0) - 1.0;
  vec3 n = vec3(f.x, f.y, 1.0 - abs(f.x) - abs(f.y));
  float t = clamp(-n.z, 0.0, 1.0);
  n.x += (n.x >= 0.0 ? -t : t);
  n.y += (n.y >= 0.0 ? -t : t);
  return normalize(n);
}

struct Mark {
  vec3 p;
  float w, h;
  vec3 n, d;
  bool upright;
  float flex, mark, row, tone, ao, face, lift, seed, rank, stem;
};

Mark unpacked(uvec4 t0, uvec4 t1, uvec4 t2, int idx, float invCount, vec3 boxMin, vec3 boxSize, vec4 scales, vec2 toneRange) {
  Mark s;
  s.p = boxMin + vec3(float(t0.x), float(t0.y), float(t0.z))*(1.0/65535.0)*boxSize;
  if (scales.w > 0.0) {
    s.seed = float(t0.w&255u)*(1.0/255.0);
    s.stem = float((t0.w>>8u)&255u)*(1.0/255.0)*scales.w;
  } else {
    s.seed = float(t0.w&16383u)*(1.0/16383.0);
    s.stem = 0.0;
  }
  s.w = float(t1.x&16383u)*(1.0/16383.0)*scales.x;
  s.h = float(t1.y&16383u)*(1.0/16383.0)*scales.x;
  s.upright = ((t1.x>>14u)&1u) != 0u;
  uint markLo = (t1.z>>11u)&7u;
  uint markMid = (t1.y>>14u)&3u;
  uint markHi = (t1.x>>15u)&1u;
  s.mark = float(markLo|(markMid<<3u)|(markHi<<5u));
  uint rowLo = (t1.w>>11u)&31u;
  uint rowHi = (t1.z>>14u)&3u;
  s.row = float(rowLo|(rowHi<<5u));
  s.n = wayFrom(float(t1.z&2047u), float(t1.w&2047u));
  s.d = s.upright ? vec3(0.0) : wayFrom(float(t2.x&2047u), float(t2.y&2047u));
  uint toneLo = (t2.x>>11u)&31u;
  uint toneHi = (t2.y>>11u)&31u;
  s.tone = toneRange.x + float(toneLo|(toneHi<<5u))*(1.0/1023.0)*toneRange.y;
  uint aoQ = t2.z&255u;
  s.ao = aoQ == 0u ? -1.0 : float(aoQ - 1u)*(1.0/254.0);
  s.face = float((t2.z>>8u)&255u)*(1.0/255.0);
  s.lift = float(t2.w&255u)*(1.0/255.0)*scales.y;
  s.flex = float((t2.w>>8u)&255u)*(1.0/255.0)*scales.z;
  // Marks sorted by how far off they show have a rank of their own, the same sum as \`rankOf\` where they are packed.
  if (invCount < 0.0) {
    uint h = ((t0.w&16383u)^(t0.x&16383u)^((t0.y*7u)&16383u)^((t0.z*13u)&16383u))&16383u;
    h = ((h^(h>>7u))*9283u)&16383u;
    h = ((h^(h>>7u))*5471u)&16383u;
    s.rank = (float(h) + 0.5)*(1.0/16384.0);
  } else {
    s.rank = float(idx)*invCount;
  }
  return s;
}
`;

/** The numbers of a row, as `MarkRows` writes them. */
const ROW = /* glsl */ `
layout(location = 0) in vec4 aInstPosScale;
layout(location = 1) in vec4 aInstRotPal;
layout(location = 2) in vec4 aBoxMinDrape;
layout(location = 3) in vec4 aBoxSizeInv;
layout(location = 4) in vec4 aPackScales;
layout(location = 5) in vec4 aToneSpan;
layout(location = 6) in vec4 aDistFade;
layout(location = 7) in vec4 aSlice;
layout(location = 8) in vec4 cellBox;
layout(location = 9) in vec4 cellShares;
uniform usampler2D uStrokeTex;
uniform mat4 uViewProj;
uniform vec2 uReach;
uniform float uPx, uMax, uJit, uOwn, uThru, uGap, uNear;
`;

const COUNTRY = /* glsl */ `
  float cpPack = aSlice.w;
  vec2 cell = cpPack >= 0.0 ? vec2(mod(floor(cpPack + 0.5), 256.0), floor(floor(cpPack + 0.5)/256.0)) : vec2(-1.0);
  float palY = floor(aInstRotPal.y + 0.5);
  float palLow = mod(palY, 256.0);
  if (cell.x >= 0.0) {
    if (cellBox.z < 0.0 && uPalMapInfo.w > .5) {
      loadPalMap(p0.xz);
    } else {${COUNTRY_OF_CELL}
    }
  } else {
    gPal = vec3(mod(palLow, 16.0), floor(palLow/16.0), clamp(floor(palY/256.0)*0.001, 0.0, 1.0));
  }`;

export function plainText(touch: Touch, taps: number): string {
  const { form, isSoft = false, isBlade = false } = touch;
  const isCast = form === "cast";
  return `${VERSION}${lightOfMarks(taps)}${UNPACKED}${ROW}${isCast ? "" : HIDDEN}
${outputsOf(touch)}
void main() {${cornersOf(touch)}
  if (number >= int(aSlice.z + 0.5)) ${GONE}
  int idx = int(aSlice.y + 0.5) + number;
  int pIdx = int(aSlice.x + 0.5) + number;
  float drapeVal = aBoxMinDrape.w;
  float leaveVal = aToneSpan.z;
  float minVal = aToneSpan.w;
  int tx = (pIdx&511)*3;
  int ty = pIdx>>9;
  uvec4 t0 = texelFetch(uStrokeTex, ivec2(tx, ty), 0);
  uvec4 t1 = texelFetch(uStrokeTex, ivec2(tx + 1, ty), 0);
  uvec4 t2 = texelFetch(uStrokeTex, ivec2(tx + 2, ty), 0);
  Mark st = unpacked(t0, t1, t2, idx, aBoxSizeInv.w, aBoxMinDrape.xyz, aBoxSizeInv.xyz, aPackScales, aToneSpan.xy);
  float seed = st.seed, lift = st.lift, shape = st.mark;
  gStrokeSeed = seed;${STANDING}
  vec3 pRot = vec3(st.p.x*cy + st.p.z*sy, st.p.y, -st.p.x*sy + st.p.z*cy)*scInst;
  float drapeW = ${leaningAt("drapeVal", "pRot.y")};
  pRot.y += (slopeX*pRot.x + slopeZ*pRot.z)*drapeW;
  vec3 p0 = pRot + aInstPosScale.xyz;${isCast ? "" : COUNTRY}
  vec3 nW = normalize(vec3(st.n.x*cy + st.n.z*sy, st.n.y, -st.n.x*sy + st.n.z*cy) + 1e-5);
  vec3 dW = vec3(st.d.x*cy + st.d.z*sy, st.d.y, -st.d.x*sy + st.d.z*cy);
  float wW = st.w*scInst;
  float hW = st.h*scInst;
  gDry = dryAt(p0.xz);${vitalityShedding({
    row: "st.row",
    flex: "st.flex",
    seed: "seed",
    boxMinY: "aBoxMinDrape.y",
    boxSizeY: "aBoxSizeInv.y",
    isBlade,
  })}${isCast ? HOLES : ""}
  vec3 p = p0;
  float d = ${distanceOf(form)};${twigged("st.stem")}${fading(form, isSoft)}
  vec3 E = ${towardEye(form)};
  float px = max(wW, hW)*uPx/max(d, 1e-5);
  // Those that are left where marks are thinned grow a little and cover for the rest.
  float grow = min(1.5, max(1., minVal/max(px, 1e-5)));
  float left = leaveVal > 0. ? smoothstep(leaveVal*0.7, leaveVal*1.3, px) : 1.;
  float keep = 1./(grow*grow);
  float fadeIn = smoothstep(aDistFade.x, aDistFade.y, d);
  float fadeOut = 1.0 - smoothstep(aDistFade.z, aDistFade.w, d);
  float bandKeep = fadeIn*fadeOut*aInstRotPal.w;
  if (bandKeep <= 0.001 || left <= 0.001) ${GONE}
  keep *= bandKeep;
  vec4 cq = uViewProj*vec4(p, 1.);
  vec2 past = 1.12*cq.w + max(2.*uReach, 6.)*max(wW, hW)*grow;
  if (st.rank > keep*1.3 + .004 || abs(cq.x) > past.x || abs(cq.y) > past.y*1.5) ${GONE}${
    isCast
      ? ""
      : `
  if (occHidden(p, max(wW, hW)*grow*1.6 + 0.35)) ${GONE}`
  }
  float bandScale = smoothstep(0.0, 0.25, fadeIn)*smoothstep(0.0, 0.20, fadeOut);
  float sc = grow*smoothstep(keep*1.3 + .004, keep*.85, st.rank)*min(1., uMax/max(px, 1e-5))*left*bandScale*stemVis*vitalScale${faded(form, isSoft)};
  float waveCrest = 0.;
  vec3 nWind = nW;
  if (st.flex > 0.) {
    vec3 ww = windWave(p);
    p.xz += ww.xy*st.flex;
    p.y -= length(ww.xy)*st.flex*.26;
    waveCrest = ww.z;
    float meadow = smoothstep(.015, .085, st.flex)*(1. - uOwn);
    nWind = normalize(nW + vec3(ww.x, 0., ww.y)*meadow*.26);
  }${liveMark(isCast, isSoft)}
  vec3 N = normalize(mix(nW, E, st.face) + 1e-4);
  vec3 T;
  if (st.upright) {
    T = normalize(cross(vec3(0., 1., 0.), N));
  } else {
    T = dW - N*dot(dW, N);
    T = length(T) < .02 ? normalize(cross(N, vec3(.3, .9, .1))) : normalize(T);
  }
  vec3 B = cross(N, T);${
    isCast
      ? ""
      : `
  float waveSheen = (uOwn < .25 && uThru <= .20)
    ? waveCrest*smoothstep(.015, .085, st.flex)*smoothstep(135., 26., d)*.105*(1. - gDry*.65)*(1. - uDull*.72)
    : 0.;
  vec3 color = lit(p0, nWind, st.row, st.tone + waveSheen + liveTone + (uGap > 0. ? gapAt(p0) : 0.) + (seed - .5)*uJit, st.ao, uOwn, uThru);${
    isSoft ? "\n  vC = color;\n  vR = seed;" : ""
  }`
  }${endOf(touch)}
}
`;
}
