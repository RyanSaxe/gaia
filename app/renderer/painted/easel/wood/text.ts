// The shaders of the easel. Everything of it is drawn over the last frame of the
// world, which stays behind it softened, so opening the easel costs no world.

import type { ProgramText } from "@gaia/draw";

const NOISE = `
float hash(vec2 p) {
  p = fract(p * vec2(.1031, .1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x * 97.3);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}`;
const HEAD = `#version 300 es
precision highp float;`;
/** Light over a color never makes it more than white. */
const SCREEN = `
vec3 lightOver(vec3 color, vec3 light) {
  return 1. - (1. - color) * (1. - light);
}
float paleness(vec3 color) {
  return smoothstep(.20, .62, dot(color, vec3(.3, .59, .11)));
}`;

/** The most things that throw a shadow at the easel: three feet, and two places under the small picture. */
export const MOST_FEET = 5;

/** One sheet over the whole screen: the land outside the picture, and the picture. */
export const SHEET: ProgramText = {
  label: "the easel's sheet",
  vertex: `${HEAD}
void main() {
  gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0., 1.);
}`,
  fragment: `${HEAD}
uniform sampler2D kept, painting, prevPainting, glow, note, figure, trail;
// Boxes in pixels: the opening, and the name and the figure as shares of it.
uniform vec4 hole, noteAt, figureAt;
uniform vec2 size;
uniform float quiet, lit, uShiftY, uAlpha, uMix;
uniform vec3 light, lamp, lampAt;
uniform vec4 feet[${MOST_FEET}];
uniform float wet[${MOST_FEET}];
out vec4 o;
${NOISE}
${SCREEN}

// The land steps back: softer and a little darker.
vec3 landAt(vec2 s) {
  vec3 land = texture(kept, s).rgb;
  float scale = size.y / 900.;
  vec2 wide = vec2(3.4) / size * scale;
  vec3 soft = vec3(0);
  for (int i = 0; i < 9; i++) {
    vec2 q = vec2(i % 3 - 1, i / 3 - 1);
    float share = (q.x == 0. ? 2. : 1.) * (q.y == 0. ? 2. : 1.);
    soft += textureLod(kept, s + q * wide, 1.6 + log2(scale)).rgb * share;
  }
  return mix(land, soft / 16. * .93, quiet);
}

// Soft rings where a leg stands in water.
float ringsAt(vec2 p, vec2 e, float i) {
  float scale = 900. / size.y;
  float q = length(e) * (1. + .22 * (noise(p * .03 * scale + i * 7.) - .5));
  float a = (q - .95) / .13, b = (q - 1.72) / .15, c = (q - 2.6) / .19;
  float rings = .34 * exp(-a * a) + .18 * exp(-b * b) + .07 * exp(-c * c);
  return rings * (.15 + 1.1 * noise(p * .022 * scale + i * 3.));
}

// The easel throws a soft shadow: dark right at each foot, and a wide faint one between them.
vec3 shaded(vec3 land, vec2 p) {
  float dark = 0., ring = 0.;
  for (int i = 0; i < ${MOST_FEET}; i++) {
    vec2 e = (p - feet[i].xy) / feet[i].zw;
    bool isWet = wet[i] > .5;
    dark = max(dark, (isWet ? .34 : .62) * exp(-dot(e, e) * 2.2));
    if (isWet) ring += ringsAt(p, e, float(i));
  }
  vec2 middle = (feet[0].xy + feet[1].xy + feet[2].xy) / 3.;
  vec2 e = (p - middle) / vec2(max(1., feet[1].x - feet[0].x) * .62, feet[0].w * 3.4);
  float wide = .40 - .09 * (wet[0] + wet[1] + wet[2]);
  dark = 1. - (1. - dark) * (1. - wide * exp(-dot(e, e) * 1.6));
  dark *= quiet;
  ring *= quiet;
  land *= mix(vec3(1.), vec3(.20, .34, .36), dark);
  return land + ring * (.10 + .30 * land) * vec3(.92, 1., 1.02);
}

bool isWithin(vec2 t) {
  return all(greaterThan(t, vec2(0))) && all(lessThan(t, vec2(1)));
}

vec3 pictureAt(vec2 t, vec2 p, vec4 h) {
  vec3 curr = texture(painting, t).rgb;
  vec3 paint = uMix >= .999 ? curr : mix(texture(prevPainting, t).rgb, curr, uMix);
  float pale = paleness(paint);
  vec4 tr = texture(trail, t);
  paint = paint * (1. - tr.a) + tr.rgb;
  vec2 f = (t - figureAt.xy) / figureAt.zw;
  if (isWithin(f)) {
    vec4 s = texture(figure, f);
    paint = paint * (1. - s.a) + s.rgb;
  }
  vec2 n = (t - noteAt.xy) / noteAt.zw;
  if (isWithin(n)) {
    float ink = texture(note, n).r, shade = textureLod(note, n, 3.).r;
    paint = mix(paint, paint * vec3(.45, .55, .58), min(1., shade * 1.1));
    paint = mix(paint, vec3(.965, .925, .80), ink * .96);
  }
  // The hour lies on the canvas as on everything else. In the dark the lantern lights it from above.
  float down = length((t - vec2(.5, -.10)) * vec2(1.1, .85));
  float share = clamp(1.15 - .62 * down, 0., 1.) * clamp(lamp.r, 0., 1.);
  paint *= mix(light, lamp / max(lamp.r, .001) * (1.10 - .34 * down), share);
  // While places glow the rest steps back a little, or nobody would see them by day.
  paint *= 1. - .26 * lit;
  vec3 glows = min(vec3(1.), texture(glow, t).rgb * vec3(2., 1.5, .9));
  paint = lightOver(paint, glows * (.80 + .20 * pale));
  // The weave of the canvas, and a recessed four-sided timber rabbet shadow around it.
  paint *= .985 + .03 * noise(p * .55);
  float topShadow = .24 * exp(-max(0., h.w - p.y) / (size.y * .018));
  float leftShadow = .18 * exp(-max(0., p.x - h.x) / (size.y * .014));
  float rightShadow = .11 * exp(-max(0., h.z - p.x) / (size.y * .010));
  float bottomShadow = .16 * exp(-max(0., p.y - h.y) / (size.y * .012));
  float rabbet = clamp(1. - topShadow - leftShadow - rightShadow - bottomShadow, .62, 1.);
  return paint * rabbet;
}

void main() {
  vec2 p = gl_FragCoord.xy;
  float shiftPx = uShiftY * size.y * .5;
  vec4 h = hole + vec4(0., shiftPx, 0., shiftPx);
  vec2 d = min(p - h.xy, h.zw - p);
  vec2 q = (p - h.xy) / (h.zw - h.xy);
  vec3 land = shaded(landAt(p / size), p);
  vec3 paint = pictureAt(vec2(q.x, 1. - q.y), p, h);
  float inHole = clamp(min(d.x, d.y) + .5, 0., 1.);
  vec3 color = mix(land, paint, inHole * uAlpha);
  vec2 lampPos = lampAt.xy + vec2(0., shiftPx);
  float near = length(p - lampPos) / lampAt.z;
  color += lamp * uAlpha * (.34 * exp(-near * near * 4.5) + .18 * exp(-near * 2.2));
  o = vec4(color, 1.);
}`,
};

/** Hand-finished studio timber with organic grain. High grain codes draw the hanging lantern glass (32..44), chalk stick (46..51), and felt blackboard eraser (52+). */
export const WOODEN: ProgramText = {
  label: "the easel's wood",
  vertex: `#version 300 es
layout(location = 0) in vec4 a;
layout(location = 1) in vec4 b;
uniform float uShiftY;
out vec4 v;
flat out float grain;
void main() {
  gl_Position = vec4(a.x, a.y + uShiftY, 0., 1.);
  v = vec4(a.zw, b.xy);
  grain = b.z;
}`,
  fragment: `${HEAD}
in vec4 v;
flat in float grain;
uniform vec3 light;
uniform float warm, uAlpha;
out vec4 o;
${NOISE}
void main() {
  float along = v.x, across = v.y, wide = v.z, inGrass = v.w;
  float edge = clamp((1. - abs(across)) * wide + .5, 0., 1.);
  vec2 g = vec2(along * 2.1 + grain * 7.3, across * 2.6 + grain * 3.1);
  float veins = noise(vec2(g.x * .75, g.y * 3.2)) * .54 + noise(vec2(g.x * 2.4, g.y * 9.5)) * .34 + noise(vec2(g.x * 5.2, g.y * 18.)) * .12;
  float fine = noise(vec2(g.x * 8., g.y * 28.));
  float t = .52 + (veins - .5) * .46 + (fine - .5) * .12 + .16 * across;
  t -= .14 * smoothstep(.48, 1., -across);
  t += .15 * smoothstep(.66, 1., across);
  // Subtle hand-oiled inner rabbet darkening for recessed trim strips.
  t -= .36 * step(8., mod(grain, 16.));
  // Rich hand-rubbed walnut and aged studio oak harmonizing with the painted world.
  vec3 dark = vec3(.24, .15, .085), middle = vec3(.52, .35, .20), pale = vec3(.75, .56, .35);
  vec3 c = t < .5 ? mix(dark, middle, clamp(t * 2., 0., 1.)) : mix(middle, pale, clamp(t * 2. - 1., 0., 1.));
  c *= light * (1. - .48 * smoothstep(-.10, 0., along - inGrass) * step(.001, inGrass));
  if (grain > 31. && grain < 45.) {
    c = mix(vec3(1., .74, .34), vec3(1., .96, .78), smoothstep(.9, .1, abs(across))) * (.93 + .07 * fine);
  } else if (grain >= 45. && grain < 52.) {
    // Resting stick of warm natural chalk on the easel ledge.
    float roundness = smoothstep(1., .08, abs(across));
    vec3 chalk = mix(vec3(.74, .70, .61), vec3(.95, .91, .82), .45 + .55 * roundness + .18 * across);
    c = chalk * (.94 + .06 * fine) * light;
  } else if (grain >= 52.) {
    // Hand-worn walnut and wool-felt blackboard eraser resting on the ledge.
    vec3 handle = mix(vec3(.24, .15, .09), vec3(.44, .29, .17), smoothstep(-.2, .9, across));
    vec3 felt = mix(vec3(.18, .21, .21), vec3(.32, .35, .33), fine * .7);
    c = mix(felt, handle, smoothstep(-.35, -.05, across)) * light;
  } else if (warm > .001) {
    // Grounded warm sunlight / lantern rim catching the bevel of the leaning wooden frame on hover.
    float rim = smoothstep(.05, .92, across);
    float innerRim = smoothstep(.52, .98, abs(across));
    c = mix(c, c * vec3(1.22, 1.13, .97) + vec3(.22, .15, .055) * (rim * .80 + innerRim * .45), warm);
  }
  float alpha = edge * uAlpha;
  o = vec4(c * alpha, alpha);
}`,
};

/** Blades of grass take their color from the land they stand in. On a path or on stone there are none. */
export const GRASS: ProgramText = {
  label: "the grass at the easel",
  vertex: `#version 300 es
layout(location = 0) in vec4 a;
layout(location = 1) in vec4 b;
uniform sampler2D kept;
uniform vec3 light;
uniform float uShiftY;
out vec3 v;
flat out vec4 tone;
void main() {
  gl_Position = vec4(a.x, a.y + uShiftY, 0., 1.);
  v = vec3(a.zw, b.x);
  vec3 c = textureLod(kept, b.yz, 3.).rgb;
  // Its color by daylight says whether grass grows there, also when the moon makes a path look green.
  vec3 own = c / max(light, .05);
  float isGreen = step(.17, (own.g - own.r) / max(own.g, .02));
  tone = vec4(c * (.90 + .24 * b.w), isGreen * (.62 + .34 * fract(b.w * 5.7)));
}`,
  fragment: `${HEAD}
in vec3 v;
flat in vec4 tone;
uniform float uAlpha;
out vec4 o;
void main() {
  float edge = smoothstep(0., 1., (1. - abs(v.y)) * v.z) * tone.a;
  edge *= smoothstep(0., .28, v.x) * smoothstep(1.04, .80, v.x);
  float alpha = edge * uAlpha;
  vec3 c = tone.rgb * mix(.70, 1.13, v.x) * mix(vec3(1.), vec3(1.04, 1.01, .92), v.x);
  o = vec4(min(c, 1.) * alpha, alpha);
}`,
};

const FLAT = `#version 300 es
layout(location = 0) in vec4 a;
layout(location = 1) in vec4 b;
uniform float uShiftY;
out vec2 t;
void main() {
  gl_Position = vec4(a.x, a.y + uShiftY * a.w, a.z, a.w);
  t = b.xy;
}`;

/** The small picture that leans in the grass. Hovering warms it with grounded sunlit/lantern light instead of lifting it off the ground. */
export const LEANING: ProgramText = {
  label: "the small picture at the easel",
  vertex: FLAT,
  fragment: `${HEAD}
in vec2 t;
uniform sampler2D painting, glow;
uniform vec3 light;
uniform float warm, uAlpha;
out vec4 o;
${SCREEN}
void main() {
  vec3 c = texture(painting, t).rgb;
  float pale = paleness(c);
  c = lightOver(c * light, texture(glow, t).rgb * (.72 + .28 * pale));
  // Recessed inner rabbet shadow around the leaning wooden frame.
  float shade = 1. - .16 * smoothstep(.93, 1., t.y) - .18 * smoothstep(.06, 0., t.y)
    - .10 * smoothstep(.045, 0., t.x) - .08 * smoothstep(.955, 1., t.x);
  c *= shade;
  if (warm > .001) {
    float edge = smoothstep(.105, 0., min(min(t.x, 1. - t.x), min(t.y, 1. - t.y)));
    float topGlow = smoothstep(.28, 0., t.y);
    vec3 rimTint = vec3(.98, .88, .64) * (.28 * edge + .11 * topGlow);
    c = lightOver(c * mix(vec3(1.), vec3(1.10, 1.06, .97), warm), rimTint * warm);
  }
  o = vec4(c * uAlpha, uAlpha);
}`,
};

/** A sheet of paper as it is, with its own shadow. */
export const PAPER: ProgramText = {
  label: "the note at the easel",
  vertex: FLAT,
  fragment: `${HEAD}
in vec2 t;
uniform sampler2D painting;
uniform vec3 light;
uniform float uAlpha;
out vec4 o;
void main() {
  vec4 c = texture(painting, t);
  o = vec4(c.rgb * light * uAlpha, c.a * uAlpha);
}`,
};
