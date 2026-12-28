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

const COLOR: Readonly<Record<Paint, string>> = {
  ramps: /* glsl */ `
  vec3 c = mix(ramp(floor(vRow + .5), v), ramp(row2, v),
    smoothstep(.2, .8, vMix + (b.g - .5)*.7*step(.001, vMix)));`,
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
  vec3 n = normalize(vN);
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
