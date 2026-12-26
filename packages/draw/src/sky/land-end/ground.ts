// The shape of the land past the end of the world, in kilometers from its middle: a
// wide valley floor, three planes of foothills, a range of alps and a last pale ridge.
// At these distances a walk of a kilometer moves nothing.

import type { Stream } from "@gaia/numbers";
import type { Values } from "../../gl/program.ts";
import { type Lists, rounded } from "./lists.ts";
import { mountainsOf } from "./mountains.ts";

export const GROUND = /* glsl */ `
// The place on the noise that is this land's own, and the way in which it lies open.
uniform vec2 uLay, uOpenWay;
// How many mountains there are, and how many crests each has.
uniform int uMountains, uCrests;

// The alps: the highest of all falls from all crests. Two falls that meet make a sharp crest above and a clean gully below.
float alps(vec2 p, int n) {
  vec2 w = vec2(vn2(p*.7 + uLay), vn2(p*.7 + uLay + 17.)) - .5;
  vec2 w2 = vec2(vn2(p*2.3 + uLay + 5.), vn2(p*2.3 + uLay + 29.)) - .5;
  vec2 o = p + w*.62 + w2*.17;
  float m = -1.;
  for (int i = 0; i < uMountains; i++) {
    vec4 k = mount(i);
    vec2 v = o - k.xy;
    if (dot(v, v) > k.z*k.z) continue;
    for (int j = i*uCrests; j < (i + 1)*uCrests; j++) {
      vec4 s = crestA(j);
      vec2 r = o - s.xy;
      float u = sat(dot(r, s.zw)/dot(s.zw, s.zw));
      r -= s.zw*u;
      float d = sqrt(dot(r, r) + .004) - .045;
      m = max(m, mix(crestH(j).x, crestH(j).y, u) - d*(1.02 - .10*min(d, 3.)));
    }
  }
  if (m <= -.4) return 0.;
  // Crests are broken by notches and teeth, more the higher they stand.
  float a = .5, s = 0.;
  vec2 q2 = o*2.7 + uLay + 3.;
  for (int i = 0; i < n; i++) {
    s += a*(1. - abs(2.*vn2(q2) - 1.) - .55);
    a *= .5;
    q2 = mat2(1.6, 1.2, -1.2, 1.6)*q2 + 3.7;
  }
  m += s*.34*smoothstep(-.1, .9, m);
  return max(0., .5*(m + sqrt(m*m + .03)) - .05);
}

// Three planes of foothills, one behind another. Each has its own crest line, and where one dips the next one looks over it.
float hills(vec2 p, float t, int n) {
  if (t < 1.7 || t > 8.6) return 0.;
  vec2 way = p/t;
  float a = dot(way, uOpenWay), wide = 1. - .72*smoothstep(.45, .95, a), h = 0.;
  for (int k = 0; k < 3; k++) {
    float f = float(k);
    vec2 c = way*(2.1 + f*.45) + uLay + f*11.;
    float r = (k == 0 ? 2.9 : k == 1 ? 4.5 : 6.4)*(1. + .22*(vn2(c*.9 + 31.) - .5));
    float up = (k == 0 ? .19 : k == 1 ? .40 : .66)
      *(.12 + .95*smoothstep(.0, .95, vn2(c)*.72 + vn2(c*2.3 + 5.)*.28));
    float b = (t - r)/(k == 0 ? .85 : k == 1 ? 1.05 : 1.5);
    h = max(h, up*exp(-b*b*1.6));
  }
  h *= wide*mix(.25, 1., smoothstep(.20, .68, vn2(way*1.4 + uLay + 90.)));
  float s = 0., g = .5;
  vec2 q2 = p*1.15 + uLay + 40.;
  for (int i = 0; i < n; i++) {
    s += g*(vn2(q2) - .5);
    g *= .45;
    q2 = mat2(1.6, 1.2, -1.2, 1.6)*q2 + 3.7;
  }
  return max(0., h*(1. + .75*s) + .10*s*smoothstep(.02, .2, h));
}

float landAt(vec2 p, int n) {
  float t = length(p);
  return .018*vn2(p*1.1 + uLay) + max(hills(p, t, n), alps(p, n));
}

vec2 slopeAt(vec2 p, float e, int n) {
  return vec2(landAt(p + vec2(e, 0.), n) - landAt(p - vec2(e, 0.), n),
    landAt(p + vec2(0., e), n) - landAt(p - vec2(0., e), n))/(2.*e);
}

// Ribs and gullies run straight down whatever slope they lie on. down is the fall line, per how many ribs lie in a kilometer. Gives how high on its rib a point stands (-1 the gully, 1 the crest) and, in yz, which way its side leans.
vec3 ribs(vec2 p, vec2 down, float per) {
  vec2 across = vec2(-down.y, down.x)*TAU, g = p*per, c = vec2(0.);
  ivec2 at = ivec2(floor(g));
  vec2 f = fract(g);
  for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) {
    vec2 v = f - vec2(x, y) - (h2(at + ivec2(x, y)) - .5)*.7;
    float w = exp(-dot(v, v)*2.2), m = dot(v, across);
    c += w*vec2(cos(m), sin(m));
  }
  float a = atan(c.y, c.x), b = abs(a);
  return vec3(1. - b*.6366,
    -sign(a)*smoothstep(0., .35, b)*smoothstep(3.14, 2.75, b)*across*.6366);
}

// Crowns of a far wood, front rows over back ones: x is light on the crown (0 under it, 1 its top), y tells one crown from the next.
vec2 crowns(vec2 q, float per) {
  vec2 p = on(q, per)*vec2(1., 1.25), i = floor(p), f = p - i;
  vec2 best = vec2(.2, .5);
  float low = 9.;
  for (int y = -2; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 c = ivec2(i) + ivec2(x, y);
    vec2 h = h2(ivec2(wrapped(c.x, int(per)), c.y));
    vec2 v = f - vec2(x, y) - vec2(.15 + .7*h.x, .2 + .5*h.y);
    float r = .62 + .25*h.y, to = float(y) + h.y*.5;
    if (v.y*v.y*.8 + v.x*v.x < r*r && to < low) {
      low = to;
      best = vec2(sat(.5 + v.y/r*.6), h.x);
    }
  }
  return best;
}

// Where the woods of the foothills stand. Meadows are few, broad and clear.
float woodAt(vec2 p) {
  return vn2(mat2(.80, .60, -.60, .80)*p*1.05 + uLay + 31.)*.62
    + vn2(p*2.9 + uLay)*.26 + vn2(p*7. + uLay)*.12;
}
`;

/** What the text needs to know of one land. `open` is the way, in radians from +x toward +z, in which the land opens and only the farthest ridge closes the view. */
export function groundOf(
  stream: Stream,
  open: number,
): {
  readonly values: Values;
  readonly lists: Lists<"mount" | "crestA" | "crestH">;
} {
  const mountains = mountainsOf(stream.fork("mountains"), open);
  const crests = mountains.flatMap((m) => m.crests);
  const lists = {
    mount: mountains.map(({ x, z, reach }) => [x, z, reach] as const),
    crestA: crests.map(
      ([a, b]) => [a[0], a[1], b[0] - a[0], b[1] - a[1]] as const,
    ),
    crestH: crests.map(([a, b]) => [a[2], b[2]] as const),
  };
  const values = {
    uLay: [stream.range(0, 60), stream.range(0, 60)].map(rounded),
    uOpenWay: [Math.cos(open), Math.sin(open)].map(rounded),
    uMountains: mountains.length,
    uCrests: crests.length / mountains.length,
  };
  return { values, lists };
}
