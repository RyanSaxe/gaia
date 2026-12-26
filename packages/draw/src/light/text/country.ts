// The one place where a color is read. Every country has three layers in
// `uPalettes`: its ramps, the same in a dry summer, and where the land has failed.
// The chip mixes two neighboring layers as it reads, so dry land costs no more reads
// than green.

/**
 * How a program learns which countries it paints in. It always sets `gPal` (one
 * country, another, the share of the other) and `gDry`. Where three countries meet it
 * has to look them up in the plan of the land: the strongest two for a mark, up to four
 * for a surface that runs on past them.
 */
export type Countries = "given" | "two" | "four";

const UNIFORMS = /* glsl */ `
uniform sampler3D uPalettes;
uniform float uRows;
uniform sampler2D uDry;
uniform float uDrySpan;
vec3 gPal = vec3(0.);
// 0 green, .5 dry, 1 failed.
float gDry = 0.;

float dryAt(vec2 g) {
  return textureLod(uDry, g/uDrySpan + .5, 0.).r;
}

vec3 countryZ(vec2 q, float k, float invZ) {
  return texture(uPalettes, vec3(q, (3.*k + .5 + 2.*gDry)*invZ)).rgb;
}
`;

/** A plan of the land seen from above: how much of each of up to eight countries lies at a place. */
const PLAN = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uPalMap;
uniform vec4 uPalMapInfo;
`;

const RAMP = /* glsl */ `
vec3 ramp(float row, float t) {
  vec2 q = vec2(mix(.5/64., 63.5/64., sat(t)), (row + .5)/uRows);
  float invZ = 1./float(textureSize(uPalettes, 0).z);
  vec3 c = countryZ(q, gPal.x, invZ);
  return gPal.z > 0. ? mix(c, countryZ(q, gPal.y, invZ), gPal.z) : c;
}
`;

const TWO = /* glsl */ `
void loadPalMap(vec2 xz) {
  vec2 uv = (xz - uPalMapInfo.xy)*uPalMapInfo.z + .5;
  vec4 w0 = textureLod(uPalMap, vec3(uv, 0.), 0.);
  vec4 w1 = uPalMapInfo.w > 1.5 ? textureLod(uPalMap, vec3(uv, 1.), 0.) : vec4(0.);
  float ia = 0., ib = 0., wa = 0., wb = 0.;
  for (int i = 0; i < 8; i++) {
    float w = i < 4 ? w0[i] : w1[i - 4];
    if (w > wa) {
      ib = ia;
      wb = wa;
      ia = float(i);
      wa = w;
    } else if (w > wb) {
      ib = float(i);
      wb = w;
    }
  }
  gPal = vec3(ia, wb > .004 ? ib : ia, wa + wb > 1e-4 ? wb/(wa + wb) : 0.);
}
`;

const FOUR = /* glsl */ `
// The third and the fourth country, the share of the fourth, and that of both.
vec4 gPal2 = vec4(0.);

void setPalWeights(vec4 w0, vec4 w1) {
  float ia = 0., ib = 0., ic = 0., id = 0., wa = 0., wb = 0., wc = 0., wd = 0.;
  for (int i = 0; i < 8; i++) {
    float w = i < 4 ? w0[i] : w1[i - 4];
    if (w > .004) {
      float fi = float(i);
      if (wa <= 0.) {
        ia = fi;
        wa = w;
      } else if (wb <= 0.) {
        ib = fi;
        wb = w;
      } else if (wc <= 0.) {
        ic = fi;
        wc = w;
      } else if (wd <= 0.) {
        id = fi;
        wd = w;
      }
    }
  }
  float s1 = wa + wb, s2 = wc + wd, tot = s1 + s2;
  gPal = vec3(ia, wb > 0. ? ib : ia, s1 > 0. ? wb/s1 : 0.);
  gPal2 = vec4(ic, wd > 0. ? id : ic, s2 > 0. ? wd/s2 : 0., tot > 1e-4 ? s2/tot : 0.);
}

vec3 ramp(float row, float t) {
  vec2 q = vec2(mix(.5/64., 63.5/64., sat(t)), (row + .5)/uRows);
  float invZ = 1./float(textureSize(uPalettes, 0).z);
  vec3 c = countryZ(q, gPal.x, invZ);
  if (gPal.z > 0.) c = mix(c, countryZ(q, gPal.y, invZ), gPal.z);
  if (gPal2.w > .004) {
    vec3 c2 = countryZ(q, gPal2.x, invZ);
    if (gPal2.z > 0.) c2 = mix(c2, countryZ(q, gPal2.y, invZ), gPal2.z);
    c = mix(c, c2, gPal2.w);
  }
  return c;
}
`;

const LOOKED_UP: Readonly<Record<Countries, string>> = {
  given: RAMP,
  two: PLAN + TWO + RAMP,
  four: PLAN + FOUR,
};

export const countryText = (countries: Countries): string =>
  UNIFORMS + LOOKED_UP[countries];
