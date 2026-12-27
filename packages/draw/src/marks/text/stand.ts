// What a vertex shader of marks knows of the thing it belongs to: where that stands
// (`view/stand.ts`), how the ground leans there, and the colors of its cell.

import { RAMPS } from "@gaia/palettes";
import { GONE, type Form } from "./form.ts";

const R_IVY = RAMPS.indexOf("ivy");
const R_MOSS = RAMPS.indexOf("moss");
const R_BLUE = RAMPS.indexOf("blue");

/**
 * Progressive vitality-driven botanical shedding in both lit and cast passes.
 * Discards deciduous leaves top-down in coherent clusters as `gDry` rises (revealing
 * bare gnarled branches and casting skeletal shadows), sheds wildflowers almost
 * completely on barren ground, and breaks grass into patchy sedge tufts.
 * Never sheds climbing ivy/moss or rigid architectural/wood/stone marks (`flex == 0`).
 */
export const vitalityShedding = ({
  row,
  flex,
  seed,
  boxMinY,
  boxSizeY,
  isBlade = false,
}: {
  readonly row: string;
  readonly flex: string;
  readonly seed: string;
  readonly boxMinY: string;
  readonly boxSizeY: string;
  readonly isBlade?: boolean | undefined;
}): string => /* glsl */ `
  float vitalScale = 1.0;
  if (${flex} > 0.0 && gDry > 0.08) {
    int vRow = int(${row} + 0.5);
    bool isLivingMoss = (vRow == ${R_IVY} || (vRow == ${R_MOSS} && uOwn < 0.4));
    if (!isLivingMoss && uThru > 0.05) {
      bool isBloom = uThru < 0.20;
      bool isEvergreen = vRow == ${R_BLUE};
      float clumpN = textureLod(uNoise, p0.xz*0.17 + vec2(p0.y*0.11, 0.37), 0.0).r;
      float hNorm = clamp((pRot.y - ${boxMinY})/max(${boxSizeY}, 0.5), 0.0, 1.0);
      float minKeep = isBloom ? 0.04 : (isEvergreen ? 0.56 : 0.16);
      float shedEnd = isBloom ? 0.84 : 0.96;
      float keepShare = mix(1.0, minKeep, smoothstep(0.08, shedEnd, gDry));
      float shedRank = mix(${seed}, clumpN, 0.46) + (isBloom ? 0.0 : hNorm*0.20*gDry);
      if (shedRank > keepShare) ${GONE}
      float vKeep = smoothstep(keepShare, max(keepShare - 0.11, 0.0), shedRank);
      vitalScale = mix(0.62, 1.0, vKeep)*mix(1.0, isBloom ? 0.80 : 0.86, gDry);
    }${
      isBlade
        ? `
    else if (gDry > 0.18) {
      float patchN = textureLod(uNoise, p0.xz*0.14 + vec2(0.13, 0.71), 0.0).r;
      float keepGrass = mix(1.0, 0.32, smoothstep(0.18, 0.98, gDry));
      float gRank = mix(${seed}, patchN, 0.60);
      if (gRank > keepGrass) ${GONE}
      hW *= mix(1.0, 0.66, smoothstep(0.22, 1.0, gDry));
      vitalScale = mix(0.68, 1.0, smoothstep(keepGrass, max(keepGrass - 0.10, 0.0), gRank));
    }`
        : ""
    }
  }`;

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
