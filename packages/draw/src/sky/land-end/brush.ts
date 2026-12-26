// The brushwork of land's end: seeded noise that closes on itself all the way round the
// horizon. `q` is a place in the sky, its way round from 0 to 1 and its height in
// radians, and `per` is how many cells of noise go all the way round.

export const BRUSH = /* glsl */ `
#define sat(x) clamp(x, 0., 1.)
#define TAU 6.2831853

float h1(ivec2 p) {
  uvec2 q = uvec2(p)*uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y)*1597334673u;
  n ^= n >> 15;
  n *= 2246822519u;
  return float(n ^ (n >> 13))*(1./4294967295.);
}

vec2 h2(ivec2 p) {
  return vec2(h1(p), h1(p + ivec2(4177, 9151)));
}

int wrapped(int x, int per) {
  int m = x%per;
  return m < 0 ? m + per : m;
}

float vn(vec2 p, int per) {
  vec2 i = floor(p), f = p - i;
  f = f*f*f*(f*(f*6. - 15.) + 10.);
  ivec2 a = ivec2(i);
  int x0 = wrapped(a.x, per), x1 = wrapped(a.x + 1, per);
  return mix(mix(h1(ivec2(x0, a.y)), h1(ivec2(x1, a.y)), f.x),
    mix(h1(ivec2(x0, a.y + 1)), h1(ivec2(x1, a.y + 1)), f.x), f.y);
}

vec2 on(vec2 q, float per) {
  return vec2(q.x*per, q.y*per/TAU);
}

float ring(vec2 q, float per) {
  return vn(on(q, per), int(per));
}

float rings(vec2 q, float per) {
  return ring(q, per)*.52 + ring(q + vec2(0., 3.1), per*2.)*.27
    + ring(q + vec2(0., 7.7), per*4.)*.14 + ring(q + vec2(0., 1.3), per*8.)*.07;
}

// Round puffs: 1 in the middle of a puff, 0 in the cleft between two.
float puff(vec2 q, float per) {
  vec2 p = on(q, per), i = floor(p), f = p - i;
  float d = 9.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 c = ivec2(i) + ivec2(x, y);
    vec2 o = vec2(x, y) + .15 + .7*h2(ivec2(wrapped(c.x, int(per)), c.y)) - f;
    d = min(d, dot(o, o));
  }
  return sat(1. - d);
}

float vn2(vec2 p) {
  vec2 i = floor(p), f = p - i, w = f*f*f*(f*(f*6. - 15.) + 10.);
  ivec2 c = ivec2(i);
  float a = h1(c), b = h1(c + ivec2(1, 0)), e = h1(c + ivec2(0, 1)), g = h1(c + ivec2(1, 1));
  return a + (b - a)*w.x + (e - a)*w.y + (a - b - e + g)*w.x*w.y;
}
`;
