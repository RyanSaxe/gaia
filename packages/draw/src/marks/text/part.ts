// The vertex shader of the marks of shared parts and of clumps. A row of a draw names
// a run of uses, and every use shows so many marks of its part. How both are packed is
// told in `@gaia/pieces` (placements.ts and parts/library.ts).
//
// A mark that would be smaller than some pixels joins the mark above it, four to one.
// Between two levels it moves there, so no level shows where it begins.

import { RAMPS } from "@gaia/palettes";
import { FACES, LIFTS, OPENS, STEMS, SWAYS, TINTED } from "@gaia/pieces";
import { HIDDEN } from "../../light/text/hidden.ts";
import { VERSION, lightOfMarks } from "../../light/text/index.ts";
import { COUNTED_TEXT } from "../crown.ts";
import { FAR_STEP, LEVELS } from "../heads.ts";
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

/** GPU motion for shared water/foam parts (mist, falling streaks, splash boil) and lantern halos. */
function livePartMark(isCast: boolean, isSoft: boolean): string {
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
    : /* glsl */ `if (dirCode == 65535u || abs(dW.y) > .32) {
      vec3 dir = dirCode == 65535u ? vec3(0., -1., 0.) : (dW.y > 0. ? -normalize(dW) : normalize(dW));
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
  const lampBranch = isSoft
    ? /* glsl */ ` else if (abs(markRow - ${LAMP_ROW}) < .5) {
    float dusk = sat((.72 - beam().g)*2.5);
    float breath = .88 + .14*sin(uTime*5.4 + seed*23.) + .05*sin(uTime*11.1 + seed*41.);
    sc *= breath*mix(.18, 1., dusk);
    vF *= mix(.20, 1., dusk);
    liveTone += .05*sin(uTime*6.2 + seed*31.);
  }`
    : "";
  return /* glsl */ `
  float liveTone = 0.;
  if (abs(markRow - ${FOAM_ROW}) < .5 || abs(markRow - ${WATER_ROW}) < .5) {
    ${waterBody}
  }${lampBranch}`;
}

const listed = (name: string, list: readonly number[]): string =>
  `const float ${name}[${list.length}] = float[${list.length}](${list.map((v) => (Number.isInteger(v) ? `${v}.` : v)).join(", ")});`;

/** The numbers of a row, as `PartRows` writes them. */
const ROW = /* glsl */ `
layout(location = 0) in vec4 aInstPosScale;
layout(location = 1) in vec4 aInstRotPal;
layout(location = 2) in vec4 aBoxMin; // and the height up to which it leans
layout(location = 3) in vec4 aBoxSize; // and the pixels at which marks leave
layout(location = 4) in vec4 aRun; // first use, uses, marks of each, row of the picture * 8 + level
layout(location = 5) in vec4 cell; // two palettes, where it hands over, its first head
layout(location = 6) in vec4 cellBox;
layout(location = 7) in vec4 cellShares;
uniform usampler2D uPlaceTex;
uniform usampler2D uPartMarks;
uniform sampler2D uPartHeaders;
uniform mat4 uViewProj;
uniform vec2 uReach;
// How wide the pictures of the library are, as a power of two. Those of the shared parts are 2,048 wide, and no others.
uniform int uLibShift;
#define CLUMPS (uLibShift != 11)
uniform float uPartThreshPx;
uniform float uPx, uMin, uMax, uJit, uOwn, uThru, uGap, uNear;
`;

const LIBRARY = /* glsl */ `
${listed("PART_FACES", FACES)}
${listed("PART_FLEX", SWAYS)}
${listed("PART_LIFT", LIFTS)}
${listed("PART_OPEN", OPENS)}
${listed("FAR_STEMS", STEMS)}
vec3 rotated(vec3 v, vec4 q) {
  return v + 2.0*cross(q.xyz, cross(q.xyz, v) + q.w*v);
}
vec3 wayFrom(uint e) {
  vec2 f = vec2(float(e&255u), float((e>>8u)&255u))/255.0*2.0 - 1.0;
  vec3 n = vec3(f.x, 1.0 - abs(f.x) - abs(f.y), f.y);
  if (n.y < 0.0) {
    float nx = (1.0 - abs(n.z))*(n.x >= 0.0 ? 1.0 : -1.0);
    float nz = (1.0 - abs(n.x))*(n.z >= 0.0 ? 1.0 : -1.0);
    n.x = nx;
    n.z = nz;
  }
  return normalize(n);
}
float sizeOf(uint c) {
  return c == 0u ? 0.0 : 0.002*exp2(float(c)/24.0);
}
float partSize(uint c) {
  return 0.01*exp2(float(c)/20.0);
}
float tone8(uint c) {
  return float(c)/255.0*1.28 - 0.64;
}
float tone7(uint c) {
  return float(c)/127.0*1.28 - 0.64;
}
float signed8(uint b) {
  int v = int(b&255u);
  return float(v >= 128 ? v - 256 : v);
}
// How far from its count the marks of a clump really lie. Their count goes through the cell, because a mark's chance is worked out from it, and a float has no fraction left at the large numbers of the whole picture. With the levels beside it a head says this exactly up to 134,217,728 marks each way.
int marksFrom = 0;
uvec4 markAt(int number) {
  int at = number + marksFrom;
  return texelFetch(uPartMarks, ivec2(at&((1<<uLibShift) - 1), at>>uLibShift), 0);
}
vec4 headAt(int number) {
  int at = number + int(cell.w);
  return texelFetch(uPartHeaders, ivec2(at&((1<<uLibShift) - 1), at>>uLibShift), 0);
}
struct Pose {
  vec3 p;
  vec2 halfSz;
  float tone;
};
// Where a mark lies on its thing, and how large it is.
Pose poseOf(uvec4 mw, vec3 pBoxMin, vec3 pBoxSize, vec3 plPos, vec4 plQ, float plSize, float plMark, float plSag, float plFull, bool isLeaf) {
  vec3 uNorm = vec3(float(mw.x&16383u)/16383.0, float((mw.x>>14u)&16383u)/16383.0, float(mw.y&65535u)/65535.0);
  vec3 loc = pBoxMin + uNorm*pBoxSize;
  vec3 v = rotated(loc, plQ)*plSize;
  Pose o;
  o.p = plPos + v - vec3(0.0, plSag*(v.x*v.x + v.z*v.z), 0.0);
  float a = sizeOf((mw.y>>16u)&255u);
  float b = sizeOf(mw.y>>24u);
  if (isLeaf || CLUMPS) {
    o.halfSz = vec2(a, b)*plMark;
  } else {
    // A mark that stands for others paints what they cover together.
    float spread = max(a*plSize, 1e-6), paint = b*plMark;
    float s = spread*sqrt(1.0 - exp(-plFull*paint*paint/(spread*spread)));
    float longer = exp2(float(mw.x>>28u)*0.125);
    o.halfSz = vec2(s*longer, s/longer);
  }
  o.tone = tone7((mw.w>>10u)&127u);
  return o;
}
`;

/** A use that is out of view or hidden asks for nothing of its part. */
const SEEN = /* glsl */ `
  float plPad = (max(plSize*3.0, plMark*3.0) + plSag*plSize*plSize + 0.75)*scInst;
  vec4 plClip = uViewProj*vec4(plCentre, 1.0);
  if (plClip.w < -plPad || abs(plClip.x) > 1.15*plClip.w + plPad*uReach.x || abs(plClip.y) > 1.25*plClip.w + plPad*uReach.y) ${GONE}
  float occDrapeW = ${leaningAt("drape", "cRot.y")};
  vec3 occCentre = plCentre + vec3(0.0, (slopeX*cRot.x + slopeZ*cRot.z)*occDrapeW, 0.0);
  float occPad = (max(plSize, plMark)*1.15 + plSag*plSize*plSize + 0.25)*scInst + (abs(slopeX) + abs(slopeZ))*plSize*scInst;
  if (occHidden(occCentre, occPad)) ${GONE}`;

/** A row shows the level that the largest of its uses needs. Each use goes by its own size, or a small one would skip a level when they change together, and a flower would vanish from one picture to the next. */
const LEVEL = /* glsl */ `
  float away = max(length(uEye - plCentre), 1e-5);
  float seenSize = typicalR*plMark*scInst*uPx/(crown > 0. ? counted(away)*crown : away)/max(uPartThreshPx, 1e-5);
  int own = finest - 1 + int(ceil(log2(max(seenSize, 1e-5))));
  int effL = clamp(own, 0, min(int(aRun.w)&7, finest));`;

/** Between two levels a mark comes out of the one above it. */
const JOINED = /* glsl */ `
  if (effL > 0) {
    float t = smoothstep(1.0, 1.3, seenSize*exp2(float(finest - effL)));
    if (t < 1.0) {
      int pBase = (effL - 1) > 0 ? (((1<<(2*(effL - 1))) - 1)/3) : 0;
      int pSlot = isLeaf ? int(mw.x>>28u) : (k>>2);
      uvec4 pmw = markAt(firstMark + pBase + pSlot);
      Pose up = poseOf(pmw, pBoxMin, pBoxSize, plPos, plQ, plSize, plMark, plSag, plFull, false);
      po.p = mix(up.p, po.p, t);
      po.halfSz = mix(up.halfSz, po.halfSz, t);
      po.tone = mix(up.tone, po.tone, t);
      nMark = mix(wayFrom(pmw.z&65535u), nMark, t);
      flex = mix(PART_FLEX[(pmw.w>>26u)&3u], flex, t);
      lift = mix(PART_LIFT[(pmw.w>>28u)&3u], lift, t);
      ao = mix(PART_OPEN[(pmw.w>>30u)&3u], ao, t);
      // It parts from its parent as its likeness, or a whole bunch of flowers comes forward in one picture.
      po.tone += (fract(float((pmw.w>>17u)&63u)*0.6180339887 + ofPlace) - seed)*(1.0 - t)*uJit;
      // Color and brush can't be mixed, so each mark changes them at a time of its own. It goes by its number within the part, since the list of all parts changes with every commit.
      if (t <= fract(float(markIdx - firstMark + plIdx)*0.6180339887)) look = pmw;
      // Four in one place would fight for the front.
      tieLift = float(k&3)*0.06*t*(1.0 - t);
      eased = t;
      parentDir = pmw.z>>16u;
      parentFace = PART_FACES[(pmw.w>>23u)&7u];
    }
  }`;

const COUNTRY = /* glsl */ `
  if (((w5>>28u)&1u) != 0u) {
    gPal = vec3(float((w5>>20u)&15u), float((w5>>24u)&15u), float((w4>>28u)&15u)/15.0);
  } else if (cell.x >= 0.0 || aInstRotPal.y < -0.5) {
    if ((cellBox.z < 0.0 || aInstRotPal.y < -0.5) && uPalMapInfo.w > .5) {
      loadPalMap(p0.xz);
    } else if (cell.x >= 0.0) {${COUNTRY_OF_CELL}
    } else {
      gPal = vec3(0.);
    }
  } else {
    float palY = floor(aInstRotPal.y + 0.5);
    float palLow = mod(palY, 256.0);
    gPal = vec3(mod(palLow, 16.0), floor(palLow/16.0), clamp(floor(palY/256.0)*0.001, 0.0, 1.0));
  }`;

/** One use of a part, as its six words say it. */
const USED = /* glsl */ `
  int ptx = (plIdx&255)*3;
  int pty = (int(aRun.w)>>3) + (plIdx>>8);
  uvec4 pt0 = texelFetch(uPlaceTex, ivec2(ptx, pty), 0);
  uvec4 pt1 = texelFetch(uPlaceTex, ivec2(ptx + 1, pty), 0);
  uvec4 pt2 = texelFetch(uPlaceTex, ivec2(ptx + 2, pty), 0);
  uint w0 = pt0.x|(pt0.y<<16u);
  uint w1 = pt0.z|(pt0.w<<16u);
  uint w2 = pt1.x|(pt1.y<<16u);
  uint w3 = pt1.z|(pt1.w<<16u);
  uint w4 = pt2.x|(pt2.y<<16u);
  uint w5 = pt2.z|(pt2.w<<16u);
  vec3 plPos = aBoxMin.xyz + vec3(float(w0&65535u), float(w0>>16u), float(w1&65535u))/65535.0*aBoxSize.xyz;
  float plSize = partSize(w3&255u);
  float plMark = partSize((w3>>8u)&255u);
  float sagU = float((w4>>20u)&255u)/255.0;
  float plSag = sagU*sagU*12.0;`;

/** A thing between two forms is drawn by one up to some distance and by the other beyond, and between them both show it. */
const HANDED_OVER = /* glsl */ `
  float formShare = 1.;
  float cut = cell.z;
  if (cut != 0.) {
    float away = length(uEye - plCentre);
    formShare = cut > 0. ? smoothstep(cut*0.95, cut, away) : 1. - smoothstep(-cut, -cut*1.05, away);
    if (formShare <= .01) ${GONE}
  }`;

export function partText(touch: Touch, taps: number): string {
  const { form, isSoft = false } = touch;
  const isCast = form === "cast";
  return `${VERSION}${lightOfMarks(taps)}${ROW}${LIBRARY}${isCast ? "" : COUNTED_TEXT + HIDDEN}
${outputsOf(touch)}
void main() {${cornersOf(touch)}
  int slots = int(aRun.z);
  float drape = aBoxMin.w;
  float leave = aBoxSize.w;
  float crown = cell.x < 0. ? cellBox.y : 0.;
  int plLocal = number/slots;
  int k = number - plLocal*slots;
  int plIdx = int(aRun.x) + plLocal;
  if (plLocal >= int(aRun.y)) ${GONE}${USED}${STANDING}
  vec3 cRot = vec3(plPos.x*cy + plPos.z*sy, plPos.y, -plPos.x*sy + plPos.z*cy)*scInst;
  vec3 plCentre = cRot + aInstPosScale.xyz;${HANDED_OVER}${isCast ? "" : SEEN}
  int partId = int(w1>>16u);
  vec4 hdr0 = headAt(partId*3);
  vec4 hdr1 = headAt(partId*3 + 1);
  vec4 hdr2 = headAt(partId*3 + 2);
  vec3 pBoxMin = hdr0.xyz;
  int firstMark = int(hdr0.w + 0.5);
  vec3 pBoxSize = hdr1.xyz;
  int told = int(hdr1.w);
  int finest = told&${LEVELS - 1};
  marksFrom = (told>>${Math.log2(LEVELS)})*${FAR_STEP};
  float typicalR = hdr2.x;
  int leafSlots = int(hdr2.y + 0.5);
  float partHash = hdr2.z;${isCast ? "\n  int effL = min(int(aRun.w)&7, finest);" : LEVEL}
  int maxSlotsL = (effL == finest) ? leafSlots : (1<<(2*effL));
  if (k >= maxSlotsL) ${GONE}
  int levelBase = effL > 0 ? (((1<<(2*effL)) - 1)/3) : 0;
  int markIdx = firstMark + levelBase + k;
  uvec4 mw = markAt(markIdx);
  if (((mw.y>>16u)&255u) == 0u) ${GONE}
  vec4 plQ = normalize(vec4(signed8(w2), signed8(w2>>8u), signed8(w2>>16u), signed8(w2>>24u)) + 1e-6);
  float plTone = tone8((w3>>16u)&255u);
  float plFull = float(w3>>24u)/255.0;
  vec3 plLight = wayFrom(w4&65535u);
  float plOwn = float((w4>>16u)&15u)/15.0;
  float plRow = float(w5&63u);
  float plInto = float((w5>>6u)&63u);
  float plShare = float((w5>>12u)&255u)/255.0;
  bool isLeaf = (effL == finest);
  int origIdx = int((mw.w>>17u)&63u);
  if (isLeaf && plFull < 0.999) {
    float fullRank = fract(float(origIdx)*0.6180339887 + 0.5);
    if (fullRank >= plFull) ${GONE}
  }
  if (!isLeaf && plFull <= 0.002) ${GONE}
  Pose po = poseOf(mw, pBoxMin, pBoxSize, plPos, plQ, plSize, plMark, plSag, plFull, isLeaf);
  float tieLift = 0.0, eased = 1.0;
  uint parentDir = 0u;
  float parentFace = 0.0;
  // Whose color and brush it has.
  uvec4 look = mw;
  vec3 nMark = wayFrom(mw.z&65535u);
  float flex = PART_FLEX[(mw.w>>26u)&3u], lift = PART_LIFT[(mw.w>>28u)&3u], ao = PART_OPEN[(mw.w>>30u)&3u];
  // A clump looks the same wherever it is listed, by its tree or by the cell that takes over from it.
  float ofPlace = partHash + (CLUMPS ? 0.0 : float(plIdx)*0.137), seed = fract(float(origIdx)*0.6180339887 + ofPlace);${isCast ? "" : JOINED}
  vec3 pRot = vec3(po.p.x*cy + po.p.z*sy, po.p.y, -po.p.x*sy + po.p.z*cy)*scInst;
  float drapeW = ${leaningAt("drape", "pRot.y")};
  pRot.y += (slopeX*pRot.x + slopeZ*pRot.z)*drapeW;
  vec3 p0 = pRot + aInstPosScale.xyz;
  vec3 nLoc = rotated(nMark, plQ);
  nLoc = normalize(nLoc*plOwn + plLight*(1.0 - plOwn) + 1e-5);
  uint dirCode = mw.z>>16u;
  vec3 dLoc = rotated(wayFrom(dirCode), plQ);
  vec3 nW = normalize(vec3(nLoc.x*cy + nLoc.z*sy, nLoc.y, -nLoc.x*sy + nLoc.z*cy) + 1e-5);
  vec3 dW = vec3(dLoc.x*cy + dLoc.z*sy, dLoc.y, -dLoc.x*sy + dLoc.z*cy);
  float shape = float(look.w&15u);
  float markRow = float((look.w>>4u)&63u);
  if (markRow >= ${TINTED - 0.5}) {
    float shareRank = fract(float((look.w>>17u)&63u)*0.7548776662 + 0.25);
    markRow = (plShare > 0.0 && shareRank < plShare) ? plInto : plRow;
  }
  gStrokeSeed = seed;
  float face = mix(parentFace, PART_FACES[(mw.w>>23u)&7u], eased);
  lift = lift*plMark + tieLift;
  float wW = po.halfSz.x*scInst;
  float hW = po.halfSz.y*scInst;
  gDry = dryAt(p0.xz);${vitalityShedding({
    row: "markRow",
    flex: "flex",
    seed: "seed",
    boxMinY: "aBoxMin.y",
    boxSizeY: "aBoxSize.y",
    isBlade: touch.isBlade,
  })}${isCast ? HOLES : ""}
  vec3 p = p0;
  float d = ${distanceOf(form)};
  float plStem = (((w5>>28u)&1u) != 0u) ? FAR_STEMS[(w5>>29u)&7u] : sizeOf((w5>>20u)&255u);${twigged("plStem")}
  if (leave != 0.0) {
    float leaving = leave > 0.0 ? hdr2.w : typicalR*sqrt(float(leafSlots)*plFull), at = abs(leave);
    stemVis *= smoothstep(at*0.7, at*1.3, leaving*plMark*scInst*uPx/max(d, 1e-5));
    if (stemVis <= 0.01) ${GONE}
  }${fading(form, isSoft)}
  vec3 E = ${towardEye(form)};
  vec3 pW = rotated(wayFrom(parentDir), plQ);
  pW = vec3(pW.x*cy + pW.z*sy, pW.y, -pW.x*sy + pW.z*cy);
  if (!CLUMPS && (!isLeaf || eased < 1.0)) {
    // One that is long looks shorter from its end.
    float own = isLeaf ? 0.0 : dot(dW, E), ofParent = dot(pW, E), end = mix(ofParent*ofParent, own*own, eased);
    wW = sqrt(mix(wW*wW, hW*hW, end));
  }
  float px = max(wW, hW)*uPx/max(d, 1e-5);
  float grow = min(1.5, max(1., uMin/max(px, 1e-5)));
  float keep = 1./(grow*grow);
  // Where a use has one mark left, those that become too small go by a chance of their own.
  float rank = (effL == 0) ? fract((CLUMPS ? 0.0 : float(plIdx)*0.6180339887) + partHash) : 0.0;
  vec4 cq = uViewProj*vec4(p, 1.);
  vec2 past = 1.12*cq.w + max(2.*uReach, 6.)*max(wW, hW)*grow;
  if (rank > keep*1.3 + .004 || abs(cq.x) > past.x || abs(cq.y) > past.y*1.5) ${GONE}
  float sc = grow*smoothstep(keep*1.3 + .004, keep*.85, rank)*min(1., uMax/max(px, 1e-5))*stemVis*formShare*vitalScale${faded(form, isSoft)};${
    isCast
      ? ""
      : `
  if (plSize*scInst > max(wW, hW)*sc*1.5 && occHidden(p0, length(vec2(wW, hW))*sc + flex*1.6)) ${GONE}${COUNTRY}`
  }
  float waveCrest = 0.;
  vec3 nWind = nW;
  if (flex > 0.) {
    vec3 ww = windWave(p);
    p.xz += ww.xy*flex;
    p.y -= length(ww.xy)*flex*.26;
    waveCrest = ww.z;
    float meadow = smoothstep(.015, .085, flex)*(1. - uOwn);
    nWind = normalize(nW + vec3(ww.x, 0., ww.y)*meadow*.26);
  }${livePartMark(isCast, isSoft)}
  vec3 N = normalize(mix(nW, E, face) + 1e-4);
  vec3 T = dW - N*dot(dW, N);
  T = dirCode == 65535u ? normalize(cross(vec3(0., 1., 0.), N)) : length(T) < .02 ? normalize(cross(N, vec3(.3, .9, .1))) : normalize(T);
  if (eased < 1.0) {
    // It lies as its parent does by the time it has become it.
    vec3 pT = pW - N*dot(pW, N);
    pT = parentDir == 65535u ? cross(vec3(0., 1., 0.), N) : pT;
    // The two may point opposite ways. It keeps to the way of the one whose brush it has, or the brush would turn round as it parts from its parent.
    if (dot(pT, T) < 0.) {
      if (look == mw) pT = -pT;
      else T = -T;
    }
    T = normalize(mix(pT/max(length(pT), 1e-4), T, eased) + 1e-5*T);
  }
  vec3 B = cross(N, T);${
    isCast
      ? ""
      : `
  float waveSheen = (uOwn < .25 && uThru <= .20)
    ? waveCrest*smoothstep(.015, .085, flex)*smoothstep(135., 26., d)*.105*(1. - gDry*.65)*(1. - uDull*.72)
    : 0.;
  vec3 color = lit(p0, nWind, markRow, po.tone + plTone + waveSheen + liveTone + (uGap > 0. ? gapAt(p0) : 0.) + (seed - .5)*uJit, ao, uOwn, uThru);${
    isSoft ? "\n  vC = color;\n  vR = seed;" : ""
  }`
  }${endOf(touch)}
}
`;
}
