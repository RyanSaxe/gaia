// The bare sky with the sun, the moon and the stars.

import { type Vec3, TAU, cross, smooth } from "@gaia/numbers";
import { sunAt } from "@gaia/sky";
import type { ProgramText, Values } from "../gl/program.ts";
import type { Lighting } from "../light/light.ts";
import { VERSION } from "../light/text/index.ts";
import { HOUR } from "./hour.ts";

const VERTEX = /* glsl */ `${VERSION}
// The ways through the picture: for a step to the right, for one up, and through its middle.
uniform vec3 uRays[3];
out vec3 vD;
void main() {
  vec2 p = vec2((gl_VertexID & 1)*4 - 1, (gl_VertexID >> 1)*4 - 1);
  vD = uRays[0]*p.x + uRays[1]*p.y + uRays[2];
  gl_Position = vec4(p, .999999, 1.);
}
`;

const FRAGMENT = /* glsl */ `${HOUR}
in vec3 vD;
out vec4 o;
uniform float uStars;
// Turns the sky to where its stars stand still.
uniform vec3 uWheel[3];
uniform vec3 cSun, cMoon;

vec3 h3(vec2 p) {
  vec3 q = fract(vec3(p.xyx)*vec3(.1031, .1030, .0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yzz)*q.zyx);
}

// One star a cell, in rows round the pole. They come out one by one as uStars climbs from 0 to 1, the brightest first.
vec3 stars(vec3 s, float rows, float often, float size, float early) {
  float lat = asin(clamp(s.y, -1., 1.))*rows, row = floor(lat), c = cos((row + .5)/rows);
  float n = max(1., floor(TAU*c*rows)), x = (atan(s.z, s.x)/TAU + .5)*n;
  vec2 cell = vec2(floor(x), row);
  vec3 h = h3(cell + rows*7.1), k = h3(cell + rows*3.7 + 91.);
  if (h.z > often) return vec3(0.);
  vec2 d = vec2((fract(x) - .25 - .5*h.x)*TAU*c/n, (fract(lat) - .25 - .5*h.y)/rows);
  float r = size*(.55 + .9*k.x*k.x), l = length(d)/r;
  float isOut = smoothstep(early + .55*k.y, early + .55*k.y + .10, uStars);
  float shine = .82 + .18*sin(uSeconds*(1.3 + 2.2*k.x) + k.y*40.);
  return (exp(-l*l) + .16*exp(-l*.9))*isOut*shine*(.45 + .55*k.x)
    *mix(vec3(.80, .90, 1.), vec3(1., .90, .74), step(.82, k.z));
}

vec3 starry(vec3 d, float el) {
  vec3 s = d.x*uWheel[0] + d.y*uWheel[1] + d.z*uWheel[2];
  float up = smoothstep(.02, .30, el), band = dot(s, normalize(vec3(.42, .36, .83)));
  vec4 m = texture(uNoise, s.xy*.21 + s.z*.13), m2 = texture(uNoise, s.zx*.63 + .4);
  float milk = exp(-band*band*22.)*smoothstep(.38, .72, m.r*.40 + m2.g*.60)
    *(1. - .7*smoothstep(.5, .62, m2.b)*exp(-band*band*160.));
  return mix(vec3(.03, .05, .09), vec3(.09, .09, .12), m2.r)*milk*up*uStars*uStars
    + (stars(s, 26., .52, .00105, .30)*.75 + stars(s, 11., .40, .0017, .12)
      + stars(s, 4.3, .36, .0027, .0)*1.15)*up;
}

vec3 moonlit(vec3 c, vec3 d) {
  float b = near(d, uMoonAt.xyz), q = .0225;
  if (b >= 1.2) return c;
  vec3 right = normalize(cross(vec3(0., 1., 0.), uMoonAt.xyz)), top = cross(uMoonAt.xyz, right);
  vec2 f = vec2(dot(d, right), dot(d, top))/q;
  float seas = texture(uNoise, f*.13 + .62).r*.65 + texture(uNoise, f*.31 + .2).g*.35;
  float pale = mix(.40, 1., smoothstep(.0, .45, uMoonAt.w));
  c = mix(c, cMoon, (.24*exp(-b*5.) + .46*exp(-b*22.))*uMoonAt.w);
  return mix(c, mix(c, cMoon*1.04, pale)*(1. - .13*smoothstep(.47, .60, seas)*pale),
    smoothstep(q*1.03, q*.94, b)*smoothstep(-.03, .03, uMoonAt.y));
}

void main() {
  vec3 d = normalize(vD);
  float el = asin(clamp(d.y, -1., 1.));
  vec2 way = normalize(d.xz + 1e-6), plan = d.xz/(1. + max(d.y, 0.));
  float toSun = dot(way, normalize(uSunAt.xz));
  float e = el + (texture(uNoise, plan*.23 + .31).r - .5)*.085;
  vec3 c = bare(el, e, toSun);
  // Delicate high-altitude cirrus silk wisps drifting across the sky dome.
  if (el > .02) {
    vec2 cUv = plan*.16 - vec2(.0024, -.0014)*uSeconds;
    float w1 = texture(uNoise, cUv).r;
    float w2 = texture(uNoise, cUv*vec2(2.6, 1.25) + vec2(w1*.32, .27)).g;
    float cirrus = smoothstep(.56, .84, w1*.52 + w2*.48)*smoothstep(.02, .18, el)*(1. - smoothstep(.56, .95, el));
    vec3 cTint = mix(mix(cVeil, cTop, .55), mix(cGlow, vec3(1., .88, .70), .48), uLow);
    cTint = mix(cTint, cMoon*.58, smoothstep(.15, .65, uStars));
    c = mix(c, cTint, cirrus*mix(.22, .36, uLow)*(1. - .52*smoothstep(.2, .8, uStars)));
  }
  if (uStars > .01 && el > .0) c += starry(d, el);
  // The sun and the moon, painted: a disc with an edge drawn by hand and a wide quiet glow.
  float a = near(d, uSunAt.xyz);
  float r = .0235*(1. + .32*uLow)*(1. + .05*(texture(uNoise, plan*2.1).g - .5));
  float glow = (.30 + .26*uLow)*exp(-a*(8. - 3.6*uLow)) + .42*exp(-a*30.);
  float there = smoothstep(-.12, .0, uSunAt.y);
  c = moonlit(mix(c, cGlow, sat(glow*.9)*there), d);
  float edge = max(a - r, 0.);
  c = mix(c, cSun, (.62*exp(-edge*95.) + .22*exp(-edge*24.))*there);
  c = mix(c, mix(cSun, vec3(1., .985, .90), .75*smoothstep(r*1.1, r*.25, a)), smoothstep(r*1.10, r*.90, a));
  // Under the horizon lies plain mist.
  o = vec4(mix(c, mix(cAir, cLow, .45), smoothstep(-.045, -.075, el)), 1.);
}
`;

export const DOME: ProgramText = {
  label: "the bare sky",
  vertex: VERTEX,
  fragment: FRAGMENT,
};

const SOUTH = sunAt(13);
/** How far the pole stands from straight above, at 43 degrees north. */
const TILT = Math.PI / 2 - (43 * Math.PI) / 180;
const FLAT = Math.hypot(SOUTH[0], SOUTH[2]);
const POLE: Vec3 = [
  (-SOUTH[0] / FLAT) * Math.sin(TILT),
  Math.cos(TILT),
  (-SOUTH[2] / FLAT) * Math.sin(TILT),
];

/** The stars turn round the pole once a day. Column by column. */
function wheelAt(clock: number): number[] {
  const x: Vec3 = [SOUTH[2] / FLAT, 0, -SOUTH[0] / FLAT];
  const y = cross(POLE, x);
  const a = (clock / 24) * TAU;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return ([0, 1, 2] as const).flatMap((k) => [
    x[k] * c + y[k] * s,
    POLE[k],
    y[k] * c - x[k] * s,
  ]);
}

/** The ways through a picture whose `matrix` brings the world into it, turned as the eye is. */
function raysOf(matrix: Float32Array): number[] {
  const row = (k: number): Vec3 => [
    matrix[k] as number,
    matrix[k + 4] as number,
    matrix[k + 8] as number,
  ];
  // Toward its right edge a way fulfills x = w and y = 0, and so on: each is square to two of the rows.
  const [x, y, w] = [row(0), row(1), row(3)];
  const [right, up, ahead] = [cross(y, w), cross(w, x), cross(x, y)];
  const all = x[0] * right[0] + x[1] * right[1] + x[2] * right[2];
  return [...right, ...up, ...ahead].map((v) => v / all);
}

export function domeValues(
  matrix: Float32Array,
  { fall, moment, stars }: Lighting,
): Values {
  const high = smooth(0.05, 0.4, fall.sun[1]);
  return {
    uRays: raysOf(matrix),
    uStars: stars,
    uWheel: wheelAt(moment.clock),
    cSun: [1, 0.84 + 0.14 * high, 0.52 + 0.36 * high],
    cMoon: [1, 0.985, 0.9],
  };
}
