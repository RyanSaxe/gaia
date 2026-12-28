// Water, from ramps alone, so it belongs to its country. A painter gives water three
// things: the bed near the shore, the dark bank standing on its head, and the sky lying
// flat on it with a few level strokes of light.

import { RAMPS, type Ramp } from "@gaia/palettes";
import type { ProgramText } from "../../gl/program.ts";
import { countryText } from "../../light/text/country.ts";
import { VERSION, lightOfPixels } from "../../light/text/index.ts";
import { headText } from "../../light/text/stage.ts";
import { AT } from "./corner.ts";

/** How many rings the water shows at a time. */
export const RINGS = 6;

const row = (ramp: Ramp): string => `${RAMPS.indexOf(ramp)}.`;

const RIPPLE = /* glsl */ `
float ripple(vec2 q, vec2 way) {
  float a = fract(uTime*.09), b = fract(uTime*.09 + .5);
  return mix(texture(uNoise, q - way*a).g, texture(uNoise, q - way*b + .37).g, abs(a*2. - 1.));
}
`;

// The floor is seen where the light bends to it: warm sand with companies of pebbles, a little weed, and a net of light that the ripples throw.
const BED = /* glsl */ `
  vec3 bed = vec3(0.);
  if (floor0 > .01) {
    vec2 q = p.xz + fl*up*lean/sqrt(1.77 - lean*lean);
    vec4 g = texture(uNoise, q*.11 + .3);
    float grain = texture(uNoise, q*.9).b - .5, fade = 1. - smoothstep(9., 30., d);
    bed = mix(ramp(${row("ochre")}, .24 + .36*light + grain*.10 + (g.g - .5)*.16), ramp(${row("soil")}, .28 + .32*light), .45);
    float weed = smoothstep(.52, .70, g.r*.6 + texture(uNoise, q*vec2(.5, .31) + .6).g*.4)*smoothstep(.10, .32, up);
    bed = mix(bed, ramp(${row("woods")}, .22 + .26*light + grain*.2), weed*.62);
    float herd = smoothstep(.46, .60, texture(uNoise, q*.17 + .8).g)*fade;
    if (herd > .01) {
      vec2 u = q*5.2, c0 = floor(u);
      float best = 9., id = 0.;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 cc = c0 + vec2(float(x), float(y));
        float h1 = hash(cc), h2 = hash(cc + 37.);
        vec2 o = u - cc - vec2(.2 + .6*h1, .2 + .6*h2);
        float an = h1*6.28;
        o = vec2(o.x*cos(an) + o.y*sin(an), (o.y*cos(an) - o.x*sin(an))*1.45);
        float e = length(o) - (.22 + .34*h2*h2);
        if (e < best) {
          best = e;
          id = h1;
        }
      }
      float peb = smoothstep(.05, -.05, best)*step(1. - herd*.8, fract(id*7.3) + .12);
      bed *= 1. - .12*herd*smoothstep(.16, .0, best);
      bed = mix(bed, ramp(id < .55 ? ${row("stone")} : ${row("clay")}, .13 + .32*light + .24*(id - .5) - best*.20), peb*.72);
    }
    float net = 1. - smoothstep(.0, .092, abs(ripple(q*.34, way) - ripple(q.yx*.29 + .4, way.yx)));
    bed += vec3(.095, .108, .062)*net*s*fade*smoothstep(.04, .16, up)*(1. - uDull);
  }`;

const MIRROR = /* glsl */ `
  // What a level mirror shows at this point: el is how steeply the reflected ray climbs. Ripples stretch it up and down and never sideways.
  float el = max(-E.y, .004)/max(length(E.xz), .05);
  el *= 1. + (small*.55 + fine*.30*near)*(.55 + speed);
  // The swell of a deep sea leans toward the eye and shows the blue higher up.
  el = max(el, .003) + .30*sea*(1. + small)*smoothstep(2200., 120., d);
  // Folded, so no seam runs through the water where a heading would wrap, due north.
  float az = abs(atan(fl.x, fl.y));
  float lump = texture(uNoise, vec2(az*1.1, .31)).g*.6 + texture(uNoise, vec2(az*3.7, .77)).b*.4;
  float top = max(.012, (bank.x + dot(bank.yz, fl))*(.45 + 1.05*lump)), soft = .10 + .35*near;
  // No bank lies on the open sea where its swell is lost to the eye.
  float wood = (1. - smoothstep(top*(1. - soft), top*(1. + soft) + .012, el))*(1. - sea*smoothstep(900., 1900., d)), h = clamp(el/top, 0., 1.);
  // The bank stands on its head: a strip of grass light at the shore, then dark crowns, a little lighter where the sun is on them.
  float mass = texture(uNoise, vec2(az*2.3, el*1.6 + .2)).g - .5;
  vec3 crowns = mix(ramp(${row("woods")}, .20 + .20*h + mass*.26 + small*.05), ramp(row, .26 + .10*h), .38), turf = ramp(${row("lawn")}, .40 + mass*.10);
  vec3 under = mix(turf, crowns, smoothstep(.05, .22, h + small*.10));
  // The sky lies on it: pale where it leans to the horizon and deeper overhead, with the ghost of a cloud and the hour's own color.
  float ghost = smoothstep(.46, .78, texture(uNoise, vec2(az*.55 + .2, el*.9 + .1)).r + small*.08);
  vec3 sky = ramp(row, mix(.86, .52, smoothstep(.0, .55, el)) + ghost*.10 + broad*.06 - .05*(1. - s) - .12*sea);
  vec3 held = mix(uSkyLow, uSkyMid, smoothstep(0., .28, el));
  held = mix(held, uSkyHigh, .6*smoothstep(.16, .60, el));
  sky = mix(sky, held*(1. + ghost*.12 + broad*.10 - .08*(1. - s) - .14*sea), .9 - .3*beam().g*(1. - uDull));
  vec3 mirror = mix(sky, under, wood);`;

const ON_TOP = /* glsl */ `
  // A breath of wind: long soft passages where the surface breaks and shows only sky. They are lost close by, where one looks into the water, and on the sea they lie in a few long uneven lanes.
  float gust = smoothstep(.02, .20, broad*.75 + small*.22)*smoothstep(5., 26., d);
  if (sea > 0.) {
    vec2 wq = vec2(p.x*.86 + p.z*.5, p.z*.86 - p.x*.5);
    float lane = texture(uNoise, vec2(wq.x*.0011 + uTime*.0006, wq.y*.0061)).g*.7 + texture(uNoise, vec2(wq.x*.0037, wq.y*.017) + .3).b*.3;
    gust = mix(gust, smoothstep(.50, .68, lane)*.9*smoothstep(4000., 500., d), sea);
  }
  c = mix(c, ramp(row, .74 + .10*s), gust*.30*lie);
  float glint = smoothstep(.15, .24, small*.45 + fine*.62 + broad*.12)*smoothstep(3.5, 16., d)*smoothstep(155., 50., d);
  c = mix(c, ramp(row, .96), glint*.36*(.32 + .68*s)*lie);
  // Under a low sun, and under the moon, a lane of light lies on the water toward whoever looks, broken by every ripple.
  float bright = max(evening(), uBeam.g > 0. ? .75*smoothstep(.34, .16, uBeam.r) : 0.)*(1. - uDull);
  if (bright > .01 && fall <= 0.) {
    vec3 S = dot(uGlowAt, uGlowAt) > 0. ? uGlowAt : uSun;
    vec2 sh = normalize(S.xz);
    float off = atan(fl.x*sh.y - fl.y*sh.x, dot(fl, sh)), wide = .028 + .085*near + .05*small, lane = exp(-off*off/(wide*wide));
    float crest = smoothstep(.02, .16, small*.55 + fine*.75 + broad*.25 + .12*lane);
    c = mix(c, uGlow.rgb*mix(vec3(1.15), vec3(1.5, 1.42, 1.2), smoothstep(.34, .16, uBeam.r)), sat(lane*(.22 + .78*crest))*bright*.85*mix(.35, 1., lie));
  }
  // Soft animated shoreline foam & concentric lapping ripples where water meets the bank.
  if (depth > -.01 && depth < .52 && fall < .14 && d < 95.) {
    float shoreFade = 1. - smoothstep(32., 95., d);
    vec2 sUv = p.xz*.30 - way*(uTime*.042);
    float sN = texture(uNoise, sUv).g*.62 + texture(uNoise, sUv*2.35 + .41).b*.38;
    float lap1 = sin(depth*25. - uTime*2.25 + sN*5.4);
    float lap2 = sin(depth*42. - uTime*3.05 - sN*3.6 + 1.3);
    float lace = smoothstep(.30, .025, depth)*smoothstep(.36, .86, lap1*.62 + lap2*.38 + (sN - .5)*.78);
    float trail = smoothstep(.50, .14, depth)*smoothstep(.05, .18, depth)*smoothstep(.64, .93, lap1 + (sN - .5)*.45);
    float rim = smoothstep(.085, .012, depth)*smoothstep(.28, .70, sN + .20*sin(uTime*1.8 + p.x*.7 + p.z*.6));
    float foamAmt = sat(max(rim*.78, lace*.62 + trail*.30))*shoreFade*(1. - .38*uDull);
    vec3 foamCol = mix(ramp(${row("foam")}, .62 + .32*s), uSkyLow*1.04, .22);
    foamCol = mix(foamCol, uGlow.rgb*1.12, .42*evening());
    c = mix(c, foamCol, foamAmt*.76);
  }
  // A thin dark wet line at the very edge of the shore.
  c *= 1. - .30*smoothstep(.032, .0, depth);`;

const RUNNING = /* glsl */ `
  float rush = smoothstep(.35, 1., speed)*(1. - fall)*smoothstep(.04, .20, small + fine*.6 - depth*.05);
  c = mix(c, ramp(${row("foam")}, .42 + .42*s), rush*.55);
  if (fall > 0.) {
    vec2 a = speed > .01 ? vec2(-flow.y, flow.x)/speed : vec2(1., 0.);
    float x = dot(p.xz, a), y = p.y*.10 + uTime*.42;
    float strand = texture(uNoise, vec2(x*.42, y*.6)).g*.55 + texture(uNoise, vec2(x*1.3 + .3, y)).b*.45;
    vec3 f = mix(ramp(row, .46 + .16*s), ramp(${row("foam")}, .45 + .42*s),
      smoothstep(.26, .74, strand + .10*(texture(uNoise, vec2(x*2.6, y*1.4)).r - .5)));
    c = mix(c, f, smoothstep(.1, .7, fall));
  }`;

const WATER = /* glsl */ `
// row: its own ramp. depth in meters, fall from 0, still, to 1, falling, flow the way it runs, as long as it is fast. bank: how steeply the skyline stands round a point (x), and how much steeper to the east (y) and south (z), so each shore shows its own reflection.
vec3 water(vec3 p, float row, float depth, float fall, vec3 bank, vec2 flow) {
  vec3 E = p - uEye;
  float d = length(E);
  E /= d;
  float pl = pool(p), s = shade(p, vec3(0., 1., 0.), pl), speed = length(flow), near = 1./(1. + d*.03);
  vec2 fl = normalize(E.xz + 1e-5);
  vec2 way = flow*1.6 + vec2(.10, .04);
  float broad = ripple(p.xz*.022, way*.3) - .5, small = ripple(p.xz*.13 + broad*.2, way*1.1) - .5, fine = ripple(p.xz*.55, way*2.4) - .5, sea = smoothstep(5., 14., depth);
  // Each ripple is lost before its repeats can line up.
  broad *= 1. - smoothstep(300., 1600., d);
  small *= 1. - smoothstep(70., 420., d);
  fine *= 1. - smoothstep(20., 90., d);${MIRROR}
  // Looking down, the mirror gives way to the water itself: the bed in the shallows, then green, then blue.
  float lie = mix(.20, .96, pow(1. - clamp(-E.y*1.12, 0., 1.), 2.4));
  float light = .35 + .65*s, up = max(depth, 0.), lean = length(E.xz), floor0 = 1. - smoothstep(.16, .95, up);${BED}
  vec3 jade = ramp(row, .44 + .20*light + small*.05), deep = ramp(row, .12 + .16*light + broad*.10);
  float blue = 1. - exp(-max(up - .35, 0.)*.78);
  vec3 body = mix(mix(jade, deep, blue), bed, floor0*mix(.95, .62, smoothstep(.08, .5, up)));
  vec3 c = mix(body, mirror, lie*smoothstep(-.02, .22, depth)*(1. - .62*floor0*smoothstep(.10, .42, -E.y)));${ON_TOP}${RUNNING}
  c = airy(c, p);
  // The horizon melts into the air.
  return mix(c, held, .72*sea*smoothstep(300., 4000., d));
}
`;

const RINGS_TEXT = /* glsl */ `
// Rings that somebody in the water makes: where, since when, and how strong. Each runs outward, faster than anybody swims so that they see it go ahead of them, and dies away.
uniform vec4 uRing[${RINGS}];
uniform float uRings;

float rings(vec2 q) {
  float a = 0.;
  for (int i = 0; i < ${RINGS}; i++) {
    if (float(i) >= uRings) break;
    float t = uTime - uRing[i].z;
    if (t < 0. || t > 6.) continue;
    vec2 o = q - uRing[i].xy;
    float far = length(o), x = far - .3 - 3.7*t + .16*t*t, w = .26 + .2*t;
    // No wave is here: most of the water is asked no more than this.
    if (abs(x) > 2.6*w + .1) continue;
    float turn = atan(o.y, o.x);
    // No hand draws it round.
    x += .07*sin(turn*7. + uRing[i].z*3.)*min(far, 2.)*.5;
    a += uRing[i].w*exp(-.5*t)*exp(-x*x/(w*w))*cos(x*(15. - 1.6*t))*(.72 + .28*sin(turn*11. - uRing[i].z*5. + far))*smoothstep(0., .2, t);
  }
  return a;
}
`;

export const WATER_TEXT: ProgramText = {
  label: "water",
  vertex: /* glsl */ `${VERSION}${headText("vertex", 1)}${countryText("given")}
uniform mat4 uViewProj;
layout(location = ${AT.place}) in vec3 aPos;
// How deep it is, and how much it falls.
layout(location = ${AT.tone}) in float aTone;
layout(location = ${AT.mix}) in float aMix;
layout(location = ${AT.flow}) in vec2 aFlow;
layout(location = ${AT.bank}) in vec3 aBank;
out vec3 vP, vBank;
out vec2 vFlow;
out float vTone, vMix, vDry;

void main() {
  vP = aPos;
  vDry = dryAt(vP.xz);
  vFlow = aFlow;
  vBank = aBank;
  vTone = aTone;
  vMix = aMix;
  gl_Position = uViewProj*vec4(vP, 1.);
}
`,
  fragment: /* glsl */ `${VERSION}${lightOfPixels("given")}${RIPPLE}${WATER}${RINGS_TEXT}
uniform float uPalette;
in vec3 vP, vBank;
in vec2 vFlow;
in float vTone, vMix, vDry;
out vec4 fragColor;

void main() {
  gPal = vec3(uPalette, uPalette, 0.);
  gDry = vDry;
  vec3 p = vP;
  float ring = 0., near = distance(vP, uEye);
  if (uRings > .5 && near < 14.) {
    ring = rings(vP.xz)*smoothstep(14., 8., near);
    // The mirror bends with the surface.
    p.y += ring*.05;
  }
  vec3 c = water(p, ${row("water")}, vTone, vMix, vBank, vFlow);
  if (ring != 0.) {
    c = mix(c, ramp(${row("water")}, .90), clamp(ring, 0., 1.)*.75);
    c = mix(c, ramp(${row("water")}, .26), clamp(-ring, 0., 1.)*.5);
  }
  fragColor = vec4(c, 1.);
}
`,
};
