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

const THING = /* glsl */ `
  vec3 at = solidPos(), nm = solidNormal();${placeStand("uDrape")}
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
  return /* glsl */ `${HEAD}${PLACE}${PAINT}${placeText(place)}${CLOTH_WIND}${CLOTH_NORMAL}${declared}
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
      ? /* glsl */ `${HEAD}${PLACE}${placeText(place)}${CLOTH_WIND}
void main() {${readStand(false)}
  vec3 at = solidPos();${placeStand("uDrape")}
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
