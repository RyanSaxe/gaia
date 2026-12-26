// The form of the low cloud along the feet of the mountains: how much of a place it
// covers, and how light it is there.

import type { Stream } from "@gaia/numbers";
import type { Lists } from "./lists.ts";
import { type Billow, type Head, type Wreath, billowsOf } from "./wreaths.ts";

/** The text and what it looks up. */
export function lowCloudOf(
  wreaths: readonly Wreath[],
  stream: Stream,
): {
  readonly text: string;
  readonly lists: Lists<"lowAt" | "lowOf" | "lowBillow" | "lowHead">;
} {
  const billows: Billow[] = [];
  const heads: Head[] = [];
  /** Where the billows of each wreath begin and end. */
  const spans: (readonly [number, number])[] = [];
  for (const [i, wreath] of wreaths.entries()) {
    const own = billowsOf(wreath, stream.fork(`heap ${i}`));
    spans.push([billows.length, billows.length + own.billows.length]);
    billows.push(...own.billows);
    heads.push(...own.heads);
  }
  const lists = {
    lowAt: wreaths,
    lowOf: spans,
    lowBillow: billows,
    lowHead: heads,
  };
  const text = /* glsl */ `
vec2 lowCloud(vec2 q, float az, float el) {
  vec2 c = vec2(0., .5);
  for (int i = 0; i < ${wreaths.length}; i++) {
    vec4 H = lowAt(i);
    float s = H.w;
    vec2 p = vec2(mod(az - H.x + 3.14159265, TAU) - 3.14159265, el - H.y);
    if (abs(p.x) > H.z*1.35 + s*.6 || p.y < -.25*s || p.y > 1.4*s) continue;
    int from = int(lowOf(i).x), to = int(lowOf(i).y);
    // It leans in as it climbs, so its sides never stand upright like a wall.
    p.x *= .90 + .26*sat(p.y/s);
    // Cells of a puff, so a small far wreath has as many as a great one.
    float f = floor(20./s), n = float(i);
    // The noise leans, so its lattice never shows as upright folds.
    vec2 qs = q + vec2(el*.11, 0.);
    vec2 w = vec2(rings(qs + vec2(0., n), f), rings(qs + vec2(0., 5. + n), f)) - .5;
    p += w*s*.10 + (vec2(rings(qs + vec2(0., 23. + n), floor(f*.4)),
      rings(qs + vec2(0., 29. + n), floor(f*.4))) - .5)*s*vec2(.16, .10);
    float hv = p.y/s;
    // Puffs of three sizes, bent by the same hand. Neighboring billows take different ones, so where two cross the edge breaks into puffs.
    vec2 bent = q + vec2(el*.02, 0.) + vec2(w.y/TAU, w.x)*s*.09;
    float big = puff(bent, f*2.), mid = puff(bent + vec2(0., 2.), f*4.);
    float fine = puff(bent + vec2(0., 4.), f*9.), other = puff(bent + vec2(0., 6.), f*3.);
    float dry = ring(q + vec2(0., 9.), f*16.);
    float lumpA = (big - .6)*.075 + (fine - .6)*.032, lumpB = (other - .6)*.060 + (mid - .6)*.030;
    float low = smoothstep(.42, -.06, hv + w.y*.7 + (big - .6)*.25);
    vec3 N = vec3(0.);
    float W = 1e-9, sd = 0.;
    for (int j = from; j < to; j++) {
      vec4 b = lowBillow(j);
      bool isEven = (j & 1) == 0;
      float lump = s*(isEven ? lumpA : lumpB)*min(1., b.z/s*4.);
      vec2 d = (p - b.xy)/b.z;
      if (dot(d, d) > 5.) continue;
      sd += exp(clamp(((1. - length(d))*b.z + lump)/s*25., -40., 40.));
      // Puffs shift and lift a billow but never stretch it, or its light would run in rays.
      d += s/b.z*(isEven ? vec2(lumpA, lumpB) : vec2(-lumpB, lumpA))*1.5;
      float r2 = dot(d, d);
      float z = b.w + b.z*(1. - r2)*(r2 < 1. ? 1. : 7.) + lump*1.4;
      float k = exp(clamp(z/s*7.5, -60., 60.));
      W += k;
      N += k*vec3(d*min(1., 1./max(sqrt(r2), 1e-4))*.85, sqrt(max(0., 1. - r2)) + .25);
    }
    sd = log(sd + 1e-9)/25.;
    if (sd < -.08) continue;
    N = normalize(N/W + vec3(0., 0., .05));
    // The slope of the puffs up the sky.
    float slope = (puff(bent + vec2(0., s*.045), f*2.) - big)*.34
      + (puff(bent + vec2(0., 2. + s*.024), f*4.) - mid)*.26
      + (puff(bent + vec2(0., 4. + s*.011), f*9.) - fine)*.14;
    // Every head has its own lit crown and its own shaded underside, which cuts out the head before it.
    vec3 body = vec3(0., 0., .62);
    float held = 1e-6;
    for (int j = 0; j < 3; j++) {
      vec4 m = lowHead(i*3 + j);
      vec2 d = vec2((p.x/H.z - m.x)/m.y + w.x*.5, (hv - m.z*.52)/(m.z*.55) + w.y*.7);
      float k = exp(-dot(d, d)*2.2);
      held += k;
      body.xy += k*d*vec2(.75, .95);
    }
    body.xy /= held;
    body = normalize(body);
    // Broad soft shade drifts across the mass and belongs to no one billow. Where it is calm whole parts of it have no puffs.
    float drift = rings(qs + vec2(0., 11. + n), floor(f*.5)) - .5;
    float calm = rings(qs + vec2(0., 17. + n), floor(f*.8)) - .5;
    slope *= mix(.5, 1., smoothstep(.07, .22, s));
    float puffy = (.22 + .72*smoothstep(-.14, .12, calm))*(1. - .6*low), foot = .8*low;
    float base = mix(.42 + (hv - .45)*.30 + (w.x + w.y)*.22 + drift*.66 + (dry - .5)*.05,
      .54 + .40*(w.x + w.y) + drift*.4, foot);
    float lean = mix(.22*(N.y + body.y) - slope*puffy*1.09, -slope*.24, foot);
    float toUs = (1. - foot)*.22*(N.z + body.z);
    float edge = sd + (dry - .5)*.010;
    float solid = smoothstep(-.12, .20, hv + w.x*.4 + (big - .6)*.12)*(1. - .62*low);
    float a = smoothstep(-.012, .032, edge)*solid;
    c = vec2(1. - (1. - c.x)*(1. - a), mix(c.y, base + lean*.6 + toUs*.35, a));
  }
  return c;
}
`;
  return { text, lists };
}
