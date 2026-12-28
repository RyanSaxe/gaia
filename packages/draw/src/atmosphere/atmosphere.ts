// Living atmosphere: sunlit blossom petals and pollen drifting by day, warm glowing
// fireflies meandering at night, and soft painterly smoke wisps rising from inhabited
// chimneys. Everything advances purely on the GPU from `uTime`, with zero per-frame CPU
// uploads and seamless camera-centered wrapping so nothing pops while walking.

import { type Vec3, add, scale, turnY } from "@gaia/numbers";
import type { Stand } from "@gaia/pieces";
import { Program, type ProgramText } from "../gl/program.ts";
import { VERSION } from "../light/text/index.ts";
import type { Eye } from "../view/camera.ts";
import type { Drawn, Frame } from "../view/frame.ts";

type Gl = WebGL2RenderingContext;

/** Where a chimney opens to the sky in world meters, with its scale and deterministic seed. */
export interface ChimneyVent {
  readonly at: Vec3;
  readonly scale: number;
  readonly seed: number;
}

/** How many ambient drifting motes (petals/pollen by day, fireflies by night) surround the viewer. */
const MOTE_COUNT = 520;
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

const MOTES_TEXT: ProgramText = {
  label: "living atmosphere motes",
  vertex: /* glsl */ `${VERSION}
layout(location = 0) in vec4 aMote;
uniform mat4 uViewProj;
uniform vec3 uEye, uCamRight, uCamUp, uBeam, uSun;
uniform vec4 uGlow;
uniform float uTime, uDrySpan, uDull;
uniform sampler2D uDry;
out vec2 vUV;
out float vNight, vEvening, vAlpha, vSeed, vPulse;

void main() {
  float seed = aMote.w;
  float beamG = uBeam.g > 0. ? uBeam.g : 1.;
  float night = clamp((0.58 - beamG)*2.5, 0., 1.);
  float evening = uGlow.a > 0. && uBeam.g > 0.
    ? clamp((1. - uBeam.b)*1.7, 0., 1.)*smoothstep(.10, 1., uBeam.r)
    : 0.;
  vNight = night;
  vEvening = evening;
  vSeed = seed;

  // Seamless camera-centered toroidal volume: zero popping while walking, 100% deterministic.
  vec3 span = mix(vec3(38., 10.5, 38.), vec3(34., 7.0, 34.), night);
  vec2 windDir = vec2(0.86, -0.50);
  float spd = 0.78 + 0.54*fract(seed*13.73);
  vec3 drift = mix(
    vec3(windDir.x*1.28, -0.18, windDir.y*1.28),
    vec3(windDir.x*0.14,  0.05, windDir.y*0.14),
    night
  )*uTime*spd;

  // Bias night fireflies closer to meadow/cottage height around eye level.
  vec3 center = uEye + vec3(0., mix(1.2, 0.25, night), 0.);
  vec3 rel = (fract(aMote.xyz + (drift - center)/span) - 0.5)*span;
  vec3 p = center + rel;

  float ph = seed*62.831853;
  float t1 = uTime*(0.85 + 0.45*fract(seed*5.17)) + ph;
  float t2 = uTime*(0.62 + 0.38*fract(seed*9.31)) + ph*1.37;
  p.x += sin(t1 + p.y*0.45)*mix(0.75, 1.05, night);
  p.y += cos(t2)*mix(0.32, 0.62, night);
  p.z += cos(t1*0.92 + ph*0.6)*mix(0.75, 1.05, night);

  // Vitality-aware density: healthy meadows flourish while barren ground thins gently.
  float dry = uDrySpan > 0. ? textureLod(uDry, p.xz/uDrySpan + 0.5, 0.).r : 0.;
  if (seed > mix(1.0, 0.28, dry)) {
    gl_Position = vec4(2., 2., 2., 1.);
    return;
  }

  float distXZ = length(rel.xz);
  float dist3D = length(p - uEye);
  float nearLo = mix(2.8, 2.0, night);
  float nearHi = mix(5.4, 4.2, night);
  float edgeFade = smoothstep(span.x*0.49, span.x*0.28, distXZ)
    *smoothstep(span.y*0.48, span.y*0.24, abs(rel.y))
    *smoothstep(nearLo, nearHi, dist3D);

  // Night firefly organic breathing pulse vs sunlit day drift.
  float wave = 0.5 + 0.5*sin(uTime*(1.25 + 1.15*fract(seed*7.13)) + ph);
  float pulse = pow(wave, 2.2);
  vPulse = pulse;

  // Keep twilight transition smooth without vanishing during dusk.
  float dayFade = (1. - night)*(1. - 0.35*uDull);
  float nightFade = night*(0.16 + 0.84*pulse);
  vAlpha = edgeFade*max(dayFade*0.86, nightFade);
  if (vAlpha <= 0.015) {
    gl_Position = vec4(2., 2., 2., 1.);
    return;
  }

  vec2 corner = vec2((gl_VertexID & 1) != 0 ? 1. : -1., (gl_VertexID & 2) != 0 ? 1. : -1.);
  vUV = corner;

  // Graceful tumbling rotation for day blossom petals; upright soft lantern orb for fireflies.
  float isPetal = step(seed, 0.58);
  float spin = (uTime*(1.6 + 2.2*fract(seed*11.3)) + ph)*(1. - night);
  float cs = cos(spin), sn = sin(spin);
  vec2 rotC = vec2(corner.x*cs - corner.y*sn, corner.x*sn + corner.y*cs);

  // Slight flutter foreshortening on petals so they twist delicately in the breeze.
  float flutter = mix(1.0, 0.45 + 0.55*abs(cos(uTime*2.1 + ph)), isPetal*(1. - night));
  float sizeJit = 0.72 + 0.52*fract(seed*29.3);
  vec2 daySz = mix(vec2(0.030, 0.030), vec2(0.050, 0.029*flutter), isPetal);
  vec2 nightSz = vec2(0.112, 0.112)*(0.75 + 0.42*pulse);
  vec2 sz = mix(daySz, nightSz, night)*sizeJit;

  vec3 wp = p + uCamRight*(rotC.x*sz.x) + uCamUp*(rotC.y*sz.y);
  gl_Position = uViewProj*vec4(wp, 1.);
}
`,
  fragment: /* glsl */ `${VERSION}
in vec2 vUV;
in float vNight, vEvening, vAlpha, vSeed, vPulse;
uniform vec3 uBeam;
uniform vec4 uGlow;
out vec4 fragColor;

void main() {
  float r = length(vUV);
  if (r > 1.) discard;

  // Day: tapered curved blossom petal OR soft sunlit dandelion/pollen mote.
  float isPetal = step(vSeed, 0.56);
  vec2 pv = vUV;
  pv.y += 0.16*(pv.x*pv.x - 0.3);
  float petalDist = length(vec2(pv.x*0.92, pv.y*1.28));
  float petalA = smoothstep(0.95, 0.30, petalDist);
  float pollenA = exp(-r*r*3.6);
  float dayShape = mix(pollenA, petalA, isPetal);

  // Soft Ghibli petal & pollen hues: blush sakura-cream, warm ivory, honey pollen.
  vec3 blush = vec3(0.99, 0.89, 0.90);
  vec3 ivory = vec3(0.99, 0.96, 0.86);
  vec3 pollen = vec3(1.0, 0.94, 0.68);
  vec3 dayCol = vSeed < 0.34 ? blush : (vSeed < 0.66 ? ivory : pollen);
  vec3 beam = uBeam.g > 0. ? uBeam : vec3(1.);
  dayCol *= mix(vec3(1.), beam*1.12, 0.42);
  // Warm golden-hour sunlit backlight.
  dayCol = mix(dayCol, max(dayCol, uGlow.rgb*1.18), 0.62*vEvening);

  // Night: crisp glowing amber-gold firefly core + warm chartreuse-lime halo.
  float core = exp(-r*r*16.0);
  float halo = exp(-r*r*3.2);
  float fireflyShape = clamp(core*0.95 + halo*0.65, 0., 1.);
  vec3 haloCol = vec3(0.82, 0.94, 0.34);
  vec3 coreCol = vec3(1.22, 1.10, 0.58);
  vec3 nightCol = mix(haloCol, coreCol, clamp(core*1.15 + vPulse*0.28, 0., 1.));

  vec3 col = mix(dayCol, nightCol, vNight);
  float a = mix(dayShape, fireflyShape, vNight)*vAlpha;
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

export class Atmosphere implements Drawn {
  readonly programs: readonly [motes: Program, smoke: Program];
  readonly #gl: Gl;
  readonly #motesVao: WebGLVertexArrayObject;
  readonly #motesBuf: WebGLBuffer;
  readonly #smokeVao: WebGLVertexArrayObject;
  readonly #smokeBuf: WebGLBuffer;
  #smokeCount = 0;

  constructor(gl: Gl, vents: readonly ChimneyVent[] = []) {
    this.#gl = gl;
    this.programs = [new Program(gl, MOTES_TEXT), new Program(gl, SMOKE_TEXT)];

    // Static low-discrepancy mote instance buffer uploaded once.
    const moteData = new Float32Array(MOTE_COUNT * 4);
    for (let i = 0; i < MOTE_COUNT; i++) {
      const k = i + 1;
      moteData[i * 4] = halton(k, 2);
      moteData[i * 4 + 1] = halton(k, 3);
      moteData[i * 4 + 2] = halton(k, 5);
      moteData[i * 4 + 3] = halton(k, 7);
    }
    this.#motesVao = gl.createVertexArray();
    this.#motesBuf = gl.createBuffer();
    gl.bindVertexArray(this.#motesVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#motesBuf);
    gl.bufferData(gl.ARRAY_BUFFER, moteData, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
    gl.vertexAttribDivisor(0, 1);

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
    gl.bindVertexArray(null);

    this.setVents(vents);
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
    const [motes, smoke] = this.programs;

    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(
      gl.SRC_ALPHA,
      gl.ONE_MINUS_SRC_ALPHA,
      gl.ONE,
      gl.ONE_MINUS_SRC_ALPHA,
    );
    gl.depthMask(false);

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
    gl.bindVertexArray(this.#motesVao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, MOTE_COUNT);

    gl.bindVertexArray(null);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  drop(): void {
    const gl = this.#gl;
    for (const program of this.programs) program.drop();
    gl.deleteVertexArray(this.#motesVao);
    gl.deleteBuffer(this.#motesBuf);
    gl.deleteVertexArray(this.#smokeVao);
    gl.deleteBuffer(this.#smokeBuf);
  }
}
