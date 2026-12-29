// The programs that draw a surface: of a thing, which has stands, and of the land,
// which lies in the world's own meters.

import type { ProgramText } from "../../gl/program.ts";
import { VERSION } from "../../light/text/index.ts";
import { WIND_WAVE } from "../../light/text/wind.ts";
import {
  AT,
  PAINT,
  PALETTES,
  PALETTE_SHARE,
  PLACE,
  STYLE,
  STYLE_AT,
} from "./corner.ts";
import {
  type Countries,
  NO_PIXELS,
  type Paint,
  paintedPixels,
  partedPixels,
} from "./paint.ts";
import { STAND, TURN_STAND, placeStand, readStand } from "./stand.ts";

export type Place = "thing" | "land";

/** What a corner tells, by its paint. The palettes are in `pAB` and `pW`. */
const TELL: Readonly<
  Record<
    Exclude<Paint, "limb">,
    { readonly declared: string; readonly told: string }
  >
> = {
  ramps: {
    declared: `${STYLE}${STYLE_AT}
out vec4 vATMP;`,
    told: /* glsl */ `
  vATMP = vec4(aPaint.z, solidTone(), aPaint.w, pW);
  vWM = (uint(pAB.x + .5) & 15u) | ((uint(pAB.y + .5) & 15u) << 4u) | ((uint(solidRow() + .5) & 63u) << 8u) | (solidStyleIdx() << 14u);`,
  },
  shares: {
    declared: /* glsl */ `
layout(location = ${AT.share}) in vec4 aShare;
out vec4 vShare;
out vec3 vATP;`,
    told: /* glsl */ `
  vShare = aShare;
  vATP = vec3(aPaint.z, solidTone(), pW);
  vWM = (uint(pAB.x + .5) & 15u) | ((uint(pAB.y + .5) & 15u) << 4u);`,
  },
};

const HEAD = /* glsl */ `${VERSION}
uniform mat4 uViewProj;
`;

/** Organic cloth billowing in Gaia's traveling wind field; zero cost on rigid meshes (`aFlex <= 0.001`). */
const CLOTH_WIND = /* glsl */ `
layout(location = ${AT.flex}) in float aFlex;
uniform float uTime;
uniform sampler2D uNoise;
${WIND_WAVE}
vec3 clothWind(vec3 p, float flex, out float rippleGrad) {
  rippleGrad = 0.0;
  if (flex <= 0.001) return vec3(0.0);
  vec3 w = windWave(p);
  float phase = uTime*5.2 + dot(p.xz, vec2(4.1, 2.7)) + p.y*3.5;
  float gustAmp = 0.4 + 0.6*w.z;
  float ripple = sin(phase)*0.045*gustAmp*flex;
  rippleGrad = cos(phase)*0.14*gustAmp*flex;
  vec2 perp = vec2(0.50, 0.86);
  vec2 sway = w.xy*(0.28*flex) + perp*ripple;
  float lift = 0.08*w.z*flex + 0.35*ripple;
  return vec3(sway.x, lift, sway.y);
}
`;

const CLOTH_NORMAL = /* glsl */ `
vec3 clothNormal(vec3 n, float rippleGrad) {
  vec3 axis = vec3(0.50, 0.35, 0.86);
  float signN = dot(n, axis) >= 0.0 ? -1.0 : 1.0;
  return normalize(n + axis*(rippleGrad*signN));
}
`;

/** Rigid local-space motion for spinning wheels/sails, bobbing boats, and swaying fixtures; zero cost when uMotionKind < 0.5. */
const RIGID_MOTION = /* glsl */ `
uniform float uMotionKind;
uniform vec3 uMotionPivot, uMotionAxis;
uniform vec4 uMotionParams; // x: speed, y: amp, z: roll, w: phase
vec3 rotAxis(vec3 v, vec3 k, float a) {
  float c = cos(a), s = sin(a);
  return v*c + cross(k, v)*s + k*(dot(k, v)*(1.0 - c));
}
void applyRigidMotion(inout vec3 at, inout vec3 nm) {
  if (uMotionKind < 0.5) return;
  vec3 rel = at - uMotionPivot;
  if (uMotionKind < 1.5) {
    // spin
    float a = uTime*uMotionParams.x + uMotionParams.w;
    at = uMotionPivot + rotAxis(rel, uMotionAxis, a);
    nm = rotAxis(nm, uMotionAxis, a);
  } else if (uMotionKind < 2.5) {
    // bob (vertical heave + gentle multi-axis pitch/roll rock)
    float t = uTime*uMotionParams.x + uMotionParams.w;
    float heave = sin(t)*uMotionParams.y + sin(t*1.63 + 1.1)*uMotionParams.y*0.35;
    float rx = sin(t*0.87 + 0.4)*uMotionParams.z;
    float rz = cos(t*1.11 + 1.7)*uMotionParams.z*0.75;
    rel = rotAxis(rel, vec3(1., 0., 0.), rx);
    rel = rotAxis(rel, vec3(0., 0., 1.), rz);
    nm = rotAxis(rotAxis(nm, vec3(1., 0., 0.), rx), vec3(0., 0., 1.), rz);
    at = uMotionPivot + rel + vec3(0., heave, 0.);
  } else {
    // sway (gentle wind-paced pendulum around pivot & axis)
    float t = uTime*uMotionParams.x + uMotionParams.w;
    float a = (sin(t) + 0.35*sin(t*1.73 + 0.9))*uMotionParams.y;
    at = uMotionPivot + rotAxis(rel, uMotionAxis, a);
    nm = rotAxis(nm, uMotionAxis, a);
  }
}
`;

const THING = /* glsl */ `
  vec3 at = solidPos(), nm = solidNormal();
  applyRigidMotion(at, nm);${placeStand("uDrape")}
  float rippleGrad = 0.0;
  p += clothWind(p, aFlex, rippleGrad);
  vP = p;${TURN_STAND}
  if (aFlex > 0.001) vN = clothNormal(vN, rippleGrad);
  vec2 pAB = vec2(palA, palB);
  float pW = palW;`;

const LAND = /* glsl */ `
  vec3 p = solidPos();
  float rippleGrad = 0.0;
  p += clothWind(p, aFlex, rippleGrad);
  vP = p;
  vN = solidNormal();
  if (aFlex > 0.001) vN = clothNormal(vN, rippleGrad);
  vec2 pAB = aPal.xy;
  float pW = ${PALETTE_SHARE};`;

const placeText = (place: Place): string =>
  place === "thing" ? `${STAND}uniform float uDrape;\n` : PALETTES;

function paintedCorners(place: Place, paint: "ramps" | "shares"): string {
  const { declared, told } = TELL[paint];
  const motion = place === "thing" ? RIGID_MOTION : "";
  return /* glsl */ `${HEAD}${PLACE}${PAINT}${placeText(place)}${CLOTH_WIND}${motion}${CLOTH_NORMAL}${declared}
out vec3 vP, vN;
flat out uint vWM;

void main() {${place === "thing" ? readStand(true) + THING : LAND}${told}
  gl_Position = uViewProj*vec4(vP, 1.);
}
`;
}

export function surfaceText(
  place: Place,
  paint: "ramps" | "shares",
  countries: Countries = "given",
): ProgramText {
  return {
    label: `the surfaces of a ${place} by ${paint}, countries ${countries}`,
    vertex: paintedCorners(place, paint),
    fragment: paintedPixels(paint, countries),
  };
}

/** Which parts the surfaces are, in the place of their colors. */
export const partText = (
  place: Place,
  paint: "ramps" | "shares",
): ProgramText => ({
  label: `the parts of a ${place} by ${paint}`,
  vertex: paintedCorners(place, paint),
  fragment: partedPixels(paint),
});

/** Only the depth of a surface. */
export const depthText = (place: Place): ProgramText => ({
  label: `the depth of a ${place}`,
  vertex:
    place === "thing"
      ? /* glsl */ `${HEAD}${PLACE}${placeText(place)}${CLOTH_WIND}${RIGID_MOTION}
void main() {${readStand(false)}
  vec3 at = solidPos(), nm = vec3(0., 1., 0.);
  applyRigidMotion(at, nm);${placeStand("uDrape")}
  float rippleGrad = 0.0;
  p += clothWind(p, aFlex, rippleGrad);
  gl_Position = uViewProj*vec4(p, 1.);
}
`
      : /* glsl */ `${HEAD}${PLACE}${CLOTH_WIND}
void main() {
  vec3 p = solidPos();
  float rippleGrad = 0.0;
  p += clothWind(p, aFlex, rippleGrad);
  gl_Position = uViewProj*vec4(p, 1.);
}
`,
  fragment: NO_PIXELS,
});
