// Land's end, painted once as form and not as color: which way each patch leans, what
// grows on it, how thick the air before it is, and the low cloud at its feet. That form
// is lit for any hour without being painted again.

import { streamOf } from "@gaia/numbers";
import type { Values } from "../../gl/program.ts";
import { VERSION } from "../../light/text/index.ts";
import { BRUSH } from "./brush.ts";
import { GROUND, groundOf } from "./ground.ts";
import { LISTS, type Lists } from "./lists.ts";
import { LOW_CLOUD, lowCloudOf } from "./low-cloud.ts";
import { wreathsOf } from "./wreaths.ts";

const LOOK = /* glsl */ `
// Kilometers above the valley at which snow begins to lie.
const float SNOW = .95;
const float EYE = .075;

// How far a way of looking passes over the land, below 0 inside it. tip are the tips of a wood along a skyline.
float over(vec2 way, float up, float t, float tip) {
  return EYE + up*t - landAt(way*t, 3) - .020*tip*smoothstep(8.6, 7., t)*smoothstep(1.7, 2.2, t);
}

void look(vec2 q, out vec4 lean, out vec4 what, out vec4 air) {
  float az = q.x*TAU, el = q.y;
  lean = vec4(0.);
  what = vec4(0.);
  air = vec4(0., 1., lowCloud(q, az, el));
  if (el > .34) return;
  vec2 way = vec2(cos(az), sin(az));
  float up = tan(el), tip = .5*ring(q, 2600.) + .3*ring(q, 1100.) + .2*ring(q, 400.);
  float t = 1.2, was = t;
  bool hit = false;
  for (int i = 0; i < 520; i++) {
    float gap = over(way, up, t, tip);
    if (gap < .0006*t) {
      hit = true;
      break;
    }
    was = t;
    t += max(t*mix(.0045, .0022, smoothstep(.02, .08, el)), gap*.42);
    if (t > 26.) break;
  }
  if (!hit && el > .004 && (t > 26. || EYE + up*t - landAt(way*t, 3) > .0008*t)) return;
  float a0 = was, b0 = t;
  for (int i = 0; i < 5; i++) {
    float m = .5*(a0 + b0);
    if (over(way, up, m, tip) < 0.) b0 = m;
    else a0 = m;
  }
  t = b0;
  vec2 p = way*t;
  float high = EYE + up*t, e = t*.0035;
  float isHill = step(alps(p, 2), hills(p, t, 3) + .01), rocky = (1. - isHill)*smoothstep(.45, .95, high);
  // On the alps the crests alone set the great planes, and the notches only roughen them. Each plane is broken by ribs that run down it, large ones first.
  vec2 g = slopeAt(p, e, 3);
  if (isHill < .5) g = mix(slopeAt(p, e*2., 0), g, .38);
  vec2 down = g/max(length(g), .02);
  vec3 r1 = ribs(p + uLay, down, mix(1.25, .95, isHill));
  vec2 g1 = g + r1.yz*mix(.085, .055, isHill)*min(length(g)*1.6, 1.);
  vec2 down2 = g1/max(length(g1), .02);
  vec3 r2 = ribs(p + uLay + 7., down2, 3.4), r3 = ribs(p + uLay + 3., down2, 9.5);
  vec2 g2 = g1 + (r2.yz*.027 + r3.yz*.0045*smoothstep(16., 11., t))*rocky;
  vec3 plane = normalize(vec3(-g1.x, 1., -g1.y)), fine = normalize(vec3(-g2.x, 1., -g2.y));
  vec2 n = (plane.xz + fine.xz)*.5;
  float hand = rings(q + vec2(0., 4.), 900.) - .5, grain = ring(q + vec2(0., 8.), 3400.) - .5;
  float near = smoothstep(16., 11., t);
  // Snow is the ground color of the heights. Rock breaks through on the ribs, near the snow line most of all, and hardly at the summit.
  float line = SNOW + (vn2(p*.8 + uLay) - .5)*.3, above = (high - line)/1.25;
  float bare = r2.x*.34 + r3.x*.13*near + r1.x*.30 + (length(g1) - .9)*.5 + hand*.12;
  float lies = smoothstep(-.09, .09, mix(-.42, 1.05, above) - bare - .05);
  // Below the snow, gentle ground is pasture and scree gives way to it in tongues.
  float alp = .84*smoothstep(.035, -.035, high - line + .28 + r1.x*.16 + r2.x*.08 + hand*.10);
  // Forest climbs the feet in dark tongues, highest in the gullies. On the foothills it leaves a few broad meadows.
  vec2 crown = crowns(q, t < 3.9 ? 1500. : t < 5.6 ? 2000. : 2700.);
  float edge = (crown.y - .5)*.05 + (crown.x - .5)*.03;
  float mask = woodAt(p) - r1.x*.05, front = woodAt(p - way*.10) - r1.x*.05;
  float wood = mix(
    smoothstep(-.02, .02, .40 - r1.x*.17 - r2.x*.05 - .30*vn2(p*.9 + uLay) + edge + line*.18 - high),
    smoothstep(-.012, .012, mask - .475 + edge), isHill);
  // The shaded face that a wood turns to the meadow in front of it.
  float foot = isHill*smoothstep(.02, -.03, front - .475);
  float shade = .40 + .60*smoothstep(.36, .56, vn2(mat2(.52, .38, -.38, .52)*p + 63.) + hand*.08);
  float shadow = isHill*smoothstep(-.05, .0, woodAt(p + normalize(uSun.xz)*.05) - r1.x*.05 - .475)*(1. - wood);
  // Strokes of the brush run down the rock as its ribs do.
  float rocks = grain*.08 + .09*r2.x + .07*r3.x*near;
  float trees = (crown.x - .45)*.22 + (crown.y - .5)*.10 - foot*.16;
  float grass = hand*.22 - shadow*.3, meadow = mix(alp, 1., isHill)*(1. - wood);
  float stroke = mix(mix(rocks, hand*.05, alp), grass, isHill);
  stroke = mix(stroke, trees, wood);
  // A river wanders down the valley floor.
  float bed = abs(vn2(p*.42 + uLay + 51.)*.8 + vn2(p*1.3 + uLay)*.2 - .5);
  float river = .85*smoothstep(.013, .008, bed)*smoothstep(.055, .035, high)*smoothstep(1.4, 2.4, t);
  // Summits stand in blue air, or a far one would melt into the cloud behind it.
  float blue = (.62 + .23*smoothstep(12., 18., t))*smoothstep(9.8, 12., t)*smoothstep(.15, .75, high);
  // The air thickens from plane to plane and lies deepest in the valleys, so the foot of a range is paler than its shoulders.
  float m = max(t - 1., 0.);
  float k0 = 1. - exp(-(.18 + .115*min(m, 5.4) + .03*max(m - 5.4, 0.) + .0011*m*m));
  float pool = exp(-max(high - .02, 0.)/(.07 + .016*t))*smoothstep(1.8, 5.5, t)*(1. - .5*smoothstep(12., 20., t));
  float veil = min(sat(k0 + (1. - k0)*.42*pool), .88)*(1. - .52*rocky*smoothstep(19., 13., t));
  lean = vec4(n, stroke, 1.);
  what = vec4(mix(lies, shade, isHill), meadow, wood, mix(blue, river, isHill));
  // Low cloud lies in front of the alps and behind the hills.
  air = vec4(veil, t/26., air.zw*vec2(smoothstep(7., 8.2, t), 1.));
}

// Four looks for a pixel.
void main() {
  vec2 q = vec2(uStrip.x + u.x*uStrip.y, mix(uStrip.z, uStrip.w, u.y)), wide = vec2(dFdx(q.x), dFdy(q.y));
  vec4 a = vec4(0.), b = vec4(0.), c = vec4(0.);
  float low = 0., lit = 0.;
  for (int i = 0; i < 4; i++) {
    vec4 l, w, r;
    vec2 off = vec2(float(i & 1), float(i >> 1))*.5 - .25 + vec2(.0, .12)*(float(i & 1)*2. - 1.);
    look(q + off*wide, l, w, r);
    a += vec4(l.xyz*l.w, l.w);
    b += w*l.w;
    c.xy += r.xy*l.w;
    low += r.z;
    lit += r.z*r.w;
  }
  float k = 1./max(a.w, 1e-4);
  oLean = vec4(a.xyz*k*vec3(.5, .5, 1.) + .5, a.w*.25);
  oWhat = b*k;
  oFar = vec4(c.xy*k, low*.25, sat(lit/max(low, 1e-4)));
  if (a.w < .01) oLean = vec4(.5, .5, .5, 0.);
}
`;

/**
 * The shader that paints it, the same for every world. It gives three pictures:
 *
 *   which way it leans (x, z), the painter's own strokes on it, how much of the sky it covers
 *   snow (on a foothill, how much sun the drifting shade leaves it), meadow, wood, blue air (on a foothill, river)
 *   how thick the air before it is, how far it lies in kilometers / 26, the low cloud at its feet, the light of that
 */
export const FORM = [
  VERSION,
  /* glsl */ `
in vec2 u;
// The part of the way round that is painted, where it begins and how wide it is, and the lowest and the highest row.
uniform vec4 uStrip;
uniform vec3 uSun;
layout(location = 0) out vec4 oLean;
layout(location = 1) out vec4 oWhat;
layout(location = 2) out vec4 oFar;
`,
  LISTS,
  BRUSH,
  GROUND,
  LOW_CLOUD,
  LOOK,
].join("");

/** What it needs to know of one land, always the same for a seed. */
export function formOf(
  seed: number,
  open: number,
): { readonly values: Values; readonly lists: Lists } {
  const stream = streamOf(`${seed}/sky`);
  const wreaths = wreathsOf(stream.fork("wreaths"));
  const ground = groundOf(stream.fork("ranges"), open);
  const clouds = lowCloudOf(wreaths, stream.fork("wreath billows"));
  return {
    values: { ...ground.values, uWreaths: wreaths.length },
    lists: { ...ground.lists, ...clouds },
  };
}
