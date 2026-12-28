// The wind that bends marks and sweeps sunlit waves across meadows. It comes from
// the west-northwest and runs over the land in organic traveling gusts.

/** Traveling gust wave: xy = horizontal sway vector, z = scalar crest [0..1] for sunlit wave sheen. */
export const WIND_WAVE = /* glsl */ `
vec3 windWave(vec3 p) {
  const vec2 dir = vec2(0.86, -0.50);
  float along = dot(p.xz, dir);
  vec2 macro = textureLod(uNoise, p.xz*0.0095 - dir*(uTime*0.048), 0.0).rg;
  float crossN = textureLod(uNoise, p.xz*0.024 - dir*(uTime*0.086) + vec2(0.31, 0.17), 0.0).g;
  float warp = (macro.g - 0.5)*7.0;
  float roll = sin((along + warp)*0.25 - uTime*2.05)*0.5 + 0.5;
  float gust = smoothstep(0.22, 0.84, roll*0.56 + macro.r*0.29 + crossN*0.15);
  float flutter = 0.22*sin(uTime*2.5 + p.x*0.92 + p.z*0.72 + macro.r*4.2);
  float push = (gust*1.55 - 0.26) + flutter*(0.42 + 0.58*gust);
  return vec3(dir*push, gust);
}
`;

export const WIND = /* glsl */ `${WIND_WAVE}
vec2 wind(vec3 p) {
  return windWave(p).xy;
}
`;
