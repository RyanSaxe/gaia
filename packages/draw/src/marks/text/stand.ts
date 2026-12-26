// What a vertex shader of marks knows of the thing it belongs to: where that stands
// (`view/stand.ts`), how the ground leans there, and the colors of its cell.

import { GONE, type Form } from "./form.ts";

/** The turn of the thing, and the slope it leans with (`packSlope`). */
export const STANDING = /* glsl */ `
  float scInst = aInstPosScale.w;
  float cy = cos(aInstRotPal.x), sy = sin(aInstRotPal.x);
  float slopeX = 0.0, slopeZ = 0.0;
  if (aInstRotPal.z > 0.5) {
    float sp = floor(aInstRotPal.z + 0.5) - 1.0;
    slopeX = (mod(sp, 1024.0) - 250.0)*0.002;
    slopeZ = (floor(sp/1024.0) - 250.0)*0.002;
  }`;

/** How much of the slope is left at a height, for a thing that leans up to `drape` only. */
export const leaningAt = (drape: string, height: string): string =>
  `(${drape} <= 0.0 || ${drape} > 99.0) ? 1.0 : (1.0 - smoothstep(0.0, ${drape}*scInst, ${height}))`;

/** The palettes of a cell, whose shares are told at its corners. */
export const COUNTRY_OF_CELL = /* glsl */ `
      vec2 cu = clamp((p0.xz - cellBox.xy)*abs(cellBox.zw), 0.0, 1.0);
      float cw = mix(mix(cellShares.x, cellShares.y, cu.x), mix(cellShares.z, cellShares.w, cu.x), cu.y);
      gPal = vec3(cell.x, cell.y, cw);`;

/** Shadows are cast from far off, where nothing depends on how near a person is. */
export const distanceOf = (form: Form): string =>
  form === "cast" ? "180.0" : "length(uEye - p)";
export const towardEye = (form: Form): string =>
  form === "cast" ? "uSun" : "(uEye - p)/max(d, 1e-5)";

/** The sun falls through the holes of a crown. */
export const HOLES = /* glsl */ `
  if (leafHole(p0, uGap)) ${GONE}`;

/** A twig, and what sits on it, goes when it is thinner than half a pixel. */
export const twigged = (stem: string): string => /* glsl */ `
  float stemVis = 1.0;
  if (${stem} > 0.0) {
    float stemPx = ${stem}*scInst*uPx/max(d, 1e-5);
    stemVis = smoothstep(0.35, 0.65, stemPx);
    if (stemVis <= 0.01) ${GONE}
  }`;

/** A mark right before the eye fades away. A soft one does so by its paint and not by its size. */
export const fading = (form: Form, isSoft: boolean): string =>
  form === "cast"
    ? ""
    : `
  ${isSoft ? "" : "float "}vF = uNear > 0. ? smoothstep(uNear*.45, uNear, d) : 1.;`;
export const faded = (form: Form, isSoft: boolean): string =>
  form === "cast" || isSoft ? "" : "*vF";
