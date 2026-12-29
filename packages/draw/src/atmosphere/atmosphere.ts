// Living atmosphere: biome-, time-, and wind-aware sunlit petals and pollen drifting in
// loose breeze pockets by day, warm sparse amber fireflies hovering low over lush ground
// at night, soft painterly smoke wisps rising from inhabited chimneys, and distant soaring
// birds gliding high across daytime and dusk skies. Everything advances purely on the GPU
// from `uTime`, with zero per-frame CPU uploads and seamless camera-centered wrapping so
// nothing pops while walking.

import { type Vec3, add, scale, turnY } from "@gaia/numbers";
import type { Stand } from "@gaia/pieces";
import { Program, type ProgramText } from "../gl/program.ts";
import { VERSION } from "../light/text/index.ts";
import { textureOf } from "../light/texture.ts";
import type { Eye } from "../view/camera.ts";
import type { Drawn, Frame } from "../view/frame.ts";

type Gl = WebGL2RenderingContext;

/** Where a chimney opens to the sky in world meters, with its scale and deterministic seed. */
export interface ChimneyVent {
  readonly at: Vec3;
  readonly scale: number;
  readonly seed: number;
}

/** Baked world-space terrain elevation and lush-land mask for habitat-aware motes. */
export interface MoteHabitat {
  /** Points along each side of the square habitat grid (e.g. 128). */
  readonly n: number;
  /** World meters covered along X and Z, centered on (0, 0). */
  readonly span: number;
  /** Minimum sampled rough terrain height (meters). */
  readonly minY: number;
  /** Height range `max(1, maxY - minY)` (meters). */
  readonly rangeY: number;
  /** `n * n * 2` RG8 bytes: R = normalized rough elevation, G = lush land mask. */
  readonly data: Uint8Array;
}

/** Ambient drifting motes organized as 12 loose breeze pockets × 15 motes. */
const MOTE_POCKETS = 12;
const MOTES_PER_POCKET = 15;
const MOTE_COUNT = MOTE_POCKETS * MOTES_PER_POCKET;
/** Distant soaring birds organized as 4 small loose gliding arcs × 4 birds. */
const BIRD_FLOCKS = 4;
const BIRDS_PER_FLOCK = 4;
const BIRD_COUNT = BIRD_FLOCKS * BIRDS_PER_FLOCK;
/** How many billowing watercolor puffs rise from each inhabited chimney. */
const PUFFS_PER_VENT = 22;
/** Maximum inhabited chimneys drawn simultaneously in one instanced call. */
const MAX_VENTS = 64;

/** Transforms local chimney mouths on a thing to world space for one standing instance. */
export function chimneysAt(
  mouths: readonly Vec3[],
  stand: Pick<Stand, "at" | "scale" | "yaw">,
  seedBase = 0,
): ChimneyVent[] {
  return mouths.map((local, i) => {
    const at = add(scale(turnY(local, stand.yaw), stand.scale), stand.at);
    const h = Math.abs(
      Math.sin((at[0] + i * 17.3) * 12.9898 + (at[2] + seedBase) * 78.233) *
        43758.5453,
    );
    return { at, scale: stand.scale, seed: h - Math.floor(h) };
  });
}

/** Camera right and up basis vectors in world space (matching `camera.ts`). */
function basisOf({ yaw, pitch, roll = 0 }: Eye): {
  readonly right: Vec3;
  readonly up: Vec3;
} {
  const [a, b] = [Math.cos(pitch), Math.sin(pitch)];
  const [c, d] = [Math.cos(yaw), Math.sin(yaw)];
  const [e, f] = [Math.cos(roll), Math.sin(roll)];
  return {
    right: [c * e + d * f * b, a * f, c * b * f - d * e],
    up: [d * e * b - c * f, a * e, d * f + c * e * b],
  };
}

/** Low-discrepancy Halton-like sequence so ambient motes fill space evenly without clumping. */
function halton(index: number, base: number): number {
  let result = 0;
  let f = 1 / base;
  let i = index;
  while (i > 0) {
    result += f * (i % base);
    i = Math.floor(i / base);
    f /= base;
  }
  return result;
}

const fract = (x: number): number => x - Math.floor(x);

/** Builds 180 ambient motes clustered into 12 loose breeze pockets × 15 motes. */
function moteInstances(): Float32Array {
  const data = new Float32Array(MOTE_COUNT * 5);
  for (let i = 0; i < MOTE_COUNT; i++) {
    const pocket = Math.floor(i / MOTES_PER_POCKET);
    const local = i % MOTES_PER_POCKET;
    const k = i + 1;
    const px = halton(pocket + 1, 2);
    const py = halton(pocket + 1, 3);
    const pz = halton(pocket + 1, 5);
    const u1 = Math.max(1e-4, halton(k, 13));
    const u2 = halton(k, 17);
    const radius = Math.min(2.2, Math.sqrt(-2 * Math.log(u1))) * 0.043;
    const angle = 2 * Math.PI * u2;
    const ox = radius * Math.cos(angle);
    const oz = radius * Math.sin(angle);
    const oy = (halton(k, 19) + halton(local + 1, 23) - 1) * 0.14;
    const base = i * 5;
    data[base] = fract(px + ox);
    data[base + 1] = fract(py + oy);
    data[base + 2] = fract(pz + oz);
    data[base + 3] = halton(k, 7);
    data[base + 4] = halton(pocket + 1, 11);
  }
  return data;
}

/** Four well-separated high-altitude thermal centers (normalized tile XZ, altitude m, orbit radius m). */
const FLOCK_SEEDS: readonly (readonly [number, number, number, number])[] = [
  [0.24, 0.27, 25, 20],
  [0.74, 0.29, 33, 23],
  [0.28, 0.72, 41, 18],
  [0.73, 0.71, 49, 24],
];

/** Builds 16 distant soaring birds in 4 small loose gliding arcs (8 floats per instance). */
function birdInstances(): Float32Array {
  const data = new Float32Array(BIRD_COUNT * 8);
  for (let i = 0; i < BIRD_COUNT; i++) {
    const flock = Math.floor(i / BIRDS_PER_FLOCK);
    const slot = i % BIRDS_PER_FLOCK;
    const [fx, fz, alt, radius] = FLOCK_SEEDS[flock] as readonly [
      number,
      number,
      number,
      number,
    ];
    const k = i + 1;
    // Loose gliding echelon/arc behind the flock leader with organic spacing.
    const trail = slot * 0.145 + (halton(k, 7) - 0.5) * 0.04;
    const lateral =
      ((slot % 2 === 0 ? 1 : -1) * (0.9 + slot * 0.95) +
        (halton(k, 11) - 0.5) * 1.1) *
      (flock % 2 === 0 ? 1 : -1);
    const vertical = (halton(k, 13) - 0.5) * 5.2;
    const seed = halton(k, 5);
    const base = i * 8;
    data[base] = fx;
    data[base + 1] = fz;
    data[base + 2] = alt;
    data[base + 3] = radius;
    data[base + 4] = trail;
    data[base + 5] = lateral;
    data[base + 6] = vertical;
    data[base + 7] = seed;
  }
  return data;
}

const MOTES_TEXT: ProgramText = {
  label: "living atmosphere motes",
  vertex: /* glsl */ `${VERSION}
precision highp sampler2DArray;
layout(location = 0) in vec4 aMote;
layout(location = 1) in float aPocket;
uniform mat4 uViewProj;
uniform vec3 uEye, uCamRight, uCamUp, uBeam, uSun;
uniform vec4 uGlow, uHabitatInfo, uCloudInfo, uPalMapInfo;
uniform vec4 uGlade[4], uGladeW;
uniform float uTime, uDrySpan, uDull;
uniform sampler2D uDry, uNoise, uCloudTex, uHabitat;
uniform sampler2DArray uPalMap;
out vec2 vUV;
out float vNight, vGolden, vAlpha, vSeed, vPulse, vFloral;

void main() {
  float seed = aMote.w;
  float beamG = uBeam.g > 0.0 ? uBeam.g : 1.0;
  // Fireflies strictly dusk -> blue hour -> night (0 at dawn where beamG=0.68, 0.36 at dusk 0.55, 1.0 at blue/night).
  float fireflyHour = smoothstep(0.64, 0.40, beamG);
  float dayHour = 1.0 - smoothstep(0.68, 0.44, beamG);
  // Golden/slanting light: noon has uGlow.a=0.30 & uSun.y=0.64 -> ~0.0; morning/late/dusk -> 0.55..1.0.
  float glowWarm = smoothstep(0.34, 0.72, uGlow.a);
  float lowSun = smoothstep(0.56, 0.22, uSun.y);
  float dayWarmth = max(glowWarm, lowSun) * (1.0 - 0.85 * uDull);

  // Seamless camera-centered toroidal XZ volume with wind-synced drift.
  vec3 span = mix(vec3(36.0, 5.2, 36.0), vec3(30.0, 1.65, 30.0), fireflyHour);
  const vec2 windDir = vec2(0.86, -0.50);
  float spd = 0.85 + 0.35 * aPocket;
  vec2 driftXZ = mix(windDir * 1.15, windDir * 0.08, fireflyHour) * uTime * spd;
  vec2 relXZ = (fract(aMote.xz + (driftXZ - uEye.xz) / span.xz) - 0.5) * span.xz;
  vec3 p;
  p.xz = uEye.xz + relXZ;

  float ph = seed * 62.831853;
  float t1 = uTime * (0.85 + 0.45 * fract(seed * 5.17)) + ph;
  float t2 = uTime * (0.62 + 0.38 * fract(seed * 9.31)) + ph * 1.37;
  p.x += sin(t1 + aMote.y * 4.2) * mix(0.65, 0.95, fireflyHour);
  p.z += cos(t1 * 0.92 + ph * 0.6) * mix(0.65, 0.95, fireflyHour);

  // Terrain-anchored elevation & water/cliff/path exclusion via baked RG8 habitat texture.
  vec2 hab = uHabitatInfo.w > 0.5
    ? textureLod(uHabitat, p.xz / uHabitatInfo.x + 0.5, 0.0).rg
    : vec2(0.0, 1.0);
  float landMask = smoothstep(0.25, 0.78, hab.g);
  float groundY = uHabitatInfo.w > 0.5
    ? uHabitatInfo.y + hab.r * uHabitatInfo.z
    : uEye.y - 1.5;
  // Day petals/pollen: 0.7m..5.8m above terrain; night fireflies: strictly low 0.30m..1.85m above grass.
  float hFrac = fract(aMote.y + (fireflyHour > 0.5 ? 0.0 : -0.025 * uTime * spd));
  p.y = groundY + mix(0.7 + hFrac * 5.1, 0.30 + hFrac * hFrac * 1.55, fireflyHour)
    + cos(t2) * mix(0.24, 0.22, fireflyHour);

  // Strict vitality + water + biome gating: zero motes over dry/ruined land (dry >= 0.58) or water/cliffs.
  float dry = uDrySpan > 0.0 ? textureLod(uDry, p.xz / uDrySpan + 0.5, 0.0).r : 0.0;
  float lush = (1.0 - smoothstep(0.24, 0.58, dry)) * landMask;
  if (lush < 0.05) {
    gl_Position = vec4(2.0);
    return;
  }

  // Country weights from uPalMap: layer 0 = [garden, forest, moor, orchard], layer 1 = [lake, hill, 0, 0].
  float floralBiome = 0.4;
  float meadowBiome = 0.85;
  if (uPalMapInfo.z > 0.0) {
    vec2 palUV = (p.xz - uPalMapInfo.xy) * uPalMapInfo.z + 0.5;
    vec4 w0 = textureLod(uPalMap, vec3(palUV, 0.0), 0.0);
    vec4 w1 = uPalMapInfo.w > 1.5 ? textureLod(uPalMap, vec3(palUV, 1.0), 0.0) : vec4(0.0);
    floralBiome = clamp(w0.a * 1.0 + w0.r * 0.85, 0.0, 1.0);
    meadowBiome = clamp(
      w0.r * 0.95 + w0.a * 1.0 + w0.g * 0.55 + w1.g * 0.45 + w0.b * 0.12 + w1.r * 0.18,
      0.0,
      1.0
    );
  }
  // Subtle cottage/garden affinity for night fireflies via uGlade[4].
  float nearHome = 0.0;
  for (int i = 0; i < 4; i++) {
    if (uGladeW[i] > 0.0) {
      float gd = length((p.xz - uGlade[i].xy) / max(uGlade[i].zw, vec2(8.0)));
      nearHome = max(nearHome, (1.0 - smoothstep(0.8, 2.2, gd)) * uGladeW[i]);
    }
  }

  vec3 toMote = p - uEye;
  float distXZ = length(toMote.xz);
  float dist3D = length(toMote);
  float nearLo = mix(2.6, 1.8, fireflyHour);
  float nearHi = mix(5.2, 4.0, fireflyHour);
  float edgeFade = smoothstep(span.x * 0.49, span.x * 0.28, distXZ)
    * smoothstep(14.0, 6.0, abs(toMote.y))
    * smoothstep(nearLo, nearHi, dist3D);

  // Slow global breeze breath (~22-30s) + traveling gust pockets + cloud-sun pool + backlight scatter.
  float breathRaw = 0.5 + 0.34 * sin(uTime * 0.21 + aPocket * 3.1) + 0.16 * sin(uTime * 0.083 + 1.7);
  float breath = smoothstep(0.46, 0.80, breathRaw);
  vec2 gustUV = p.xz * 0.013 - windDir * (uTime * 0.030);
  float gustN = textureLod(uNoise, gustUV, 0.0).r * 0.65
    + textureLod(uNoise, p.xz * 0.026 - windDir * (uTime * 0.052) + 0.31, 0.0).g * 0.35;
  float gustPocket = smoothstep(0.52, 0.82, gustN) * breath;
  float cloudSun = uCloudInfo.z > 0.0
    ? textureLod(uCloudTex, (p.xz - uCloudInfo.xy) * uCloudInfo.z + 0.5, 0.0).r
    : 1.0;
  float inSun = smoothstep(0.36, 0.70, cloudSun);
  vec3 viewDir = toMote / max(dist3D, 1e-4);
  vec3 sunDir = length(uSun) > 1e-4 ? normalize(uSun) : vec3(0.0, 1.0, 0.0);
  float scatter = 0.45 + 0.55 * pow(max(dot(viewDir, sunDir), 0.0), 2.5);

  float dayBudget = lush * meadowBiome * mix(0.22, 0.85, dayWarmth) * gustPocket;
  float dayAlpha = dayHour * inSun * mix(0.16, 0.54, dayWarmth) * scatter
    * smoothstep(0.0, 0.25, dayBudget - seed * 0.65);

  // Sparse warm amber-gold night fireflies with real dark rests between glows (0.0 floor).
  float nightCap = lush * clamp(meadowBiome * 0.65 + nearHome * 0.45, 0.0, 1.0) * 0.55;
  float ffWave = sin(uTime * (0.75 + 0.55 * fract(seed * 7.13)) + ph);
  float ffPulse = pow(max(0.0, ffWave), 3.2);
  float nightAlpha = fireflyHour * ffPulse * 0.78 * step(seed, nightCap);

  vNight = fireflyHour;
  vGolden = dayWarmth;
  vFloral = floralBiome;
  vPulse = ffPulse;
  vSeed = seed;
  vAlpha = edgeFade * max(dayAlpha, nightAlpha);
  if (vAlpha < 0.015) {
    gl_Position = vec4(2.0);
    return;
  }

  vec2 corner = vec2((gl_VertexID & 1) != 0 ? 1.0 : -1.0, (gl_VertexID & 2) != 0 ? 1.0 : -1.0);
  vUV = corner;

  float isPetal = step(0.35, floralBiome) * step(seed, 0.42);
  float spin = (uTime * (1.4 + 2.0 * fract(seed * 11.3)) + ph) * (1.0 - fireflyHour);
  float cs = cos(spin), sn = sin(spin);
  vec2 rotC = vec2(corner.x * cs - corner.y * sn, corner.x * sn + corner.y * cs);

  float flutter = mix(1.0, 0.45 + 0.55 * abs(cos(uTime * 2.1 + ph)), isPetal * (1.0 - fireflyHour));
  float sizeJit = 0.82 + 0.36 * fract(seed * 29.3);
  vec2 daySz = mix(vec2(0.022, 0.022), vec2(0.036, 0.020 * flutter), isPetal);
  vec2 nightSz = vec2(0.055, 0.055) * (0.72 + 0.35 * ffPulse);
  vec2 sz = mix(daySz, nightSz, fireflyHour) * sizeJit;

  vec3 wp = p + uCamRight * (rotC.x * sz.x) + uCamUp * (rotC.y * sz.y);
  gl_Position = uViewProj * vec4(wp, 1.0);
}
`,
  fragment: /* glsl */ `${VERSION}
in vec2 vUV;
in float vNight, vGolden, vAlpha, vSeed, vPulse, vFloral;
uniform vec3 uBeam;
uniform vec4 uGlow;
out vec4 fragColor;

void main() {
  float r = length(vUV);
  if (r > 1.0) discard;

  // Day: orchard/garden curved tumbling petal OR delicate sunlit meadow pollen.
  float isPetal = step(0.35, vFloral) * step(vSeed, 0.42);
  vec2 pv = vUV;
  pv.y += 0.16 * (pv.x * pv.x - 0.3);
  float petalDist = length(vec2(pv.x * 0.92, pv.y * 1.28));
  float petalA = smoothstep(0.95, 0.30, petalDist);
  float pollenA = exp(-r * r * 3.8);
  float dayShape = mix(pollenA, petalA, isPetal);

  // Warm sunlit cream/honey/soft blush (never stark flat white).
  vec3 blush = vec3(0.97, 0.87, 0.84);
  vec3 cream = vec3(0.98, 0.93, 0.80);
  vec3 honey = vec3(0.98, 0.90, 0.66);
  vec3 petalCol = vSeed < 0.22 ? blush : cream;
  vec3 dayCol = mix(honey, petalCol, isPetal);
  vec3 beam = uBeam.g > 0.0 ? uBeam : vec3(1.0);
  vec3 lightTint = mix(beam, uGlow.rgb * 1.08, 0.55 * vGolden);
  dayCol *= mix(vec3(1.0), lightTint, 0.55);

  // Night: warm Ghibli amber-gold firefly core + soft warm amber halo (no neon lime or HDR clipping).
  float core = exp(-r * r * 18.0);
  float halo = exp(-r * r * 4.2);
  float fireflyShape = clamp(core * 0.90 + halo * 0.48, 0.0, 1.0);
  vec3 haloCol = vec3(0.92, 0.68, 0.24);
  vec3 coreCol = vec3(1.00, 0.91, 0.56);
  vec3 nightCol = mix(haloCol, coreCol, clamp(core * 1.15 + vPulse * 0.22, 0.0, 1.0));

  vec3 col = mix(dayCol, nightCol, vNight);
  float a = mix(dayShape, fireflyShape, vNight) * vAlpha;
  if (a < 0.008) discard;
  fragColor = vec4(col, a);
}
`,
};

const SMOKE_TEXT: ProgramText = {
  label: "living chimney smoke",
  vertex: /* glsl */ `${VERSION}
layout(location = 0) in vec4 aVent; // xyz = chimney mouth in world meters, w = chimney seed
layout(location = 1) in vec2 aPuff; // x = scale, y = puff fraction [0..1)
uniform mat4 uViewProj;
uniform vec3 uEye, uCamRight, uCamUp;
uniform float uTime, uDrySpan;
uniform sampler2D uDry;
out vec2 vUV;
out float vAge, vAlpha, vSeed;

void main() {
  vec3 base = aVent.xyz;
  float seed = aVent.w;
  float sc = aPuff.x;
  float dist = distance(base, uEye);
  float dry = uDrySpan > 0. ? textureLod(uDry, base.xz/uDrySpan + 0.5, 0.).r : 0.;
  if (dist > 175. || dry > 0.84) {
    gl_Position = vec4(2., 2., 2., 1.);
    return;
  }

  float age = fract(uTime*0.115 + aPuff.y + seed);
  vAge = age;
  vSeed = fract(seed*17.3 + aPuff.y*31.7);

  // Buoyant upward rise curving smoothly downwind with gentle sinuous curl.
  const vec2 windDir = vec2(0.86, -0.50);
  const vec2 windPerp = vec2(0.50, 0.86);
  float curl = sin(age*6.2 - uTime*1.15 + seed*41.0)*(0.14 + 0.62*age);
  float sway2 = cos(age*4.1 - uTime*0.78 + seed*23.0)*(0.08 + 0.34*age);
  vec3 p = base;
  p.y += (0.18 + age*7.6 + 0.22*sin(age*5.2 + seed*19.0))*sc;
  p.xz += (windDir*(age*age*4.9 + age*0.85) + windPerp*curl + windDir*sway2)*sc;

  float radius = mix(0.28, 1.52, pow(age, 0.72))*sc;
  float distFade = smoothstep(175., 105., dist)*smoothstep(2.0, 5.5, dist);
  float lifeFade = smoothstep(0.0, 0.10, age)*pow(1. - age, 1.25);
  float healthFade = 1. - smoothstep(0.62, 0.84, dry);
  vAlpha = lifeFade*distFade*healthFade*0.64;
  if (vAlpha <= 0.008) {
    gl_Position = vec4(2., 2., 2., 1.);
    return;
  }

  vec2 corner = vec2((gl_VertexID & 1) != 0 ? 1. : -1., (gl_VertexID & 2) != 0 ? 1. : -1.);
  vUV = corner;

  float spin = (seed*6.283 + age*1.65*(seed > 0.5 ? 1. : -1.));
  float cs = cos(spin), sn = sin(spin);
  vec2 rotC = vec2(corner.x*cs - corner.y*sn, corner.x*sn + corner.y*cs);
  vec3 wp = p + uCamRight*(rotC.x*radius*1.12) + uCamUp*(rotC.y*radius*0.92);
  gl_Position = uViewProj*vec4(wp, 1.);
}
`,
  fragment: /* glsl */ `${VERSION}
in vec2 vUV;
in float vAge, vAlpha, vSeed;
uniform sampler2D uNoise;
uniform vec3 uBeam, uAir, uSkyLow, uSkyMid;
uniform vec4 uGlow;
out vec4 fragColor;

void main() {
  float r = length(vUV);
  if (r > 1.) discard;

  // Painterly dry-rim watercolor wash edge using Gaia's shared noise sheet.
  vec2 o = vec2(vSeed*13.7, vSeed*29.3 + vAge*0.24);
  float n = texture(uNoise, vUV*0.22 + o).g*0.64 + texture(uNoise, vUV*0.54 + o.yx).b*0.36;
  float edge = smoothstep(0.18, 0.68, (1. - r)*0.96 + (n - 0.5)*0.92)*smoothstep(1., 0.72, r);
  float a = edge*vAlpha;
  if (a < 0.006) discard;

  float beamG = uBeam.g > 0. ? uBeam.g : 1.;
  float night = clamp((0.58 - beamG)*2.5, 0., 1.);
  float evening = uGlow.a > 0. && uBeam.g > 0.
    ? clamp((1. - uBeam.b)*1.7, 0., 1.)*smoothstep(.10, 1., uBeam.r)
    : 0.;

  // Sunlit cream top vs cool sky-tinted underside by day, apricot-peach at golden hour, moonlit silver + warm hearth base at night.
  float topLight = clamp(vUV.y*0.45 + 0.55 + (n - 0.5)*0.24, 0., 1.);
  vec3 dayTop = mix(vec3(0.97, 0.95, 0.91), uSkyLow*1.06, 0.30);
  vec3 dayBelly = mix(uAir*0.90, uSkyMid*0.86, 0.35);
  vec3 col = mix(dayBelly, dayTop, topLight);

  vec3 goldTop = mix(uGlow.rgb*1.14, vec3(1.0, 0.88, 0.70), 0.45);
  vec3 goldBelly = mix(uAir*0.78, uGlow.rgb*0.72, 0.45);
  col = mix(col, mix(goldBelly, goldTop, topLight), 0.78*evening);

  vec3 nightCol = mix(uSkyMid*0.72, uSkyLow*1.12, topLight);
  // Subtle warm hearth ember glow right where smoke leaves the pot at night.
  float hearth = smoothstep(0.32, 0.0, vAge)*night;
  nightCol = mix(nightCol, vec3(0.92, 0.64, 0.38), hearth*0.45);
  col = mix(col, nightCol, night);

  fragColor = vec4(col, a);
}
`,
};

const BIRDS_TEXT: ProgramText = {
  label: "living sky birds",
  vertex: /* glsl */ `${VERSION}
layout(location = 0) in vec4 aFlock; // xy = tile XZ [0..1), z = base altitude (m), w = orbit radius (m)
layout(location = 1) in vec4 aBird;  // x = arc phase lag, y = radial offset (m), z = vertical offset (m), w = seed
uniform mat4 uViewProj;
uniform vec3 uEye, uCamRight, uCamUp, uBeam;
uniform vec4 uGlow, uHabitatInfo;
uniform float uTime, uAirK;
uniform sampler2D uHabitat;
out vec2 vUV;
out float vFlap, vAlpha, vHaze, vElev, vWarm;

void main() {
  float beamG = uBeam.g > 0.0 ? uBeam.g : 1.0;
  // Visible across dawn, full day, and golden dusk; fades smoothly through blue hour to zero at night.
  float dayVis = smoothstep(0.36, 0.56, beamG);
  if (dayVis <= 0.005) {
    gl_Position = vec4(2.0);
    return;
  }

  float seed = aBird.w;
  const float skySpan = 260.0;
  vec2 centerRelXZ = (fract(aFlock.xy - uEye.xz / skySpan) - 0.5) * skySpan;
  vec2 centerXZ = uEye.xz + centerRelXZ;

  // Gentle counter-rotating thermal figure-8 / elongated circle arcs.
  float dir = aFlock.x < 0.5 ? 1.0 : -1.0;
  float flockPhase = aFlock.x * 17.3 + aFlock.y * 29.1;
  float omega = 0.078 + 0.028 * fract(aFlock.z * 0.37);
  float theta = uTime * omega * dir + flockPhase - aBird.x * dir;
  float R = aFlock.w;

  vec2 loopPos = vec2(
    cos(theta) * R,
    sin(theta) * R * 0.72 + sin(2.0 * theta) * R * 0.18
  );
  vec2 velXZ = vec2(
    -sin(theta) * R,
    cos(theta) * R * 0.72 + 2.0 * cos(2.0 * theta) * R * 0.18
  ) * dir;
  vec2 fwd = normalize(velXZ + vec2(1e-4, 0.0));
  vec2 side = vec2(-fwd.y, fwd.x);

  // Anchor high above terrain (22..52 m) using rough elevation at the flock center so flight stays smooth.
  float groundY = uHabitatInfo.w > 0.5
    ? uHabitatInfo.y + textureLod(uHabitat, centerXZ / uHabitatInfo.x + 0.5, 0.0).r * uHabitatInfo.z
    : max(0.0, uEye.y - 2.0);
  float bob = sin(theta * 0.5 + seed * 6.283185) * 1.4;
  float alt = clamp(aFlock.z + aBird.z + bob, 22.0, 52.0);

  vec3 p;
  p.xz = centerXZ + loopPos + side * aBird.y;
  p.y = max(groundY, 0.0) + alt;

  vec3 toBird = p - uEye;
  float distXZ = length(toBird.xz);
  float dist3D = length(toBird);
  float edgeFade = smoothstep(skySpan * 0.49, skySpan * 0.37, distXZ)
    * smoothstep(18.0, 32.0, dist3D);
  vAlpha = dayVis * edgeFade * (0.76 + 0.12 * fract(seed * 19.3));
  if (vAlpha <= 0.01) {
    gl_Position = vec4(2.0);
    return;
  }

  // Natural soaring rhythm: calm glides punctuated by slow languid wingbeats.
  float cycle = uTime * (0.28 + 0.08 * fract(seed * 7.3)) + seed * 19.7;
  float burst = smoothstep(-0.15, 0.55, sin(cycle * 0.42 + seed * 6.283185));
  float beat = sin(uTime * (2.6 + 0.7 * fract(seed * 13.1)) + seed * 41.0);
  vFlap = mix(0.22 + 0.08 * sin(cycle), beat * 0.85, burst);

  float airK = uAirK > 0.0 ? uAirK : 0.0042;
  vHaze = clamp(1.0 - exp(-dist3D * airK * 1.5), 0.22, 0.72);
  vElev = smoothstep(0.05, 0.42, toBird.y / max(dist3D, 1.0));
  vWarm = smoothstep(0.36, 0.75, uGlow.a);

  vec2 corner = vec2((gl_VertexID & 1) != 0 ? 1.0 : -1.0, (gl_VertexID & 2) != 0 ? 1.0 : -1.0);
  vUV = corner;

  // Subtle turn bank and foreshortening as each bird wheels across the sky.
  float across = dot(vec3(fwd.x, 0.0, fwd.y), uCamRight);
  float bank = clamp(across * 0.22 + sin(theta) * 0.14 * dir, -0.32, 0.32);
  float cs = cos(bank), sn = sin(bank);
  float span = (0.86 + 0.32 * fract(seed * 23.7)) * mix(1.0, 0.84, abs(across) * 0.5);
  vec2 scaled = vec2(corner.x * span, corner.y * span * 0.62);
  vec2 rotC = vec2(scaled.x * cs - scaled.y * sn, scaled.x * sn + scaled.y * cs);
  vec3 wp = p + uCamRight * rotC.x + uCamUp * rotC.y;
  gl_Position = uViewProj * vec4(wp, 1.0);
}
`,
  fragment: /* glsl */ `${VERSION}
in vec2 vUV;
in float vFlap, vAlpha, vHaze, vElev, vWarm;
uniform vec3 uSkyLow, uSkyMid, uAir;
uniform vec4 uGlow;
out vec4 fragColor;

void main() {
  float ax = abs(vUV.x);
  if (ax > 0.98) discard;

  // Painterly V/M-curved gull-wing silhouette with tapered brushstroke tips.
  float innerArch = sin(min(ax, 0.55) / 0.55 * 1.570796) * (0.14 + 0.16 * max(vFlap, 0.0));
  float outerT = max(ax - 0.12, 0.0);
  float outerLift = outerT * sqrt(outerT) * (0.42 * vFlap - 0.08);
  float wy = innerArch + outerLift - 0.06;

  float wingSpan = 0.94;
  float spanT = clamp(ax / wingSpan, 0.0, 1.0);
  float wingThick = mix(0.115, 0.020, spanT * (0.45 + 0.55 * spanT))
    * smoothstep(wingSpan + 0.04, wingSpan - 0.10, ax);
  float wingDist = abs(vUV.y - wy) - wingThick;

  // Compact bird body & tail center.
  vec2 bp = vec2(vUV.x * 5.2, (vUV.y + 0.06) * 6.8);
  float bodyDist = length(bp) - 1.0;
  float bodyA = smoothstep(0.34, -0.22, bodyDist);

  float aa = max(fwidth(wingDist), 0.032);
  float wingA = smoothstep(aa, -aa * 0.65, wingDist);
  float shape = max(wingA, bodyA * 0.92);
  float a = shape * vAlpha;
  if (a < 0.015) discard;

  // Warm dark slate/umber silhouette softened into the surrounding sky & aerial haze.
  vec3 slate = vec3(0.20, 0.19, 0.22);
  vec3 umber = vec3(0.30, 0.23, 0.20);
  vec3 birdCol = mix(slate, umber, 0.35 + 0.55 * vWarm);
  vec3 skyCol = uSkyMid.g > 0.0
    ? mix(uSkyLow, uSkyMid, vElev)
    : (uAir.g > 0.0 ? uAir : vec3(0.68, 0.80, 0.85));
  vec3 duskSky = uGlow.a > 0.0 ? mix(skyCol, uGlow.rgb, 0.22 * vWarm) : skyCol;
  vec3 col = mix(birdCol, duskSky, vHaze);

  fragColor = vec4(col, a);
}
`,
};

export class Atmosphere implements Drawn {
  readonly programs: readonly [motes: Program, smoke: Program, birds: Program];
  readonly #gl: Gl;
  readonly #motesVao: WebGLVertexArrayObject;
  readonly #motesBuf: WebGLBuffer;
  readonly #smokeVao: WebGLVertexArrayObject;
  readonly #smokeBuf: WebGLBuffer;
  readonly #birdsVao: WebGLVertexArrayObject;
  readonly #birdsBuf: WebGLBuffer;
  #habitatTex: WebGLTexture | undefined;
  readonly #habitatInfo = new Float32Array([0, 0, 1, 0]);
  #smokeCount = 0;

  constructor(gl: Gl, vents: readonly ChimneyVent[] = []) {
    this.#gl = gl;
    this.programs = [
      new Program(gl, MOTES_TEXT),
      new Program(gl, SMOKE_TEXT),
      new Program(gl, BIRDS_TEXT),
    ];

    // Static clustered mote instance buffer uploaded once (180 motes × 5 floats).
    const moteData = moteInstances();
    this.#motesVao = gl.createVertexArray();
    this.#motesBuf = gl.createBuffer();
    gl.bindVertexArray(this.#motesVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#motesBuf);
    gl.bufferData(gl.ARRAY_BUFFER, moteData, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 20, 0);
    gl.vertexAttribDivisor(0, 1);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 16);
    gl.vertexAttribDivisor(1, 1);

    // Static chimney smoke instance buffer updated only when the world changes.
    this.#smokeVao = gl.createVertexArray();
    this.#smokeBuf = gl.createBuffer();
    gl.bindVertexArray(this.#smokeVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#smokeBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 24, 0);
    gl.vertexAttribDivisor(0, 1);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 16);
    gl.vertexAttribDivisor(1, 1);

    // Static soaring sky birds instance buffer uploaded once (16 birds × 8 floats).
    const birdData = birdInstances();
    this.#birdsVao = gl.createVertexArray();
    this.#birdsBuf = gl.createBuffer();
    gl.bindVertexArray(this.#birdsVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#birdsBuf);
    gl.bufferData(gl.ARRAY_BUFFER, birdData, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    gl.vertexAttribDivisor(0, 1);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
    gl.vertexAttribDivisor(1, 1);
    gl.bindVertexArray(null);

    this.setVents(vents);
  }

  /** Uploads the world's baked terrain elevation and lush-land mask for habitat-aware motes. */
  setHabitat({ n, span, minY, rangeY, data }: MoteHabitat): void {
    const gl = this.#gl;
    if (this.#habitatTex !== undefined) gl.deleteTexture(this.#habitatTex);
    const tex = textureOf(gl, { wide: n, high: n, format: gl.RG8 });
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      n,
      n,
      gl.RG,
      gl.UNSIGNED_BYTE,
      data,
    );
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    this.#habitatTex = tex;
    this.#habitatInfo.set([span, minY, Math.max(1, rangeY), 1]);
  }

  /** Replaces the world's active chimney smoke vents. */
  setVents(vents: readonly ChimneyVent[]): void {
    const kept = vents.slice(0, MAX_VENTS);
    this.#smokeCount = kept.length * PUFFS_PER_VENT;
    if (this.#smokeCount === 0) return;
    const data = new Float32Array(this.#smokeCount * 6);
    let offset = 0;
    for (const { at, scale: sc, seed } of kept) {
      for (let p = 0; p < PUFFS_PER_VENT; p++) {
        data[offset++] = at[0];
        data[offset++] = at[1];
        data[offset++] = at[2];
        data[offset++] = seed;
        data[offset++] = sc;
        data[offset++] = p / PUFFS_PER_VENT;
      }
    }
    const gl = this.#gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#smokeBuf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  /** Atmosphere is purely translucent and draws in `blend`. */
  draw(_frame: Frame): void {}

  blend(frame: Frame): void {
    if (frame.isBare || !frame.hasNear || frame.isOfParts) return;
    const gl = this.#gl;
    const { right, up } = basisOf(frame.camera.eye);
    const [motes, smoke, birds] = this.programs;

    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(
      gl.SRC_ALPHA,
      gl.ONE_MINUS_SRC_ALPHA,
      gl.ONE,
      gl.ONE_MINUS_SRC_ALPHA,
    );
    gl.depthMask(false);

    birds.use(frame.values);
    birds.set("uCamRight", right);
    birds.set("uCamUp", up);
    birds.set("uHabitatInfo", this.#habitatInfo);
    if (this.#habitatTex !== undefined) {
      birds.bind("uHabitat", gl.TEXTURE_2D, this.#habitatTex);
    }
    gl.bindVertexArray(this.#birdsVao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, BIRD_COUNT);

    if (this.#smokeCount > 0) {
      smoke.use(frame.values);
      smoke.set("uCamRight", right);
      smoke.set("uCamUp", up);
      gl.bindVertexArray(this.#smokeVao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.#smokeCount);
    }

    motes.use(frame.values);
    motes.set("uCamRight", right);
    motes.set("uCamUp", up);
    motes.set("uHabitatInfo", this.#habitatInfo);
    if (this.#habitatTex !== undefined) {
      motes.bind("uHabitat", gl.TEXTURE_2D, this.#habitatTex);
    }
    gl.bindVertexArray(this.#motesVao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, MOTE_COUNT);

    gl.bindVertexArray(null);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  drop(): void {
    const gl = this.#gl;
    for (const program of this.programs) program.drop();
    if (this.#habitatTex !== undefined) gl.deleteTexture(this.#habitatTex);
    gl.deleteVertexArray(this.#motesVao);
    gl.deleteBuffer(this.#motesBuf);
    gl.deleteVertexArray(this.#smokeVao);
    gl.deleteBuffer(this.#smokeBuf);
    gl.deleteVertexArray(this.#birdsVao);
    gl.deleteBuffer(this.#birdsBuf);
  }
}
