// What every part of the sky knows of its hour, and the bare sky, which each of them
// takes some color from.

import { clamp, dot, mix, scale, smooth } from "@gaia/numbers";
import type { Values } from "../gl/program.ts";
import type { Lighting } from "../light/light.ts";
import { VERSION } from "../light/text/index.ts";

export const HOUR = /* glsl */ `${VERSION}
#define sat(x) clamp(x, 0., 1.)
#define TAU 6.2831853
uniform sampler2D uNoise;
uniform vec3 cLow, cMid, cHigh, cVeil, cGlow, cShade, cHalf, cLit, cTop, cAir;
uniform float uGlowK, uLow, uRelief, uSeconds;
// Where each stands, and how strongly it lights the clouds.
uniform vec4 uSunAt, uMoonAt;

float near(vec3 d, vec3 s) {
  return 2.*asin(min(1., .5*length(d - s)));
}

// Once the sun is low its side of the sky holds the gold and the other turns to rose and violet under the coming night.
vec3 bare(float el, float e, float toSun) {
  float n = max(toSun, 0.);
  vec3 c = mix(cLow, mix(cVeil, cShade, .45), .55*uLow*sat(-toSun*1.1 + .1));
  c = mix(c, cMid, smoothstep(-.02, mix(.13, .22, uLow), e));
  c = mix(c, cHigh, smoothstep(.05, mix(.30, .55, uLow), e));
  c = mix(c, mix(cVeil, cGlow, .3 + .35*n), .42*uLow*smoothstep(0., .1, e)*(1. - smoothstep(.1, .34, e)));
  c = mix(c, cGlow, uLow*uGlowK*pow(n, 4.)*(1. - smoothstep(-.02, .36, el)));
  return mix(c, mix(cGlow, vec3(1., .95, .72), .6), .75*uLow*pow(n, 14.)*(1. - smoothstep(0., .24, el)));
}
`;

const value = (color: Parameters<typeof dot>[0]): number =>
  dot(color, [0.3, 0.59, 0.11]);

/** How low the sun stands, by the glow it throws: 0 by day and 1 at dawn, dusk and in the blue hour. */
export const lownessOf = ({ sky }: Lighting): number =>
  clamp((sky.sky.glowK - 0.5) * 8);

/** The values that the text above asks for. */
export function hourValues(lighting: Lighting): Values {
  const { fall, sky: air, moment } = lighting;
  const { sky } = air;
  const [, sun] = fall.sun;
  const [, moon] = fall.moon;
  const shade = mix(sky.shade, sky.half, 0.3);
  const contrast = value(sky.top) - value(shade);
  return {
    cLow: sky.low,
    cMid: sky.mid,
    cHigh: sky.high,
    cVeil: sky.veil,
    cGlow: sky.glow,
    cShade: shade,
    cHalf: mix(sky.half, sky.lit, 0.35),
    cLit: mix(sky.lit, sky.top, 0.45),
    cTop: scale(sky.top, 1.02),
    cAir: air.air,
    uGlowK: sky.glowK,
    uLow: lownessOf(lighting),
    uRelief: clamp(0.28 / Math.max(0.01, contrast), 0.55),
    // Kept small, because a shader's sine loses its way among large numbers.
    uSeconds: moment.seconds % 36_000,
    uSunAt: [...fall.sun, smooth(-0.13, -0.02, sun)],
    uMoonAt: [
      ...fall.moon,
      0.85 * smooth(-0.14, -0.26, sun) * smooth(0, 0.12, moon),
    ],
  };
}
