// How a corner of a surface is read. Most lie in the box of their list, in steps of
// two bytes. Those of tiles and water are floats, for which the box is the world.

/** Where a vertex array gives its numbers to a corner. A thing has the numbers of its stand at 6 and 7. */
export const AT = {
  place: 0,
  way: 1,
  row: 2,
  open: 3,
  tone: 4,
  mix: 5,
  palettes: 6,
  stand: 6,
  turn: 7,
  flow: 8,
  bank: 9,
  share: 10,
  fit: 11,
  range: 12,
} as const;

/** The most styles that one draw can hold. */
export const STYLES = 8;

export const PLACE = /* glsl */ `
layout(location = ${AT.place}) in vec3 aPos;
// The box: its least corner and its step.
layout(location = ${AT.fit}) in vec4 aFit;
// The least tone, 1 if the corner is packed, the step of its height as a share of the others, and the span of the tones.
layout(location = ${AT.range}) in vec4 aFit2;

vec3 solidPos() {
  return aFit.xyz + aPos*aFit.w*vec3(1., aFit2.y < .5 ? 1. : aFit2.z, 1.);
}
`;

export const PAINT = /* glsl */ `
layout(location = ${AT.way}) in vec3 aNorm;
layout(location = ${AT.row}) in float aRow;
layout(location = ${AT.open}) in float aAo;
layout(location = ${AT.tone}) in float aTone;
layout(location = ${AT.mix}) in float aMix;

float solidTone() {
  return aFit2.x + aTone*aFit2.w;
}

vec3 solidNormal() {
  if (aFit2.y < .5) return aNorm;
  vec3 n = vec3(aNorm.x, 1. - abs(aNorm.x) - abs(aNorm.y), aNorm.y);
  float k = max(-n.y, 0.);
  n.x -= n.x >= 0. ? k : -k;
  n.z -= n.z >= 0. ? k : -k;
  return normalize(n);
}
`;

/** The two palettes of a corner in the world's own meters and the share of the second. A draw that has only one mix gives it to all corners. */
export const PALETTES = /* glsl */ `
layout(location = ${AT.palettes}) in vec3 aPal;
`;
export const PALETTE_SHARE = "aPal.z*(aFit2.y < .5 ? 1. : 1./255.)";

/** Of the styles of a draw, each with the grain of the paper, how rough it is, its second ramp and its first corner. */
export const STYLE = /* glsl */ `
uniform vec4 uStyle[${STYLES}];
`;

/** 0 where a draw has one style, and else one more than the number of the corner's. */
export const STYLE_AT = /* glsl */ `
uniform int uStyles;

uint solidStyleIdx() {
  uint k = 0u;
  for (int i = 0; i < uStyles; i++) if (float(gl_VertexID) >= uStyle[i].w) k = uint(i + 1);
  return k;
}
`;
