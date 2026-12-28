// How a corner of a surface is read. Most lie in the box of their list, in steps of
// two bytes. Those of tiles and water are floats, for which the box is the world.

/**
 * Where a vertex array gives its numbers to a corner. A thing has the numbers of its stand at 6 and 7. In a list of
 * corners each of them begins at a multiple of four bytes. Of any other the browser makes a second list on some chips,
 * as large as the first. So single bytes come four at a time, and the shader takes them apart.
 */
export const AT = {
  place: 0,
  way: 1,
  paint: 2,
  flex: 3,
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
// Four bytes from -1 to 1. Packed, only the last two are the way it looks. In a tile the first three are, and the last one is its ramp.
layout(location = ${AT.way}) in vec4 aWay;
// Four bytes from 0 to 1: its ramp, its tone, how open it lies and its mix. In a tile both of the first are its tone.
layout(location = ${AT.paint}) in vec4 aPaint;

bool isPacked() {
  return aFit2.y > .5;
}

float solidRow() {
  return isPacked() ? aPaint.x*255. : aWay.w*127.;
}

float solidTone() {
  if (isPacked()) return aFit2.x + aPaint.y*aFit2.w;
  uvec2 half2 = uvec2(aPaint.xy*255. + .5);
  return aFit2.x + unpackHalf2x16(half2.x | (half2.y << 8u)).x*aFit2.w;
}

vec3 solidNormal() {
  if (!isPacked()) return aWay.xyz;
  vec3 n = vec3(aWay.z, 1. - abs(aWay.z) - abs(aWay.w), aWay.w);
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
