// The programs that draw a surface: of a thing, which has stands, and of the land,
// which lies in the world's own meters.

import type { ProgramText } from "../../gl/program.ts";
import { VERSION } from "../../light/text/index.ts";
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

const THING = /* glsl */ `
  vec3 at = solidPos(), nm = solidNormal();${placeStand("uDrape")}
  vP = p;${TURN_STAND}
  vec2 pAB = vec2(palA, palB);
  float pW = palW;`;

const LAND = /* glsl */ `
  vP = solidPos();
  vN = solidNormal();
  vec2 pAB = aPal.xy;
  float pW = ${PALETTE_SHARE};`;

const placeText = (place: Place): string =>
  place === "thing" ? `${STAND}uniform float uDrape;\n` : PALETTES;

function paintedCorners(place: Place, paint: "ramps" | "shares"): string {
  const { declared, told } = TELL[paint];
  return /* glsl */ `${HEAD}${PLACE}${PAINT}${placeText(place)}${declared}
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
      ? /* glsl */ `${HEAD}${PLACE}${placeText(place)}
void main() {${readStand(false)}
  vec3 at = solidPos();${placeStand("uDrape")}
  gl_Position = uViewProj*vec4(p, 1.);
}
`
      : /* glsl */ `${HEAD}${PLACE}
void main() {
  gl_Position = uViewProj*vec4(solidPos(), 1.);
}
`,
  fragment: NO_PIXELS,
});
