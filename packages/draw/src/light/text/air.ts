// The last word on every color: light thrown back by a sunlit lawn, the warm rim of
// dappled shade, lamplight, then the air. Mist lies low, begins a good way off and turns
// to gold toward the sun, so each row of trees parts from the one behind it.

import type { StageName } from "./stage.ts";

/** The distance to the eye and the way from it. A mark has them already. */
const FROM_EYE: Readonly<Record<StageName, string>> = {
  vertex: /* glsl */ `  float d = gEyeD;
  vec3 E = gEyeE;`,
  fragment: /* glsl */ `  vec3 E = p - uEye;
  float d = length(E);
  E /= d;`,
};

export const airText = (stage: StageName): string => /* glsl */ `
uniform vec3 uAir, uVeil, uSkyLow, uSkyMid, uSkyHigh, uGlowAt;
uniform float uAirK, uAirTop;
uniform highp sampler2D uLamps;
uniform vec2 uLampPlan;

// One hue never fills a shape: the mix slides between blue and yellow as the hand moves over it.
vec3 stray(vec3 c, vec3 p) {
  vec2 q = p.xz*.11 + p.y*vec2(.083, .121);
  float h = (texture(uNoise, q).r - .5) + (texture(uNoise, q*3.7 + .31).g - .5)*.8;
  return c + h*vec3(.058, .012, -.058)*(.35 + c.g)*(.25 + sat((c.g - c.r)*5.));
}

// The color of light through leaves and off lawns.
vec3 beam() {
  return uBeam.g > 0. ? uBeam : vec3(1.);
}

// Lamplight is strongest close by and weaker above the lamp, so it falls on the ground and not on the roof.
float beyond(vec3 p, vec4 lamp) {
  if (lamp.w <= 0.) return 1.;
  float h = hash(lamp.xz + vec2(lamp.y*3.17, lamp.y*7.43));
  float flicker = 1. + .06*sin(uTime*5.8 + h*17.3) + .035*sin(uTime*11.3 + h*31.7);
  vec3 o = p - lamp.xyz;
  o.y *= o.y > 0. ? 1.7 : 1.;
  // Keep outer reach inside lamp.w so pools never clip across uLamps grid squares.
  float reach = lamp.w*(.4525 + .5*flicker);
  return 1. - sat(smoothstep(0., 1., 1. - length(o)/reach)*flicker);
}

// uLamps is a plan of the land, uLampPlan.x squares of uLampPlan.y meters each way, that names up to four lamps whose light reaches a square. Under the plan lie the lamps themselves (x, y, z, reach). By day uLampPlan.x is 0.
float unlit(vec3 p) {
  int n = int(uLampPlan.x);
  if (n == 0) return 1.;
  ivec2 at = ivec2(floor(p.xz/uLampPlan.y + .5*uLampPlan.x));
  if (min(at.x, at.y) < 0 || max(at.x, at.y) >= n) return 1.;
  vec4 names = texelFetch(uLamps, at, 0);
  float dark = 1.;
  for (int i = 0; i < 4; i++) {
    int k = int(names[i]) - 1;
    if (k < 0) break;
    dark *= beyond(p, texelFetch(uLamps, ivec2(k%n, n + k/n), 0));
  }
  return dark;
}

vec3 lamplit(vec3 c, vec3 p) {
  float dark = unlit(p);
  if (dark >= 1.) return c;
  float night = sat((.62 - beam().g)*2.4), l = dot(c, vec3(.3, .59, .11));
  // The hour's blue is taken out first, so a lamp shows a thing in its own color, and a leaf stays green.
  vec3 own = c/mix(vec3(1.), vec3(.52, .65, .92), night);
  float o = dot(own, vec3(.3, .59, .11));
  float leaf = sat((own.g - own.r)*6.);
  vec3 warm = mix(own, vec3(o), mix(.4, .15, leaf))
    *mix(vec3(1.52, 1.02, .55), vec3(1.30, 1.07, .60), leaf) + vec3(.05, .02, 0.);
  warm /= 1. + max(0., o - .5)*1.1;
  return mix(c, warm, (1. - dark)*mix(.36, .74, night)*(1. - smoothstep(.45, .75, l)));
}

vec3 airy(vec3 c, vec3 p) {
  c = stray(c, p);
  float l = dot(c, vec3(.3, .59, .11)), warm = sat((c.r - c.g)*7. + .75);
  c += vec3(.20, .13, .03)*beam()*gBounce*warm*smoothstep(.75, .35, l)*(.3 + l);
  c += vec3(.085, .035, -.035)*beam()*gEdge*(.25 + l);
  c = lamplit(c, p);
${FROM_EYE[stage]}
  float far = min(max(d - 42., 0.), 62.), k = 1. - exp(-max(d - 120., 0.)*.00034
    - far*(1. + far*.012)*uAirK*(.9*exp(-max(p.y, 0.)/uAirTop) + .8*exp(-max(p.y, 0.)/5.)));
  // Lit ground at one's feet is richer than the land beyond, and far land loses its yellow first, then its form.
  c *= mix(vec3(1.), vec3(.86, .92, .85), smoothstep(26., 4., d)*smoothstep(.16, .42, l));
  c *= mix(vec3(1.), vec3(.76, .93, 1.12), smoothstep(70., 420., d));
  vec3 a = mix(uAir*vec3(.80, .92, .94), uAir*1.12, sat(k*1.5));
  a = mix(a, (uVeil.g > 0. ? uVeil : vec3(0.812, 0.902, 0.886))*vec3(.70, .85, .96),
    smoothstep(300., 2600., d)*.8);
  // From dusk on the land melts into its own horizon.
  a = mix(a, uSkyLow, .5*step(.001, uSkyLow.g)*sat((1. - beam().b)*1.5)*smoothstep(40., 260., d));
  vec4 G = uGlow.a > 0. ? uGlow : vec4(vec3(0.839, 0.902, 0.722), 0.30);
  vec3 toGlow = normalize((dot(uGlowAt, uGlowAt) > 0. ? uGlowAt : uSun)*vec3(1., .45, 1.));
  float sunScatter = pow(max(dot(E, toGlow), 0.), 3.);
  a = mix(a, G.rgb, sat(G.a*sunScatter*(1. + .28*evening())));
  return mix(c, a, sat(k)*.92);
}
`;
