// The wind that bends marks. It comes from the west and runs over the land in gusts.

export const WIND = /* glsl */ `
vec2 wind(vec3 p) {
  float g = texture(uNoise, p.xz*.012 - uTime*vec2(0.0320, -0.0186)).r;
  return vec2(.86, -.5)*(g*1.4 - .35 + .25*sin(uTime*2.1 + p.x*.9 + p.z*.7));
}
`;
