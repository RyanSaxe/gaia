// The programs that draw limbs. There are no triangles in memory: a corner knows which
// block of which list it belongs to, reads the rings of its limb, and works out where
// it lies. Detail follows the size on the screen. Every limb asks how far it is from
// the eye and moves the corners that are not needed there onto their neighbors, a
// little at a time, so the picture depends on the eye alone and never on the list.

import type { ProgramText } from "../../gl/program.ts";
import { HIDDEN } from "../../light/text/hidden.ts";
import { VERSION } from "../../light/text/index.ts";
import { FAINT, FLAT, HOW, LEAVES, STRAY } from "../limbs/measure.ts";
import { NO_PIXELS, paintedPixels, partedPixels } from "./paint.ts";
import { STAND, TURN_STAND, placeStand, readStand } from "./stand.ts";
import { WORDS } from "./words.ts";

const HEAD = /* glsl */ `${VERSION}
uniform mat4 uViewProj;
uniform vec2 uReach;
uniform vec3 uEye;
layout(location = 9) in float aDrape;
// Quads in a block.
uniform int uQuads;
${STAND}${WORDS}`;

/** The axes a ring's turn may be measured from. */
const AXIS = `vec3(${[0.31, 0.12, 0.94].map((v) => (v / Math.hypot(0.31, 0.12, 0.94)).toFixed(9)).join(", ")})`;

/** Finds the block of a corner, its place there, and the head of its piece. What a list lacks folds to nothing. */
const BLOCK = /* glsl */ `
  int corners = 2*uQuads + 2, block = gl_VertexID/corners, slot = gl_VertexID%corners, at = int(aList.x) + block;
  if (block >= int(aList.y >> 1)) return false;
  uvec2 pair = texel(at >> 1);
  uint b = (at & 1) == 0 ? pair.x : pair.y;
  int id = int(b & 4095u), taken = int((b >> 12) & 7u), rung = int(b >> 17)*uQuads + (slot >> 1);
  uint kind = (b >> 15) & 3u;
  uvec2 w0 = word(id*4), w1 = word(id*4 + 1), w2 = word(id*4 + 2), w3 = word(id*4 + 3);
  S.origin = (vec3(bits(w0, 0, 20), bits(w0, 20, 20), bits(w0, 40, 20)) - 524288.)/1024.;
  S.size = exp2(vec3(bits(w2, 0, 8), bits(w2, 8, 8), bits(w2, 16, 8))/14. - 10.);
  vec2 wide = unpackHalf2x16(w2.y);
  S.radius = wide.x;
  S.reach = wide.y;`;

const HEAD_OF_PIECE = /* glsl */ `
  uint ref = bits(w0, 62, 2);
  S.ref = ref == 0u ? ${AXIS} : ref == 1u ? vec3(1., 0., 0.) : ref == 2u ? vec3(0., 1., 0.) : vec3(0., 0., 1.);
  S.form = int(bits(w0, 60, 2));
  S.ring = int(bits(w1, 0, 20));
  S.n = int(bits(w1, 20, 6)) + 1;
  S.sides = int(bits(w1, 32, 7)) + 1;
  S.least = part(w1, 45, 5);
  S.span = float(bits(w1, 50, 6))/63.;
  S.from = int(bits(w3, 56, 6));
  S.to = int(bits(w1, 56, 6));
  // How often the sides and the rings were halved for this list.
  ivec2 done = ivec2(0);
  for (int i = 0; i < taken; i++) {
    int h = int(bits(w3, i*8, 2));
    done += ivec2(h & 1, h >> 1);
  }`;

/** As wide as the limb was with its corners, on the mean. */
const STRIP_WIDTH = /* glsl */ `
  float n = float(S.sides), wide = reach*n*sin(3.14159265/n)/3.14159265;`;

/** Of the two corners that lie beside the way \`d\` from the middle of a ring: how far out a line between them lies there, and how far along. */
const OUTLINE = /* glsl */ `
      float h = (atan(dot(d, f.b), dot(d, f.a)) - f.turn)/6.2831853;
      h = (h - floor(h))*float(S.sides);
      int k = int(h);
      vec4 a = cornerAt(f, i, k%S.sides), b = cornerAt(f, i, (k + 1)%S.sides);
      a.xyz -= f.c;
      b.xyz -= f.c;
      float za = dot(a.xyz, f.t), zb = dot(b.xyz, f.t);`;

/** Three rings and the frame of the middle one, with the side of the limb as \`eye\` sees it. */
const SIDE = /* glsl */ `
  Ring r0 = ringAt(i), rl = ringAt(max(i - 1, 0)), rh = ringAt(min(i + 1, S.n - 1));
  Frame f = frameOf(rl, r0, rh);
  vec3 to = eye - f.c, side = cross(f.t, to);
  float l = length(side), reach = f.radius, along = 0.;
  side = l > 1e-3*length(to) ? side/l : f.a;`;

const SEEN = /* glsl */ `
uniform float uStray; // meters for each meter from the eye
out vec3 vP, vN;
out float vTone, vCover;
flat out uint vWM;

// A direction from two bytes.
vec3 facing(uint a, uint b) {
  vec2 o = vec2(float(a), float(b))/127.5 - 1.;
  vec3 v = vec3(o, 1. - abs(o.x) - abs(o.y));
  float t = max(-v.z, 0.);
  v.xy += vec2(v.x >= 0. ? -t : t, v.y >= 0. ? -t : t);
  return normalize(v);
}

Corner roundAt(int i, int k) {
  Ring r0 = ringAt(i), rl = ringAt(max(i - 1, 0)), rh = ringAt(min(i + 1, S.n - 1));
  Frame f = frameOf(rl, r0, rh);
  vec4 q = cornerAt(f, i, k);
  Corner c = Corner(q.xyz, vec3(0.), r0.c, q.w, girthOf(rl, r0, rh));
  if (S.form == 0) {
    // A round ring is lit as a cone, each of the triangles that meet at a corner counted by its area.
    float la = distance(rh.c, r0.c), lb = distance(r0.c, rl.c);
    vec3 o = (q.xyz - f.c)/max(f.radius, 1e-6);
    float wa = 2.*r0.radius + rh.radius, wb = 2.*r0.radius + rl.radius;
    c.n = normalize(o*(wa*la + wb*lb) + f.t*(wa*(r0.radius - rh.radius) + wb*(rl.radius - r0.radius))
      + cross(f.t, o)*tan(3.14159265/float(S.sides))*(rl.radius*lb - rh.radius*la));
  } else {
    int count = S.n*S.sides, j = i*S.sides + k;
    uvec2 w = word(S.ring + S.n + (S.form == 1 ? (count + 7) >> 3 : S.form == 2 ? (count + 1) >> 1 : count) + (j >> 2));
    c.n = facing(bits(w, (j & 3)*16, 8), bits(w, (j & 3)*16 + 8, 8));
  }
  return c;
}

// How much wider a ring is drawn once some of its corners are gone, so that it keeps its mean width.
float widened(int j) {
  float s = float(S.sides), t = float((S.sides + (1 << j) - 1) >> j);
  return j == 0 ? 1. : s*sin(3.14159265/s)/(t*sin(3.14159265/t));
}

// One edge of the strip, s = 1 or -1: the outline on that side as the eye sees it. It lies nearly as far to the front as the limb was round, so that strokes of its far side and those merged inside it stay hidden.
Corner stripAt(int i, float s, vec3 eye) {${SIDE}
  float tone = f.tone;
  if (S.form != 0) {
    vec3 d = side*s;${OUTLINE}
      reach = mix(length(a.xyz - f.t*za), length(b.xyz - f.t*zb), h - float(k));
      along = mix(za, zb, h - float(k));
      tone = mix(a.w, b.w, h - float(k));
  }${STRIP_WIDTH}
  vec3 front = cross(side, f.t);
  return Corner(f.c + side*s*wide + f.t*along + front*wide*.8, side*s + front*.55, r0.c, tone, girthOf(rl, r0, rh));
}

// Which edge of the strip a corner goes to.
float edgeOf(int i, vec3 p, vec3 eye) {
  vec3 c = ringAt(i).c, t = ringAt(min(i + 1, S.n - 1)).c - ringAt(max(i - 1, 0)).c;
  return dot(p - c, cross(t, eye - c)) < 0. ? -1. : 1.;
}

// A corner with the sides halved j times, as far as it has gone into the strip.
Corner drawnAt(int i, int k, int j, float flat_, vec3 eye) {
  Corner c;
  bool few = flat_ > 0. && keptOf(S.sides, j) <= ${FLAT.sides};
  if (few && flat_ >= 1.) {
    Frame f = frameOf(ringAt(max(i - 1, 0)), ringAt(i), ringAt(min(i + 1, S.n - 1)));
    return stripAt(i, edgeOf(i, cornerAt(f, i, k).xyz, eye), eye);
  }
  c = roundAt(i, k);
  float edge = few ? edgeOf(i, c.p, eye) : 1.;
  c.p = c.mid + (c.p - c.mid)*widened(j);
  if (few) {
    Corner d = stripAt(i, edge, eye);
    c.p = mix(c.p, d.p, flat_);
    c.n = mix(normalize(c.n), normalize(d.n), flat_);
    c.tone = mix(c.tone, d.tone, flat_);
  }
  return c;
}

// Fills c and N, or says that nothing is to be seen. The eye and what comes back are in the thing's own meters.
bool sweep(vec3 eye, float sc, float cy, float sy, float slopeX, float slopeZ, out Corner c, out vec3 N) {
  vCover = 1.;${BLOCK}
  vec3 lCen = S.origin + S.size*0.5;
  vec3 wRot = vec3(lCen.x*cy + lCen.z*sy, lCen.y, -lCen.x*sy + lCen.z*cy)*sc;
  float occDw = (aDrape <= 0.0 || aDrape > 99.0) ? 1.0 : (1.0 - smoothstep(0.0, aDrape*sc, wRot.y));
  wRot.y += (slopeX*wRot.x + slopeZ*wRot.z)*occDw;
  float wRad = (length(S.size)*0.5 + S.radius + 0.35)*sc*(1.0 + abs(slopeX) + abs(slopeZ));
  vec3 wPos = wRot + aInstPosScale.xyz;
  vec4 wClip = uViewProj*vec4(wPos, 1.);
  vec2 wPast = 1.05*wClip.w + wRad*uReach;
  if (wClip.w < -wRad || abs(wClip.x) > wPast.x || abs(wClip.y) > wPast.y || occHidden(wPos, wRad)) return false;${HEAD_OF_PIECE}
  // How far it may stray here, and so how much of the grid it may give up.
  vec3 low = S.origin - eye, off = max(max(low, -low - S.size), 0.);
  float stray = uStray*max(length(off) - S.radius, 0.), half_ = stray*${(0.5 / STRAY.pixels).toFixed(6)};
  float flat_ = smoothstep(${(FLAT.narrow * 0.67).toFixed(4)}, ${FLAT.narrow.toFixed(4)}, stray/S.radius);

  // Which corner of the drawn grid this is.
  int span = S.to - S.from, K = keptOf(S.sides, done.x), rows = keptOf(span, done.y), row, k = 0;
  bool strip = kind == ${HOW.strip}u;
  float edge = (slot & 1) == 0 ? -1. : 1.;
  if (strip) row = min(rung, rows);
  else {
    int across = kind == ${HOW.whole}u ? K : min(K, (K >> 1) + 2 + (K >> 3));
    rung = min(rung, rows*(across + 1) - 1);
    int band = rung/(across + 1), step = rung%(across + 1);
    row = band + (slot & 1);
    if (across < K) {
      // The half that faces the eye begins at one corner for the whole band.
      int at = S.from + min(band << done.y, span);
      Frame f = frameOf(ringAt(max(at - 1, 0)), ringAt(at), ringAt(min(at + 1, S.n - 1)));
      vec3 to = eye - f.c;
      float h = (atan(dot(to, f.b), dot(to, f.a)) - f.turn)/6.2831853;
      step += int(floor((h - floor(h))*float(S.sides)/float(1 << done.x) - .5*float(across) + .5)) + K;
    }
    k = (step%K) << done.x;
  }
  int i = min(row << done.y, span);

  int j = 0, halve = 0;
  ivec2 have = ivec2(0);
  float past = 0., next = 0.;
  bool last = false;
  for (; j < 7; j++) {
    halve = int(bits(w3, j*8, 2));
    next = 1e-4*exp2(float(bits(w3, j*8 + 2, 6))/4.);
    if (halve == 0) {
      last = true;
      // Free limbs stay longer, and those of a tree in winter do not when they are far.
      if (bits(w3, 62, 1) == 1u)
        next /= mix(${LEAVES.free.toFixed(6)}, ${LEAVES.bare.toFixed(6)}, (aList.y & 1u) == 1u ? 0. : smoothstep(${FAINT.join(", ")}, stray));
      break;
    }
    if (stray < next && j >= taken) break;
    have += ivec2(halve & 1, halve >> 1);
    past = next;
    if ((halve & 1) == 1) {
      k = fold(k, have.x, S.sides);
      if (k == S.sides) k = 0;
    }
    if (halve >= 2) i = fold(i, have.y, span);
  }
  float start = max(past, next*(last ? .7 : .5)), m = clamp((stray - start)/max(1e-6, next - start), 0., 1.);
  if (strip) c = stripAt(S.from + i, edge, eye);
  else c = drawnAt(S.from + i, k, have.x, flat_, eye);
  if (last) {
    // The limbs of a tree are often equally thin. Each begins to go at its own moment, or they would all go in one step.
    vCover = 1. - clamp((stray*(1. + .4*fract(float(id)*.6180339887)) - start)/max(1e-6, next - start), 0., 1.);
    if (vCover <= .001) return false;
  } else if (m > 0.) {
    int k2 = k, i2 = i;
    if ((halve & 1) == 1) {
      k2 = fold(k, have.x + 1, S.sides);
      if (k2 == S.sides) k2 = 0;
    }
    if (halve >= 2) i2 = fold(i, have.y + 1, span);
    if (k2 != k || i2 != i || (halve & 1) == 1) {
      Corner d;
      if (strip) d = stripAt(S.from + i2, edge, eye);
      else d = drawnAt(S.from + i2, k2, have.x + (halve & 1), flat_, eye);
      c = Corner(mix(c.p, d.p, m), mix(c.n, d.n, m), mix(c.mid, d.mid, m), mix(c.tone, d.tone, m), mix(c.girth, d.girth, m));
    }
  }
  // Nothing is drawn thinner than a pixel. What is thinner keeps that width and grows paler, so a twig neither breaks into dots nor leaves before what it holds.
  // Retained support limbs (free == 1) stay above the 4x MSAA coverage floor until their own fade-out begins.
  float thin = max(c.girth, 1e-4)/half_;
  if (thin < 1.) {
    c.p = c.mid + (c.p - c.mid)/thin;
    float floorCover = (bits(w3, 62, 1) == 1u && (!last || vCover > 0.99)) ? 0.42 : 0.0;
    vCover *= max(thin, floorCover);
  }
  N = normalize(c.n);
  if (bits(w1, 29, 1) == 1u) {
    // The light turns smoothly from a limb to the wood it grows from, so no seam shows.
    uvec2 g = word(S.ring - 1);
    float r = 1e-3*exp2(float(bits(g, 36, 10))/64.);
    vec3 way = facing(bits(g, 48, 8), bits(g, 56, 8));
    vec3 q = c.p - ringAt(0).c - (vec3(part(g, 0, 12), part(g, 12, 12), part(g, 24, 12))*2. - 1.)*r*vec4(4., 16., 128., 1024.)[bits(g, 46, 2)];
    q -= way*dot(q, way);
    N = normalize(mix(N, normalize(q), (1. - smoothstep(.9, 2.6, length(q)/r))*.85));
  }
  c.tone += part(w2, 24, 8) - .6;
  // Light thrown back by the grass.
  if (bits(w1, 26, 1) == 1u)
    c.tone += .11*(1. - smoothstep(-.75, .25, dot(N, vec3(-.7446, 0., .6675)))) + .03*(1. - smoothstep(-.9, .2, N.y));
  // Its ramp goes with its palettes.
  vWM = bits(w1, 39, 6) << 8u;
  return true;
}

void main() {${readStand(true)}
  vec3 e = (uEye - aInstPosScale.xyz)/sc;
  Corner c;
  vec3 nm;
  if (!sweep(vec3(e.x*cy - e.z*sy, e.y, e.x*sy + e.z*cy), sc, cy, sy, slopeX, slopeZ, c, nm)) {
    gl_Position = vec4(2., 2., 2., 1.);
    return;
  }
  vec3 at = c.p;${placeStand("aDrape")}
  vP = p;${TURN_STAND}
  vTone = c.tone;
  vWM |= (uint(palA + .5) & 15u) | ((uint(palB + .5) & 15u) << 4u) | (uint(palW*262143. + .5) << 14u);
  gl_Position = uViewProj*vec4(vP, 1.);
}
`;

const SHADE = /* glsl */ `
// The outline looks a little to both sides, so that no knot is missing from it.
vec4 stripAt(int i, float s, vec3 eye) {${SIDE}
  if (S.form != 0) {
    reach = 0.;
    for (int e = -1; e < 2; e++) {
      float lean = float(e)*.5236;
      vec3 d = cos(lean)*side*s + sin(lean)*cross(side, f.t);${OUTLINE}
      float out_ = mix(length(a.xyz - f.t*za), length(b.xyz - f.t*zb), h - float(k))*cos(lean);
      if (out_ > reach) {
        reach = out_;
        along = mix(za, zb, h - float(k));
      }
    }
  }${STRIP_WIDTH}
  return vec4(f.c + side*s*wide + f.t*along, 1.);
}

bool sweep(vec3 eye, out vec3 p) {${BLOCK}${HEAD_OF_PIECE}
  const float stray = ${STRAY.shade.toFixed(6)};
  int span = S.to - S.from, i = min(min(rung, keptOf(span, done.y)) << done.y, span);
  float edge = (slot & 1) == 0 ? -1. : 1.;
  int j = 0, halve = 0, have = 0;
  float past = 0., next = 0.;
  bool last = false;
  for (; j < 7; j++) {
    halve = int(bits(w3, j*8, 2));
    next = 1e-4*exp2(float(bits(w3, j*8 + 2, 6))/4.);
    if (halve == 0) {
      last = true;
      next /= ${LEAVES.shade.toFixed(6)};
      break;
    }
    if (stray < next && j >= taken) break;
    have += halve >> 1;
    past = next;
    if (halve >= 2) i = fold(i, have, span);
  }
  float start = max(past, next*(last ? .7 : .5)), m = clamp((stray - start)/max(1e-6, next - start), 0., 1.);
  if (last && 1. - clamp((stray*(1. + .4*fract(float(id)*.6180339887)) - start)/max(1e-6, next - start), 0., 1.) <= .001) return false;
  p = stripAt(S.from + i, edge, eye).xyz;
  if (!last && m > 0. && halve >= 2) p = mix(p, stripAt(S.from + fold(i, have + 1, span), edge, eye).xyz, m);
  return true;
}

void main() {${readStand(false)}
  vec3 e = (uEye - aInstPosScale.xyz)/sc, at;
  if (!sweep(vec3(e.x*cy - e.z*sy, e.y, e.x*sy + e.z*cy), at)) {
    gl_Position = vec4(2., 2., 2., 1.);
    return;
  }${placeStand("aDrape")}
  gl_Position = uViewProj*vec4(p, 1.);
}
`;

export const LIMB_TEXT: ProgramText = {
  label: "limbs",
  vertex: HEAD + HIDDEN + SEEN,
  fragment: paintedPixels("limb"),
};

/** Which parts limbs are, in the place of their colors. */
export const LIMB_PART_TEXT: ProgramText = {
  ...LIMB_TEXT,
  label: "the parts of limbs",
  fragment: partedPixels("limb"),
};

/** The shadow of limbs, as the sun sees them. */
export const LIMB_SHADE_TEXT: ProgramText = {
  label: "the shadow of limbs",
  vertex: HEAD + SHADE,
  fragment: NO_PIXELS,
};
