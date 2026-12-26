// The shadows that things throw. Taps on a turning disc give leaf shade a real
// penumbra. 0 is shade and 1 is sun.
//
// The sun moves on, so a new map is made every second or two and the light turns from
// the front map to the next one.

import type { StageName } from "./stage.ts";

/** How many texels of a shadow map lie along the side of one of its span picture, which says where every tap would find the same. */
export const SPAN_TILE = 3;

/** Where the taps of a point begin on their disc. A mark brings its own chance. */
const BEGIN: Readonly<Record<StageName, string>> = {
  vertex: "gStrokeSeed*6.2831853",
  fragment:
    "fract(52.9829189*fract(dot(gl_FragCoord.xy + uFilmAt, vec2(.06711056, .00583715))))*6.283",
};

/** The taps while the light turns. Each mark turns in its own moment, and of the many taps of a surface more and more go to the next map. So it costs hardly more than one map, and nothing jumps. */
const TURNING: Readonly<Record<StageName, string>> = {
  vertex: /* glsl */ `    float w = sat(turn*1.7 - a*.1114), s2 = 0.;
    for (int i = 0; i < TAPS; i++) {
      float r = sqrt((float(i) + .5)/float(TAPS))*uSoft;
      a += 2.39996;
      vec3 o = vec3(cos(a)*r, sin(a)*r, 0.);
      if (w < 1.) s += out_ > .995 ? 1. : texture(uShadow, q + o);
      if (w > 0.) s2 += out2 > .995 ? 1. : texture(uShadowB, q2 + o);
    }
    s = mix(s, s2, w);`,
  fragment: /* glsl */ `    for (int i = 0; i < TAPS; i++) {
      float r = sqrt((float(i) + .5)/float(TAPS))*uSoft;
      a += 2.39996;
      vec3 o = vec3(cos(a)*r, sin(a)*r, 0.);
      s += fract(float(i)*.61803 + a) < turn
        ? (out2 > .995 ? 1. : texture(uShadowB, q2 + o))
        : (out_ > .995 ? 1. : texture(uShadow, q + o));
    }`,
};

export const shadeText = (stage: StageName): string => /* glsl */ `
precision highp sampler2DShadow;
precision highp usampler2DArray;
uniform sampler2DShadow uShadow, uShadowB;
uniform mat4 uShadowM, uShadowMB;
uniform float uTurn;
// 0 without any shade, .5 with that of the clouds only, 1 with all.
uniform float uShadowOn;
// Where the film begins that is drawn on, in a picture that is made of several.
uniform vec2 uFilmAt;
uniform float uBias, uSoft;
uniform usampler2DArray uShadeSpan;
// Its layer that belongs to the front map, below 0 without one.
uniform int uShadeSpanAt;
// Left behind for the air: how far a point lies in the soft rim of a shadow, and how much sunlit ground faces it.
float gEdge = 0., gBounce = 0.;

vec3 castAt(mat4 M, vec3 p, vec3 n) {
  return (M*vec4(p + n*.05 + uSun*(.06 + uBias), 1.)).xyz - vec3(0., 0., .0007);
}

// Beyond .995 a map knows nothing, and only the light of the clouds is left.
float edgeOf(vec3 q) {
  vec3 e = abs(q*2. - 1.);
  return max(e.x, max(e.y, e.z));
}

// 1 or 0 where every tap would find sun or shade, below 0 where they have to be asked.
float plain(vec3 q, int i) {
  if (uShadeSpanAt < 0) return -1.;
  if (edgeOf(q) > .995) return 1.;
  uvec2 s = texelFetch(uShadeSpan, ivec3(ivec2(q.xy*vec2(textureSize(uShadow, 0)))/${SPAN_TILE}, i), 0).rg;
  float z = q.z*65535.;
  return z <= float(s.x) ? 1. : z > float(s.y) ? 0. : -1.;
}

// pl is the light of the clouds there.
float shade(vec3 p, vec3 n, float pl) {
  if (uShadowOn < .25) return 1.;
  if (uShadowOn < .75) return pl;
  float a = ${BEGIN[stage]};
  vec3 q = castAt(uShadowM, p, n);
  float out_ = edgeOf(q), s = 0.;
  vec2 qe = (uShadowM*vec4(p - uEye, 0.)).xy*2.;
  // Shadows fade with the distance from the eye, so that the map of either neighboring square covers every one that is seen.
  float eyeFade = 1. - smoothstep(.52, .66, max(abs(qe.x), abs(qe.y)));
  if (eyeFade <= 0.) return pl;
  float turn = uTurn;
  if (turn > 0.) {
    vec3 q2 = castAt(uShadowMB, p, n);
    float out2 = edgeOf(q2), sure = plain(q, uShadeSpanAt);
    if (sure >= 0. && sure == plain(q2, 1 - uShadeSpanAt)) {
      gEdge = 0.;
      return mix(1., sure, eyeFade)*pl;
    }
${TURNING[stage]}
    s /= float(TAPS);
    gEdge = s*(1. - s)*4.*pl*(1. - uDull)*eyeFade;
    return mix(1., s, eyeFade)*pl;
  }
  if (out_ > .995) return pl;
  float sure = plain(q, uShadeSpanAt);
  if (sure >= 0.) {
    gEdge = 0.;
    return mix(1., sure, eyeFade)*pl;
  }
  for (int i = 0; i < TAPS; i++) {
    float r = sqrt((float(i) + .5)/float(TAPS))*uSoft;
    a += 2.39996;
    s += texture(uShadow, q + vec3(cos(a)*r, sin(a)*r, 0.));
  }
  s /= float(TAPS);
  float k = eyeFade;
  gEdge = s*(1. - s)*4.*pl*(1. - uDull)*k;
  return mix(1., s, k)*pl;
}
`;
