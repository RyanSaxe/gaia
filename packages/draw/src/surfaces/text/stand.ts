// How a thing is put where it stands, from the eight numbers of its stand. Both parts
// go into the `main` of a vertex shader.

/** The numbers of a stand. */
export const STAND = /* glsl */ `
layout(location = 6) in vec4 aInstPosScale;
layout(location = 7) in vec4 aInstRotPal;
`;

/** Its scale, its turn, its two palettes with the share of the second, and how it leans with the slope under it. */
export const readStand = (isPainted: boolean): string => /* glsl */ `
  float sc = aInstPosScale.w, cy = cos(aInstRotPal.x), sy = sin(aInstRotPal.x);
${isPainted ? COLORS : ""}  float slopeX = 0.0, slopeZ = 0.0;
  if (aInstRotPal.z > 0.5) {
    float sp = floor(aInstRotPal.z + 0.5) - 1.0;
    slopeX = (mod(sp, 1024.0) - 250.0)*0.002;
    slopeZ = (floor(sp/1024.0) - 250.0)*0.002;
  }`;

const COLORS = /* glsl */ `  float palY = floor(aInstRotPal.y + 0.5);
  float palLow = mod(palY, 256.0);
  float palA = mod(palLow, 16.0);
  float palB = floor(palLow/16.0);
  float palW = clamp(floor(palY/256.0)*0.001, 0.0, 1.0);
`;

/** Brings `at` from the thing's own meters to the world's. It leans at its foot and stands upright from the height `drape` on, or leans as a whole. */
export const placeStand = (drape: string): string => /* glsl */ `
  vec3 pRot = vec3(at.x*cy + at.z*sy, at.y, -at.x*sy + at.z*cy)*sc;
  float dW = (${drape} <= 0.0 || ${drape} > 99.0) ? 1.0 : (1.0 - smoothstep(0.0, ${drape}*sc, pRot.y));
  pRot.y += (slopeX*pRot.x + slopeZ*pRot.z)*dW;
  vec3 p = pRot + aInstPosScale.xyz;`;

/** Turns `nm` with it. */
export const TURN_STAND = /* glsl */ `
  vN = vec3(nm.x*cy + nm.z*sy, nm.y, -nm.x*sy + nm.z*cy);`;
