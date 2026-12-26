// How the vertex shader reads the words of a limb. `sweeps/format.ts` of
// `@gaia/pieces` says how they lie.

import { WIDTH } from "../limbs/measure.ts";

/** Wants nothing before it, and leaves the piece that is drawn in `S`. */
export const WORDS = /* glsl */ `
uniform highp usampler2D uSweeps;
// The first block, twice how many there are and one more if its free limbs are ropes, and where the build's words begin.
layout(location = 8) in uvec3 aList;

uvec2 texel(int i) {
  return texelFetch(uSweeps, ivec2(i%${WIDTH}, i/${WIDTH}), 0).xy;
}

uvec2 word(int i) {
  return texel(int(aList.z) + i);
}

uint bits(uvec2 w, int at, int n) {
  uint v = at >= 32 ? w.y >> (at - 32) : at + n <= 32 || at == 0 ? w.x >> at : (w.x >> at) | (w.y << (32 - at));
  return n >= 32 ? v : v & ((1u << n) - 1u);
}

float part(uvec2 w, int at, int n) {
  return float(bits(w, at, n))/float((1u << n) - 1u);
}

struct Sweep {
  vec3 origin, size, ref;
  float radius, reach, least, span;
  int form, ring, n, sides, from, to;
};
Sweep S;

struct Ring {
  vec3 c;
  float radius, turn, tone;
};

// A ring with two ways square to that in which it faces.
struct Frame {
  vec3 c, a, b, t;
  float radius, turn, tone;
};

Ring ringAt(int i) {
  uvec2 w = word(S.ring + i);
  return Ring(S.origin + vec3(part(w, 0, 14), part(w, 14, 14), part(w, 28, 14))*S.size,
    part(w, 42, 10)*S.radius, float(bits(w, 52, 8))/256.*6.2831853, part(w, 60, 4)*S.span);
}

Frame frameOf(Ring lo, Ring r, Ring hi) {
  vec3 t = normalize(hi.c - lo.c), a = normalize(cross(t, S.ref));
  return Frame(r.c, a, cross(t, a), t, r.radius, r.turn, r.tone);
}

// The place of corner k of ring i, with its tone.
vec4 cornerAt(Frame f, int i, int k) {
  k = k < 0 ? k + S.sides : k >= S.sides ? k - S.sides : k;
  float h = f.turn + float(k)/float(S.sides)*6.2831853;
  vec3 o = f.a*cos(h) + f.b*sin(h);
  if (S.form == 0) return vec4(f.c + o*f.radius, f.tone);
  int j = i*S.sides + k, at = S.ring + S.n;
  if (S.form == 1)
    return vec4(f.c + o*f.radius*mix(S.least, 1., part(word(at + (j >> 3)), (j & 7)*8, 8)), f.tone);
  vec4 q;
  if (S.form == 2) {
    uvec2 w = word(at + (j >> 1));
    uint v = (j & 1) == 0 ? w.x : w.y;
    w = uvec2(v, 0u);
    q = vec4(part(w, 0, 10), part(w, 10, 10), part(w, 20, 6), part(w, 26, 6));
  } else {
    uvec2 w = word(at + j);
    q = vec4(part(w, 0, 16), part(w, 16, 16), part(w, 32, 16), part(w, 48, 16));
  }
  return vec4(f.c + o*f.radius*mix(S.least, 1., q.x) + f.t*(q.y*2. - 1.)*S.reach
    + cross(f.t, o)*(q.z*2. - 1.)*S.radius*(S.form == 2 ? .125 : 1.), q.w*S.span);
}

// n is the way its light falls from, and mid and girth the middle and the radius of its ring.
struct Corner {
  vec3 p, n, mid;
  float tone, girth;
};

// The middle of a disc that closes a break is a ring of no width, and yet no thin limb: beside it, closer than it is wide, lies a wide one.
float girthOf(Ring rl, Ring r0, Ring rh) {
  return max(r0.radius, max(rh.radius - distance(rh.c, r0.c), rl.radius - distance(r0.c, rl.c)));
}

int keptOf(int c, int j) {
  return (c + (1 << j) - 1) >> j;
}

// The neighbor that a corner moves onto once j halvings have taken it away.
int fold(int v, int j, int last) {
  if (v >= last) return last;
  int q = ((v + ((1 << j) >> 1)) >> j) << j;
  return q > last ? last : q;
}
`;
