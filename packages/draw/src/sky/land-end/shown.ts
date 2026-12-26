// How the form of land's end is lit and colored for an hour.

import { smooth } from "@gaia/numbers";
import { type Ramp, colorIn } from "@gaia/palettes";
import type { ProgramText, Values } from "../../gl/program.ts";
import type { Lighting } from "../../light/light.ts";
import { VERSION } from "../../light/text/index.ts";
import { HOUR, lownessOf } from "../hour.ts";

/** The lowest and the highest row of the pictures, in radians of sky. */
export const SPAN = [-0.08, 0.345] as const;

/** The pigments, each a ramp and a place on it. The shader takes them by these names. */
const PIGMENTS = {
  snowShade: ["sky", 0.34],
  snowLit: ["sky", 0.84],
  snowFull: ["white", 1],
  snowTurn: ["sky", 0.74],
  rockShade: ["sky", 0.1],
  rockLit: ["sky", 0.36],
  rockFull: ["stone", 0.62],
  violet: ["violet", 0.42],
  pastureShade: ["blue", 0.44],
  pastureBlue: ["sky", 0.22],
  pastureLit: ["moss", 0.74],
  woodShade: ["woods", 0.2],
  woodLit: ["woods", 0.8],
  woodBlue: ["blue", 0.36],
  grassShade: ["lawn", 0.42],
  grassLit: ["lawn", 0.9],
} as const satisfies Readonly<Record<string, readonly [Ramp, number]>>;

/** So many strips lie side by side round the horizon. */
const STRIPS = 96;
export const CORNERS = STRIPS * 6;

const VERTEX = /* glsl */ `${VERSION}
uniform mat4 uSee;
uniform vec2 uSpan;
out vec2 vQ;
void main() {
  int cell = gl_VertexID/6, k = gl_VertexID%6;
  vec2 g = vec2(float(cell) + (k == 1 || k == 2 || k == 4 ? 1. : 0.), k == 2 || k == 4 || k == 5 ? 1. : 0.);
  float az = g.x/${STRIPS}.*6.2831853, el = mix(uSpan.x, uSpan.y, g.y);
  vQ = vec2(g.x/${STRIPS}., g.y);
  vec4 c = uSee*vec4(cos(az)*cos(el), sin(el), sin(az)*cos(el), 1.);
  gl_Position = vec4(c.xy, c.w*.99999, c.w);
}
`;

const FRAGMENT = /* glsl */ `${HOUR}
in vec2 vQ;
out vec4 o;
uniform sampler2D uLean, uWhat, uFar;
uniform vec2 uSpan;
uniform vec3 uLight, ${Object.keys(PIGMENTS).join(", ")};
// How far a low sun stains what it lights.
uniform float uGold;

vec3 hazed(vec3 c, float el, float toSun) {
  return mix(c, mix(cLow, cGlow, .4*max(toSun, 0.)), .66*smoothstep(.15, -.01, el));
}

vec3 painted(float v) {
  vec3 k = mix(mix(cShade, cHalf, .58), cHalf, smoothstep(.16, .46, v));
  k = mix(k, cLit, smoothstep(.42, .64, v));
  return mix(k, cTop, smoothstep(.58, .86, v));
}

void main() {
  vec4 A = textureLod(uLean, vQ, 0.), C = textureLod(uFar, vQ, 0.);
  float cover = A.w, el = mix(uSpan.x, uSpan.y, vQ.y), az = vQ.x*TAU, below = smoothstep(-.045, -.075, el);
  if (cover < .004 && C.z < .004 && below <= 0.) {
    o = vec4(0.);
    return;
  }
  vec4 B = textureLod(uWhat, vQ, 0.);
  vec2 way = vec2(cos(az), sin(az));
  vec3 n = vec3((A.x - .5)*2., 0., (A.y - .5)*2.);
  n.y = sqrt(max(.05, 1. - dot(n.xz, n.xz)));
  float t = C.y*26., stroke = A.z - .5, hill = smoothstep(8.6, 7.2, t), toSun = dot(way, normalize(uSunAt.xz));
  float sunny = dot(n, uLight), rolling = dot(normalize(vec3(n.x*2.2, n.y, n.z*2.2)), uLight);
  float open = mix(.8, B.x, hill);
  float lit = smoothstep(.34, .50, sunny), full = smoothstep(.52, .90, sunny), day = smoothstep(.20, .86, rolling)*open;
  // Under a low sun no slope faces it squarely, so the scale is stretched with it.
  float wideOpen = smoothstep(.62, .12, uLight.y);
  lit = mix(lit, smoothstep(.10, .42, sunny), wideOpen);
  full = mix(full, smoothstep(.42, .80, sunny), wideOpen);
  day = mix(day, smoothstep(.02, .70, rolling)*open, wideOpen);
  vec3 snow = mix(snowShade, mix(snowLit, snowFull, full), lit);
  snow = mix(snow, snowTurn, .35*smoothstep(.30, .0, abs(lit - .5)));
  vec3 rock = mix(rockShade, mix(rockLit, rockFull, .25 + .30*full), lit);
  rock = mix(rock, violet, .16*(1. - lit));
  vec3 c = mix(rock*(1. + stroke), snow*(1. + stroke*.12), B.x*(1. - hill));
  // The open sky models the shaded side, or a mountain before the sun would be one flat shape.
  c *= 1. + (1. - lit)*.80*(dot(n, normalize(vec3(-uLight.x, .7, -uLight.z))) - .68);
  // With the sun at our backs nothing would have a shaded side, so light from one hand models it.
  c *= 1. + lit*mix(.40, .85, B.x)*smoothstep(.2, .85, -dot(way, normalize(uLight.xz)))
    *(dot(n, normalize(vec3(-way.y, .75, way.x))) - .62);
  vec3 pasture = mix(mix(pastureShade, pastureBlue, .45), pastureLit, lit*.85);
  vec3 grass = mix(grassShade, grassLit, sat(day*.82 + .12 + stroke));
  c = mix(c, mix(pasture, grass, hill), B.y);
  vec3 trees = mix(woodShade, woodLit, sat(.15 + .56*day + stroke));
  trees = mix(trees, woodBlue, .45*(1. - day));
  c = mix(c, trees, B.z);
  c = mix(c, mix(cLow, cMid, .4), B.w*hill);
  // A low sun lays its own color on whatever faces it and leaves the rest to the violet of the sky.
  c = mix(c, mix(cGlow, cTop, .35), uGold*mix(lit*full, day*(1. - .4*B.z), hill));
  c = mix(c, violet, uGold*1.1*(1. - hill)*(1. - lit)*smoothstep(.05, .2, el));
  vec3 air = mix(cAir*1.1, mix(cLow, cMid, .3), smoothstep(2., 9., t));
  air = mix(air, bare(el, el, toSun), smoothstep(14., 24., t)*.35*smoothstep(.02, .0, el - .12));
  air = mix(air, cShade*.97, B.w*(1. - hill));
  // Shaded slopes keep the blue of the sky.
  air = mix(air, mix(cShade, air, .35), .5*(1. - lit)*smoothstep(6., 9., t)*(1. - hill)*smoothstep(.03, .14, el));
  air = mix(air, cGlow, uLow*.35*pow(max(toSun, 0.), 3.));
  c = mix(c, air, C.x);
  // Its foot lies in the haze that the far sea before it fades to.
  c = mix(c, cLow, .62*exp(-max(el, 0.)*90.));
  float w = sat(C.z*(1. + .25*(textureLod(uNoise, vec2(vQ.x*9. + uSeconds*.0006, vQ.y*.6), 0.).g - .5)));
  vec3 mist = mix(hazed(painted(mix(.6, C.w, uRelief)), el, toSun), air, .16*cover);
  vec3 all = mist*w + c*cover*(1. - w);
  float a = 1. - (1. - cover)*(1. - w);
  o = vec4(mix(all, mix(cAir, cLow, .45), below), mix(a, 1., below));
}
`;

export const SHOWN: ProgramText = {
  label: "land's end",
  vertex: VERTEX,
  fragment: FRAGMENT,
};

export const shownValues = (lighting: Lighting): Values => ({
  uSpan: SPAN,
  uLight: lighting.fall.from,
  uGold:
    0.36 *
    lownessOf(lighting) *
    Math.max(0.25, smooth(-0.13, -0.02, lighting.fall.sun[1])),
  ...Object.fromEntries(
    Object.entries(PIGMENTS).map(([name, [ramp, tone]]) => [
      name,
      colorIn(lighting.ramps, ramp, tone),
    ]),
  ),
});
