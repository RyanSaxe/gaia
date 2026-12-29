// How a washed surface is colored, pixel by pixel. Its paper has a grain that lies on
// it from three sides, so no surface needs a place of its own on a picture.

import { VERSION, lightOfPixels } from "../../light/text/index.ts";
import { WIND_WAVE } from "../../light/text/wind.ts";
import { RAMPS } from "@gaia/palettes";
import { PART_OF_ROW, numberOf } from "../parts.ts";
import { STYLE } from "./corner.ts";

export type Paint = "ramps" | "shares" | "limb";
export type Countries = "given" | "four";

/** Patches wider than so many meters are those of a wall, of a roof, and of any roof where a lawn would have narrower ones: a roof of turf. */
const WIDE = { wall: "2.", turf: "1.3", roof: "1.15" } as const;

/** What the corners tell every pixel. `vWM` holds its palettes at 4 bits each, and more by its kind. */
interface Told {
  readonly declared: string;
  /** Sets `vAo`, `vTone`, `vPalW`, `vRow` and how the paper is. */
  readonly read: string;
}

const TOLD: Readonly<Record<Paint, Told>> = {
  ramps: {
    declared: /* glsl */ `
// How open it lies, its tone, the share of its second ramp and that of its second palette.
in vec4 vATMP;
uniform float uPatch, uRough, uRow2;
${STYLE}`,
    read: /* glsl */ `
  float vAo = vATMP.x, vTone = vATMP.y, vMix = vATMP.z, vPalW = vATMP.w;
  float vRow = float((vWM >> 8u) & 63u);
  uint si = vWM >> 14u;
  vec3 st = si == 0u ? vec3(uPatch, uRough, uRow2) : uStyle[int(si - 1u)].xyz;
  float patch_ = st.x, rough = st.y, row2 = st.z;`,
  },
  shares: {
    declared: /* glsl */ `
// How open it lies, its tone, and the share of its second palette.
in vec3 vATP;
in vec4 vShare;
uniform float uPatch, uRough;
uniform vec4 uRows4;
`,
    read: /* glsl */ `
  float vAo = vATP.x, vTone = vATP.y, vPalW = vATP.z;
  float patch_ = uPatch, rough = uRough;`,
  },
  limb: {
    declared: /* glsl */ `
in float vTone, vCover;
uniform float uPatch, uRough;
`,
    read: /* glsl */ `
  float vAo = 1.;
  float vRow = float((vWM >> 8u) & 63u);
  float vPalW = float(vWM >> 14u)*(1./262143.);
  float patch_ = uPatch, rough = uRough;`,
  },
};

const COUNTRIES: Readonly<Record<Countries, string>> = {
  given: /* glsl */ `
  gPal = vec3(vPalAB, vPalW);`,
  four: /* glsl */ `
  if (uPalMapInfo.w > .5) {
    vec2 puv = (vP.xz - uPalMapInfo.xy)*uPalMapInfo.z + .5;
    vec4 pw0 = textureLod(uPalMap, vec3(puv, 0.), 0.);
    vec4 pw1 = uPalMapInfo.w > 1.5 ? textureLod(uPalMap, vec3(puv, 1.), 0.) : vec4(0.);
    setPalWeights(pw0, pw1);
  } else {
    gPal = vec3(vPalAB, vPalW);
    gPal2 = vec4(0.);
  }`,
};

const STONE_ROW = `${RAMPS.indexOf("stone")}.`;
const WATER_ROW = `${RAMPS.indexOf("water")}.`;
const FOAM_ROW = `${RAMPS.indexOf("foam")}.`;

const COLOR: Readonly<Record<Paint, string>> = {
  ramps: /* glsl */ `
  float row = floor(vRow + .5);
  float isWater = step(abs(row - ${WATER_ROW}), .5);
  float isFoam = step(abs(row - ${FOAM_ROW}), .5);
  float wGlint = 0., wFres = 0., wCrest = 0., fCrevice = 0., fTrough = 0.;
  if (isWater > .5) {
    if (abs(n.y) > .65) {
      vec2 w1 = texture(uNoise, vP.xz*.36 + vec2(uTime*.085, -uTime*.055)).rg - .5;
      vec2 w2 = texture(uNoise, vP.xz*.92 + vec2(-uTime*.11, uTime*.075) + w1*.22).gb - .5;
      float conc = sin(length(vP.xz)*5.5 - uTime*2.8 + w1.x*4.2)*.5 + .5;
      v = clamp(v + (w1.x*.48 + w2.x*.34 + (conc - .5)*.22)*.18, 0., 1.);
      vec3 viewW = normalize(uEye - vP);
      float f0 = 1. - sat(dot(n, viewW));
      wFres = f0*f0*f0;
      vec3 nRip = normalize(n + vec3(w1.x, 0., w2.x)*.16);
      wGlint = smoothstep(.24, .44, w1.y*.5 + w2.y*.65 + (conc - .5)*.25)
        *smoothstep(.15, .65, max(dot(reflect(-viewW, nRip), uSun), 0.) + .35);
    } else {
      vec2 hTan = length(n.xz) > .01 ? normalize(vec2(n.z, -n.x)) : vec2(1., 0.);
      float across = dot(vP.xz, hTan);
      float s1 = texture(uNoise, vec2(across*.52, vP.y*.55 + uTime*2.8)*.32).g;
      float s2 = texture(uNoise, vec2(across*1.35 + .27, vP.y*1.15 + uTime*4.1)*.32).b;
      float streak = s1*.6 + s2*.4;
      v = clamp(v + (streak - .48)*.26, 0., 1.);
      wCrest = smoothstep(.56, .84, streak);
    }
  } else if (isFoam > .5) {
    if (abs(n.y) <= .72) {
      vec2 hTan = length(n.xz) > .01 ? normalize(vec2(n.z, -n.x)) : vec2(1., 0.);
      float across = dot(vP.xz, hTan);
      float f1 = texture(uNoise, vec2(across*.48, vP.y*.45 + uTime*3.8)*.28).g;
      float f2 = texture(uNoise, vec2(across*1.25 + .31, vP.y*1.1 + uTime*5.2)*.28).b;
      float f3 = texture(uNoise, vec2(across*2.1 + .63, vP.y*1.85 + uTime*6.4)*.24).r;
      float rush = f1*.52 + f2*.32 + f3*.16;
      v = clamp(v + (rush - .46)*.34, 0., 1.);
      fCrevice = 1. - smoothstep(.28, .66, rush);
    } else {
      vec2 sw1 = texture(uNoise, vP.xz*.42 + vec2(uTime*.09, uTime*.06)).rg - .5;
      float sw2 = texture(uNoise, vP.xz*.95 + sw1*.35 - vec2(uTime*.12, -uTime*.08)).b - .5;
      float swirl = sw1.x*.55 + sw2*.45;
      v = clamp(v + swirl*.22, 0., 1.);
      fTrough = 1. - smoothstep(-.28, .18, swirl);
    }
  }
  vec3 c = mix(ramp(row, v), ramp(row2, v),
    smoothstep(.2, .8, vMix + (b.g - .5)*.7*step(.001, vMix)));
  if (isWater > .5) {
    if (abs(n.y) > .65) {
      vec3 skySheen = uSkyMid.g > 0. ? mix(uSkyLow, uSkyMid, .5) : ramp(${WATER_ROW}, .82);
      c = mix(c, skySheen, wFres*.28);
      c = mix(c, ramp(${FOAM_ROW}, .90), wGlint*.22*(1. - uDull*.75)*beam().g);
    } else if (wCrest > .001) {
      c = mix(c, ramp(${FOAM_ROW}, clamp(v + .22, 0., 1.)), wCrest*.55);
    }
  } else if (isFoam > .5) {
    if (fCrevice > .001) {
      c = mix(c, ramp(${WATER_ROW}, clamp(v*.78 + .12, 0., 1.)), fCrevice*.42);
    } else if (fTrough > .001) {
      c = mix(c, ramp(${WATER_ROW}, clamp(v*.82 + .1, 0., 1.)), fTrough*.24);
    }
  }`,
  // Four ramps meet softly along the grain of the paper. On stone washes, clean gouache bedding planes, warm-lit upward limestone shelves, and true top moss caps emerge with zero extra texture fetches.
  shares: /* glsl */ `
  vec4 m = max(vShare, 0.);
  float isStone = step(abs(uRows4.x - ${STONE_ROW}), .5);
  if (isStone > .5) {
    float bedPhase = fract((vP.y + (vP.x + vP.z)*.11 + (a.r - .5)*.45)*.52);
    float bedLine = smoothstep(.04, .16, bedPhase)*smoothstep(.98, .86, bedPhase);
    float shelfTop = smoothstep(.52, .82, nLit.y);
    v = clamp(v + (bedLine - .75)*.055 + shelfTop*.055, 0., 1.);
    float gsStone = v*5.;
    v = mix(v, (floor(gsStone) + smoothstep(.2, .8, fract(gsStone)))/5., .2);
    m.y += m.x*(shelfTop*.34 + (bedLine - .5)*.16);
    float upCap = smoothstep(.58, .86, nLit.y + (a.g - .5)*.1);
    m.z += (m.x + m.y)*upCap*.26*(1. - gDry*.55);
    m = max(m, 0.);
  }
  m /= max(m.x + m.y + m.z + m.w, 1e-4);
  vec4 k4 = vec4(b.g, b.b, a.g, 1. - b.g) - .5;
  m = max(m + k4*mix(1.45, .65, isStone)*m*(1. - m), 0.);
  m /= max(m.x + m.y + m.z + m.w, 1e-4);
  vec3 c = vec3(0.);
  if (m.x > .004) c += m.x*ramp(uRows4.x, v);
  if (m.y > .004) c += m.y*ramp(uRows4.y, v);
  if (m.z > .004) c += m.z*ramp(uRows4.z, v);
  if (m.w > .004) c += m.w*ramp(uRows4.w, v);`,
  limb: /* glsl */ `
  vec3 c = ramp(floor(vRow + .5), v);`,
};

/** The cover of a pixel as its alpha. Four samples know five levels of it, so which of two levels a pixel takes differs from one to the next. That holds until almost no cover is left, or the palest twigs would lose their share, and then ends, or a limb that has gone would leave specks. */
const COVER = /* glsl */ `(vCover >= 1. ? 1. : vCover
    + (fract(52.9829189*fract(dot(gl_FragCoord.xy + uFilmAt, vec2(.06711056, .00583715)))) - .5)*min(.25, 8.*vCover))`;

export const paintedPixels = (
  paint: Paint,
  countries: Countries = "given",
): string => /* glsl */ `${VERSION}${lightOfPixels(countries)}${paint === "shares" ? WIND_WAVE : ""}
in vec3 vP, vN;
flat in uint vWM;
${TOLD[paint].declared}
out vec4 fragColor;

void main() {${TOLD[paint].read}
  vec2 vPalAB = vec2(float(vWM & 15u), float((vWM >> 4u) & 15u));${COUNTRIES[countries]}
  gDry = dryAt(vP.xz);
  vec3 n = normalize(vN)${paint === "limb" ? "" : "*(gl_FrontFacing ? 1. : -1.)"};
  vec3 q = vP/patch_;
  vec3 w = pow(abs(n), vec3(${paint === "shares" ? "2.4" : "4."}));
  w /= w.x + w.y + w.z;
  vec2 warp = texture(uNoise, q.xz*.05 + q.y*.03).rg - .5;
  vec4 a = vec4(0.), b = vec4(0.);
  if (w.x > .002) {
    a += texture(uNoise, q.zy*.0625 + warp*.12)*w.x;
    b += texture(uNoise, q.zy*.21 + warp*.3)*w.x;
  }
  if (w.y > .002) {
    a += texture(uNoise, q.xz*.0625 + warp*.12)*w.y;
    b += texture(uNoise, q.xz*.21 + warp*.3)*w.y;
  }
  if (w.z > .002) {
    a += texture(uNoise, q.xy*.0625 + warp*.12)*w.z;
    b += texture(uNoise, q.xy*.21 + warp*.3)*w.z;
  }
${
  paint === "shares"
    ? /* glsl */ `  vec3 softGrad = vec3(a.r - .5, (a.g - .5)*.35, b.r - .5);
  vec3 nLit = normalize(n + softGrad*clamp(rough*2.4, 0., .24));
  float v = turfed(value(vP, nLit, vAo) + drift(vTone, nLit) + ((a.r + a.g)*.5 - .5)*rough*1.05 + (b.g - .5)*rough*.4, nLit);
  // Soft-knee gouache value grouping melts hillside turf and stone planes smoothly without harsh flat steps.
  float gs = v*5.5;
  float vGouache = (floor(gs) + smoothstep(.18, .82, fract(gs)))/5.5;
  v = mix(v, vGouache, .26);
  float waveTint = 0.;
  float turfUp = smoothstep(.62, .90, n.y);
  float dWave = length(vP - uEye);
  if (abs(uRows4.x - ${STONE_ROW}) > .5 && turfUp > .01 && dWave < 135.) {
    float wCrest = windWave(vP).z;
    float wFade = turfUp*(1. - smoothstep(38., 135., dWave))*(1. - gDry*.72)*(1. - uDull*.72);
    float grassShare = clamp(vShare.w + vShare.x*.4, 0., 1.);
    waveTint = wCrest*wFade*grassShare;
    v += waveTint*.052;
  }`
    : /* glsl */ `  float v = turfed(value(vP, n, vAo) + drift(vTone, n) + ((a.r + a.g)*.5 - .5)*rough*1.6 + (b.g - .5)*rough*.7, n);`
}${COLOR[paint]}${
  paint === "shares"
    ? `
  if (waveTint > .001) {
    float greenness = sat((c.g - c.r)*4.5 + .35);
    c += mix(vec3(.028, .036, -.006), uGlow.rgb*.055, evening())*waveTint*greenness*beam();
  }`
    : ""
}
  c *= 1. + (b.b - .5)*${paint === "shares" ? ".035" : ".05"};
  fragColor = vec4(airy(c, vP), ${paint === "limb" ? COVER : "1."});
}
`;

/** What is long and round is wood, whatever its paint. */
const BEAM = `if (part != ${numberOf("leaves")}) part = ${numberOf("wood")};`;
/** Only whole walls and roofs have so wide patches, and the rest is built of pieces. What would be a roof and stands upright is a chimney or a wall. */
const LYING = `if (patch_ > ${WIDE.wall}) part = ${numberOf("wall")};
  else if (patch_ > (part == ${numberOf("ground")} ? ${WIDE.turf} : ${WIDE.roof}) && row != ${RAMPS.indexOf("bark")}) part = ${numberOf("roof")};
  if (part == ${numberOf("roof")} && abs(n.y) < .2) part = ${numberOf("wall")};`;

/** The row that rules a pixel. */
const RULING: Readonly<Record<Paint, string>> = {
  ramps: "vMix > .5 ? int(row2 + .5) : int(vRow + .5)",
  // Where four ramps meet it is a wall with its climbers, or ground.
  shares: "int(uRows4.x + .5)",
  limb: "int(vRow + .5)",
};

/** Instead of its color a pixel gives the number of its part (`parts.ts`), and then how it faces, each from -1 to 1 as 0 to 1. */
export const partedPixels = (paint: Paint): string => /* glsl */ `${VERSION}
in vec3 vP, vN;
flat in uint vWM;
${TOLD[paint].declared}
uniform vec3 uEye;
out vec4 fragColor;
const int PART[${PART_OF_ROW.length}] = int[](${PART_OF_ROW.join(",")});

int partOf(int row, float patch_, vec3 n) {
  int part = PART[row];
  ${paint === "limb" ? BEAM : LYING}
  return part;
}

void main() {${TOLD[paint].read}
  vec3 n = normalize(vN), face = cross(dFdx(vP), dFdy(vP));
  // One sees its back.
  if (dot(n, face)*dot(uEye - vP, face) < 0.) n = -n;
  fragColor = vec4(float(partOf(${RULING[paint]}, patch_, n))/255., n*.5 + .5);
}
`;

/** Where only depth is drawn. */
export const NO_PIXELS = `${VERSION}
void main() {}
`;
