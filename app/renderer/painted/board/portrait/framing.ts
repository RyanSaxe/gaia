// Pure camera framing, brush-study `Seen` construction, and alla-prima stroke
// choreography for a single world item's live portrait on the code board.

import { type Eye, PARTS, type Portrait } from "@gaia/draw";
import { type Vec3, clamp, lerp } from "@gaia/numbers";
import {
  COUNTRIES,
  type Country,
  TABLE_BYTES,
  airBetween,
  colorIn,
  writeRamps,
} from "@gaia/palettes";
import type { Blend, Look, Stand } from "@gaia/pieces";
import type { Stage, Stroke } from "../../arrive/hand/stroke.ts";
import {
  KINDS,
  MATERIALS,
  type Material,
  type Seen,
  type SpotKind,
} from "../../arrive/seen.ts";

/** Portrait spot grid (what the brush planner sees) and linen canvas size in stroke pixels. */
export const STUDY = {
  seen: { width: 208, height: 208 },
  canvas: { width: 520, height: 520 },
  aspect: 1,
  /** Gentle telephoto portrait lens in radians (~28 deg) to avoid wide-angle distortion. */
  upright: (28 * Math.PI) / 180,
  /** Film samples per spot for crisp supersampled silhouettes. */
  fine: 3,
} as const;

/** Three-quarter front offset in radians (~25 deg) so front facades and side depth both read. */
const THREE_QUARTER = 0.44;
/** Minimum alpha coverage (0..1) for a portrait spot to belong to the subject rather than backdrop. */
const COVERED = 0.28;
/** Meters `Alone.boxOf` pads around a thing's radius and height. */
const ALONE_SPARE = 0.5;
/** Total smooth alla-prima brushwork reveal duration in seconds (~0.80s). */
export const STUDY_DURATION_S = 0.8;

export interface SubjectBounds {
  readonly kind: string;
  readonly radius: number;
  readonly height: number;
  readonly front?: number;
  readonly look: Pick<Look, "high" | "low">;
}

export interface FrameOptions {
  /** Optional local terrain sampler so camera avoids uphill occlusion on steep slopes. */
  readonly heightAt?: (x: number, z: number) => number;
  /** Optional world sun/key direction `[x, y, z]` so front-3/4 azimuth catches warm cross-light. */
  readonly sunDir?: Vec3;
}

export interface FramedShot {
  readonly eye: Eye;
  readonly upright: number;
  readonly near: number;
  readonly distance: number;
  /** Fraction from top (0) to bottom (1) where the subject's ground base sits. */
  readonly horizon: number;
}

interface CameraAxes {
  readonly right: Vec3;
  readonly up: Vec3;
  readonly back: Vec3;
}

function cameraAxes(yaw: number, pitch: number): CameraAxes {
  const [a, b] = [Math.cos(pitch), Math.sin(pitch)];
  const [c, d] = [Math.cos(yaw), Math.sin(yaw)];
  return {
    right: [c, 0, -d],
    up: [d * b, a, c * b],
    back: [a * d, -b, a * c],
  };
}

const dot3 = (a: Vec3, b: Vec3): number =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Transforms the 8 local corners of a thing's `look` box into exact world space, matching `placeStand`. */
function worldSubjectCorners(thing: SubjectBounds, stand: Stand): Vec3[] {
  const { at, yaw, scale, lean } = stand;
  const { low, high } = thing.look;
  const rot = yaw - (thing.front ?? 0);
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  // Ignore deep underground hillside foundation skirts hidden by `Alone`'s invisible Ground.
  const minLocalY = Math.max(-0.45, Math.min(0, low[1]));
  const maxLocalY = Math.max(thing.height, high[1], minLocalY + 0.45);
  const xs = [low[0], high[0]];
  const ys = [minLocalY, maxLocalY];
  const zs = [low[2], high[2]];
  const corners: Vec3[] = [];
  for (const lx of xs) {
    for (const ly of ys) {
      for (const lz of zs) {
        const rx = (lx * cos + lz * sin) * scale;
        const rz = (-lx * sin + lz * cos) * scale;
        const slopeY = ly <= 0.05 ? lean[0] * rx + lean[1] * rz : 0;
        corners.push([at[0] + rx, at[1] + ly * scale + slopeY, at[2] + rz]);
      }
    }
  }
  return corners;
}

/** The 8 corners of `Alone.boxOf`, which must all remain strictly in front of the camera (`deep > near`). */
function aloneClipCorners(thing: SubjectBounds, stand: Stand): Vec3[] {
  const { at, scale } = stand;
  const wide = Math.max(thing.radius, 0.4) * scale + ALONE_SPARE;
  const lowY = at[1] - ALONE_SPARE;
  const highY =
    at[1] + Math.max(thing.height, thing.look.high[1]) * scale + ALONE_SPARE;
  const xs = [at[0] - wide, at[0] + wide];
  const ys = [lowY, highY];
  const zs = [at[2] - wide, at[2] + wide];
  const out: Vec3[] = [];
  for (const x of xs) {
    for (const y of ys) {
      for (const z of zs) out.push([x, y, z]);
    }
  }
  return out;
}

function slopeScore(
  stand: Stand,
  dirX: number,
  dirZ: number,
  probeDist: number,
  heightAt?: (x: number, z: number) => number,
): number {
  if (heightAt === undefined) {
    return -(stand.lean[0] * dirX + stand.lean[1] * dirZ) * 3.5;
  }
  const midH = heightAt(
    stand.at[0] + dirX * probeDist * 0.5,
    stand.at[2] + dirZ * probeDist * 0.5,
  );
  const farH = heightAt(
    stand.at[0] + dirX * probeDist,
    stand.at[2] + dirZ * probeDist,
  );
  const rise = Math.max(midH, farH) - stand.at[1];
  return -Math.max(0, rise) * 1.4 + Math.max(0, -rise) * 0.25;
}

/** Chooses the clearer, better-lit front-3/4 azimuth (+THREE_QUARTER vs -THREE_QUARTER). */
function chooseAzimuth(
  stand: Stand,
  estDist: number,
  options?: FrameOptions,
): number {
  const frontYaw = stand.yaw;
  const candidates = [frontYaw + THREE_QUARTER, frontYaw - THREE_QUARTER];
  let bestYaw = candidates[0] as number;
  let bestScore = -Infinity;
  const sun = options?.sunDir;
  const heightAt = options?.heightAt;
  const probeDist = Math.max(3, Math.min(estDist * 0.75, 18));

  for (const yaw of candidates) {
    const dirX = Math.sin(yaw);
    const dirZ = Math.cos(yaw);
    let score = yaw === candidates[0] ? 0.04 : 0;
    // Prefer the downhill side so foreground slopes never rise up and clip the building's foot.
    score += slopeScore(stand, dirX, dirZ, probeDist, heightAt);
    // Prefer the side whose 3/4 view catches warm sunlit modeling (ideal dot ~ 0.55..0.85).
    if (sun !== undefined && sun[1] > -0.05) {
      const flat = Math.hypot(sun[0], sun[2]) || 1;
      const sunDot = (dirX * sun[0] + dirZ * sun[2]) / flat;
      score += sunDot * 1.25;
    }
    if (score > bestScore) {
      bestScore = score;
      bestYaw = yaw;
    }
  }
  return bestYaw;
}

/** Poised architectural pitch: gentle downward study angle for small items, nearly level for towers. */
function initialPitchFor(tall: number): number {
  if (tall < 2.2) return -0.26;
  if (tall <= 10) return lerp(-0.15, -0.07, clamp((tall - 2.2) / 7.8));
  return lerp(-0.07, -0.03, clamp((tall - 10) / 14));
}

function isSightlineBlocked(
  standY: number,
  target: Vec3,
  eyeAt: Vec3,
  heightAt: (x: number, z: number) => number,
): boolean {
  for (const f of [0.35, 0.65, 1.0]) {
    const sx = lerp(target[0], eyeAt[0], f);
    const sz = lerp(target[2], eyeAt[2], f);
    const rayY = lerp(standY + 0.15, eyeAt[1], f);
    if (heightAt(sx, sz) + 0.55 > rayY) return true;
  }
  return false;
}

/** Computes a tight, grounded front-three-quarter portrait framing for any unique world item. */
export function frameFor(
  thing: SubjectBounds,
  stand: Stand,
  aspect = STUDY.aspect,
  options?: FrameOptions,
): FramedShot {
  const corners = worldSubjectCorners(thing, stand);
  const clipCorners = aloneClipCorners(thing, stand);
  const minY = Math.min(...corners.map((c) => c[1]));
  const maxY = Math.max(...corners.map((c) => c[1]));
  const tall = Math.max(0.45, maxY - minY);
  const roughSpan = Math.max(
    tall,
    Math.max(
      thing.look.high[0] - thing.look.low[0],
      thing.look.high[2] - thing.look.low[2],
    ) * stand.scale,
  );
  const yaw = chooseAzimuth(stand, roughSpan * 2.2, options);
  let pitch = initialPitchFor(tall);

  const tanV = Math.tan(STUDY.upright / 2);
  const tanH = tanV * aspect;

  const solveAtPitch = (
    p: number,
  ): {
    readonly eye: Eye;
    readonly distance: number;
    readonly near: number;
    readonly target: Vec3;
  } => {
    const axes = cameraAxes(yaw, p);
    const rs = corners.map((c) => dot3(c, axes.right));
    const us = corners.map((c) => dot3(c, axes.up));
    const bs = corners.map((c) => dot3(c, axes.back));
    const midR = (Math.min(...rs) + Math.max(...rs)) * 0.5;
    const midU = (Math.min(...us) + Math.max(...us)) * 0.5;
    const midB = (Math.min(...bs) + Math.max(...bs)) * 0.5;
    const target: Vec3 = [
      axes.right[0] * midR + axes.up[0] * midU + axes.back[0] * midB,
      axes.right[1] * midR + axes.up[1] * midU + axes.back[1] * midB,
      axes.right[2] * midR + axes.up[2] * midU + axes.back[2] * midB,
    ];

    let dist = 1.2;
    for (let i = 0; i < corners.length; i++) {
      const dr = Math.abs((rs[i] as number) - midR);
      const du = Math.abs((us[i] as number) - midU);
      const db = (bs[i] as number) - midB;
      dist = Math.max(dist, db + dr / (tanH * 0.78), db + du / (tanV * 0.76));
    }

    let maxClipBack = -Infinity;
    for (const c of clipCorners) {
      maxClipBack = Math.max(maxClipBack, dot3(c, axes.back) - midB);
    }
    const minClear = Math.max(0.75, thing.radius * stand.scale * 0.16);
    dist = Math.max(dist, maxClipBack + minClear);

    const eye: Eye = {
      at: [
        target[0] + axes.back[0] * dist,
        target[1] + axes.back[1] * dist,
        target[2] + axes.back[2] * dist,
      ],
      yaw,
      pitch: p,
    };
    const frontClearance = Math.max(0.12, dist - maxClipBack);
    const near = Math.max(0.08, Math.min(1, frontClearance * 0.45));
    return { eye, distance: dist, near, target };
  };

  let solved = solveAtPitch(pitch);
  const heightAt = options?.heightAt;
  if (heightAt !== undefined) {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (
        !isSightlineBlocked(
          stand.at[1],
          solved.target,
          solved.eye.at,
          heightAt,
        ) ||
        pitch <= -0.3
      ) {
        break;
      }
      pitch = Math.max(-0.3, pitch - 0.07);
      solved = solveAtPitch(pitch);
    }
  }

  const { eye, distance, near, target } = solved;
  const horiz = Math.hypot(eye.at[0] - target[0], eye.at[2] - target[2]) || 1;
  const basePitch = Math.atan2(stand.at[1] - eye.at[1], horiz);
  const horizon = clamp(
    0.5 - Math.tan(basePitch - pitch) / (2 * tanV),
    0.66,
    0.86,
  );
  return { eye, upright: STUDY.upright, near, distance, horizon };
}

/** Tests whether a world-space bounding box stays safely inside the portrait camera's forward clearance. */
export function isBoxInFront(
  box: Pick<Look, "low" | "high">,
  framed: FramedShot,
  margin = 0.5,
): boolean {
  const axes = cameraAxes(framed.eye.yaw, framed.eye.pitch);
  const { low, high } = box;
  const minDepth = framed.near + margin;
  for (const x of [low[0], high[0]]) {
    for (const y of [low[1], high[1]]) {
      for (const z of [low[2], high[2]]) {
        const rel: Vec3 = [
          x - framed.eye.at[0],
          y - framed.eye.at[1],
          z - framed.eye.at[2],
        ];
        // Camera looks along `-back`, so forward depth is `-dot(rel, back)`.
        const depth = -dot3(rel, axes.back);
        if (depth <= minDepth) return false;
      }
    }
  }
  return true;
}

export interface SeenBackdrop {
  readonly kind: string;
  readonly hour: number;
  readonly colors: Blend;
  readonly distance: number;
  readonly horizon: number;
}

type Rgb = readonly [number, number, number];

const countryOf = (index: number): Country =>
  COUNTRIES[Math.max(0, Math.min(COUNTRIES.length - 1, index))] as Country;

const MATERIAL_BY_PART: Readonly<Record<string, Material>> = {
  wall: "wall",
  roof: "red",
  wood: "wood",
  stone: "stone",
  door: "bright",
  window: "glass",
};

const KIND_INDEX = Object.fromEntries(
  KINDS.map((name, i) => [name, i]),
) as Readonly<Record<SpotKind, number>>;

const MATERIAL_INDEX = Object.fromEntries(
  MATERIALS.map((name, i) => [name, i]),
) as Readonly<Record<Material, number>>;

function subjectKind(thingKind: string, part: string): SpotKind {
  if (
    thingKind === "home" ||
    thingKind === "landmark" ||
    thingKind === "working" ||
    thingKind === "civic" ||
    thingKind === "waterfront" ||
    thingKind === "wayfinding"
  ) {
    if (part === "leaves") return "tree";
    if (part === "ground") return "ground";
    return "house";
  }
  return thingKind === "tree" ? "tree" : "beds";
}

interface SubjectSpan {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  /** Weighted horizontal center of the subject's grounded base footprint. */
  readonly footCenterX: number;
  /** Horizontal pixel width of the subject's grounded base footprint. */
  readonly footWidthPx: number;
}

function isIncludedPixel(
  portrait: Portrait,
  x: number,
  y: number,
  excludeGround: boolean,
): number {
  const at = (y * portrait.width + x) * 4;
  const a = portrait.colors[at + 3] as number;
  if (a < COVERED * 255) return 0;
  if (excludeGround && PARTS[portrait.faces[at] as number] === "ground") {
    return 0;
  }
  return a;
}

function scanFootBounds(
  portrait: Portrait,
  bounds: {
    readonly minX: number;
    readonly maxX: number;
    readonly minY: number;
    readonly maxY: number;
  },
  excludeGround: boolean,
): { readonly footCenterX: number; readonly footWidthPx: number } {
  const { minX, maxX, minY, maxY } = bounds;
  const footTop = Math.max(
    minY,
    maxY - Math.max(2, Math.round((maxY - minY + 1) * 0.14)),
  );
  let [fMinX, fMaxX] = [portrait.width, -1];
  let sumX = 0;
  let sumW = 0;
  for (let y = footTop; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const a = isIncludedPixel(portrait, x, y, excludeGround);
      if (a === 0) continue;
      fMinX = Math.min(fMinX, x);
      fMaxX = Math.max(fMaxX, x);
      sumX += x * a;
      sumW += a;
    }
  }
  const midX = (minX + maxX) * 0.5;
  return {
    footCenterX: sumW > 0 ? sumX / sumW : midX,
    footWidthPx:
      fMaxX >= fMinX ? fMaxX - fMinX + 1 : Math.max(1, (maxX - minX + 1) * 0.6),
  };
}

function scanSpan(
  portrait: Portrait,
  excludeGround: boolean,
): SubjectSpan | undefined {
  let [minX, minY] = [portrait.width, portrait.height];
  let [maxX, maxY] = [-1, -1];
  for (let y = 0; y < portrait.height; y++) {
    for (let x = 0; x < portrait.width; x++) {
      if (isIncludedPixel(portrait, x, y, excludeGround) === 0) continue;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  if (maxX < minX) return undefined;
  const foot = scanFootBounds(
    portrait,
    { minX, maxX, minY, maxY },
    excludeGround,
  );
  return { minX, maxX, minY, maxY, ...foot };
}

/** Finds tight bounds of opaque subject pixels inside a `Portrait`, excluding peripheral `ground` pixels when non-ground parts exist. */
function subjectSpan(portrait: Portrait): SubjectSpan | undefined {
  return scanSpan(portrait, true) ?? scanSpan(portrait, false);
}

function baseFractionFor(aspectRatio: number): number {
  if (aspectRatio > 1.35) return 0.86;
  if (aspectRatio < 0.85) return lerp(0.74, 0.8, clamp(aspectRatio / 0.85));
  return 0.81;
}

/** Computes a balanced scale & offset so any subject fills the portrait canvas cleanly and sits grounded. */
interface Placement {
  readonly scale: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly baseV: number;
  readonly footU: number;
  readonly footWidth: number;
}

function placementOf(
  portrait: Portrait,
  size: { readonly width: number; readonly height: number },
  fallbackHorizon: number,
): Placement {
  const span = subjectSpan(portrait);
  if (span === undefined) {
    return {
      scale: 1,
      offsetX: portrait.x,
      offsetY: portrait.y,
      baseV: fallbackHorizon,
      footU: 0.5,
      footWidth: 0.34,
    };
  }
  const spanW = Math.max(1, span.maxX - span.minX + 1);
  const spanH = Math.max(1, span.maxY - span.minY + 1);
  const aspectRatio = spanH / spanW;

  // Adapt vertical fill and ground line to silhouette shape:
  // tall towers stretch high with ~14% meadow below; wide workshops sit comfortably in the middle third.
  const maxFillW = aspectRatio < 0.85 ? 0.82 : 0.78;
  const maxFillH = aspectRatio > 1.35 ? 0.79 : 0.74;
  const maxScale = Math.min(
    (size.width * maxFillW) / spanW,
    (size.height * maxFillH) / spanH,
  );
  const scale = clamp(maxScale, 0.8, 1.85);
  const drawnW = spanW * scale;
  const drawnH = spanH * scale;

  // Optical centering: gently blend silhouette center with base footprint center while staying inside margins.
  const silhouetteMid = (span.minX + span.maxX) * 0.5;
  const opticalMid = lerp(silhouetteMid, span.footCenterX, 0.22);
  const rawOffsetX = size.width * 0.5 - opticalMid * scale;
  const marginX = size.width * 0.06;
  const minOffsetX = marginX - span.minX * scale;
  const maxOffsetX = size.width - marginX - (span.maxX + 1) * scale;
  const offsetX =
    minOffsetX <= maxOffsetX
      ? clamp(rawOffsetX, minOffsetX, maxOffsetX)
      : (size.width - drawnW) * 0.5 - span.minX * scale;

  // Ground line rises naturally for wide/low subjects so they never sit pinned to the bottom edge.
  const targetBottom = size.height * baseFractionFor(aspectRatio);
  const targetTop = Math.max(size.height * 0.075, targetBottom - drawnH);
  const actualBottom = targetTop + drawnH;
  const footU = clamp(
    (offsetX + span.footCenterX * scale) / size.width,
    0.2,
    0.8,
  );
  const footWidth = clamp(
    ((span.footWidthPx * scale) / size.width) * 0.58,
    0.14,
    0.42,
  );
  return {
    scale,
    offsetX,
    offsetY: targetTop - span.minY * scale,
    baseV: clamp(actualBottom / size.height, 0.64, 0.88),
    footU,
    footWidth,
  };
}

const toneChannel = (v: number): number => {
  const x = Math.max(0, v);
  return clamp((x * 1.06) / (1 + 0.22 * x));
};

/** Soft filmic tone compression matching `Alone`'s `Spots` shader so sky & meadow harmonize with the subject. */
function toneMatch(c: Rgb): Rgb {
  return [toneChannel(c[0]), toneChannel(c[1]), toneChannel(c[2])];
}

/** Two layered organic hill contours behind the subject's feet. */
function farRidge(u: number, baseV: number): number {
  const wave =
    Math.sin((u - 0.12) * Math.PI * 1.15) * 0.024 +
    Math.cos((u + 0.3) * Math.PI * 2.1) * 0.008;
  return clamp(baseV - 0.095 - wave, 0.44, 0.78);
}

function nearHill(u: number, baseV: number): number {
  const wave = Math.sin((u + 0.24) * Math.PI * 1.05) * 0.018;
  return clamp(baseV - 0.042 - wave, 0.5, 0.84);
}

function backdropAt(
  u: number,
  v: number,
  placed: Placement,
  sky: { readonly high: Rgb; readonly mid: Rgb; readonly low: Rgb },
  ground: {
    readonly distant: Rgb;
    readonly hill: Rgb;
    readonly far: Rgb;
    readonly near: Rgb;
  },
): Rgb {
  const ridge = farRidge(u, placed.baseV);
  const hill = nearHill(u, placed.baseV);
  if (v < ridge) {
    const t = clamp(v / Math.max(0.05, ridge));
    const [a, b, f] =
      t < 0.54
        ? [sky.high, sky.mid, t / 0.54]
        : [sky.mid, sky.low, (t - 0.54) / 0.46];
    return [lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)];
  }
  if (v < hill) {
    // Soft misty distant hillside between sky and the near meadow.
    const d = clamp((v - ridge) / Math.max(0.03, hill - ridge));
    const haze = Math.exp(-d * 4.5) * 0.36;
    return [
      lerp(lerp(ground.distant[0], ground.hill[0], d), sky.low[0], haze),
      lerp(lerp(ground.distant[1], ground.hill[1], d), sky.low[1], haze),
      lerp(lerp(ground.distant[2], ground.hill[2], d), sky.low[2], haze),
    ];
  }
  const g = clamp((v - hill) / Math.max(0.05, 1 - hill));
  const mist = Math.exp(-g * 10) * 0.16;
  const baseR = lerp(
    lerp(ground.hill[0], ground.far[0], Math.min(1, g * 2.1)),
    ground.near[0],
    g,
  );
  const baseG = lerp(
    lerp(ground.hill[1], ground.far[1], Math.min(1, g * 2.1)),
    ground.near[1],
    g,
  );
  const baseB = lerp(
    lerp(ground.hill[2], ground.far[2], Math.min(1, g * 2.1)),
    ground.near[2],
    g,
  );
  // Soft grounded contact shadow anchored directly beneath the subject's real footprint.
  const dx = (u - placed.footU) / placed.footWidth;
  const dy = (v - (placed.baseV + 0.006)) / 0.044;
  const shade = 1 - 0.3 * Math.exp(-(dx * dx + dy * dy));
  return [
    lerp(baseR, sky.low[0], mist) * shade,
    lerp(baseG, sky.low[1], mist) * shade,
    lerp(baseB, sky.low[2], mist) * shade,
  ];
}

const rampTableA = new Uint8Array(TABLE_BYTES);
const rampTableB = new Uint8Array(TABLE_BYTES);

function blendRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

/** Samples harmonized sky and region-matched meadow/hill colors from Gaia's actual country palettes. */
function groundColors(
  hour: number,
  colors: Blend,
): {
  readonly sky: { readonly high: Rgb; readonly mid: Rgb; readonly low: Rgb };
  readonly ground: {
    readonly distant: Rgb;
    readonly hill: Rgb;
    readonly far: Rgb;
    readonly near: Rgb;
  };
} {
  const [firstIdx, secondIdx, rawShare] = colors;
  const share = clamp(rawShare);
  const first = countryOf(firstIdx);
  const second = countryOf(secondIdx);
  const air = airBetween([first, second, share], hour);

  // Soften sky saturation slightly toward `sky.veil` + filmic match so the sky feels painted, never electric cyan.
  const softSky = (c: Rgb, veilMix: number): Rgb =>
    toneMatch(blendRgb(c, air.sky.veil, veilMix));
  const sky = {
    high: softSky(air.sky.high, 0.22),
    mid: softSky(air.sky.mid, 0.26),
    low: softSky(air.sky.low, 0.16),
  };

  // Sample the region's real `mist`, `woods`, `lawn`, and `wild` ramps at the current hour!
  writeRamps(rampTableA, first, "green", hour);
  writeRamps(rampTableB, second, "green", hour);
  const sampleRamp = (
    ramp: "mist" | "woods" | "lawn" | "wild",
    tone: number,
  ): Rgb => {
    const a = colorIn(rampTableA, ramp, tone);
    const b = colorIn(rampTableB, ramp, tone);
    return toneMatch(blendRgb(a, b, share));
  };

  return {
    sky,
    ground: {
      distant: blendRgb(sampleRamp("mist", 0.55), sky.low, 0.28),
      hill: sampleRamp("woods", 0.56),
      far: sampleRamp("lawn", 0.62),
      near: sampleRamp("wild", 0.42),
    },
  };
}

const NEIGHBORS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;

function hasAdjacentWindow(
  portrait: Portrait,
  nx: number,
  ny: number,
): boolean {
  for (const [dx, dy] of NEIGHBORS) {
    const qx = nx + dx;
    const qy = ny + dy;
    if (qx < 0 || qy < 0 || qx >= portrait.width || qy >= portrait.height) {
      continue;
    }
    const at = (qy * portrait.width + qx) * 4;
    if (PARTS[portrait.faces[at] as number] === "window") return true;
  }
  return false;
}

/** Bilinear sample of portrait color + nearest part at fractional portrait coordinates. */
function samplePortrait(
  portrait: Portrait,
  sx: number,
  sy: number,
): {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
  readonly part: string;
  readonly nearWindow: boolean;
} {
  if (sx < 0 || sy < 0 || sx >= portrait.width || sy >= portrait.height) {
    return { r: 0, g: 0, b: 0, a: 0, part: "none", nearWindow: false };
  }
  const ix = Math.floor(sx);
  const iy = Math.floor(sy);
  const fx = sx - ix;
  const fy = sy - iy;
  const x1 = Math.min(portrait.width - 1, ix + 1);
  const y1 = Math.min(portrait.height - 1, iy + 1);
  const at = (x: number, y: number): number => (y * portrait.width + x) * 4;
  const [i00, i10, i01, i11] = [at(ix, iy), at(x1, iy), at(ix, y1), at(x1, y1)];
  const bilerp = (c: number): number => {
    const top =
      (portrait.colors[i00 + c] as number) * (1 - fx) +
      (portrait.colors[i10 + c] as number) * fx;
    const bot =
      (portrait.colors[i01 + c] as number) * (1 - fx) +
      (portrait.colors[i11 + c] as number) * fx;
    return (top * (1 - fy) + bot * fy) / 255;
  };
  const nx = Math.min(portrait.width - 1, Math.round(sx));
  const ny = Math.min(portrait.height - 1, Math.round(sy));
  const part = PARTS[portrait.faces[at(nx, ny)] as number] ?? "none";
  return {
    r: bilerp(0),
    g: bilerp(1),
    b: bilerp(2),
    a: bilerp(3),
    part,
    nearWindow: part === "wall" && hasAdjacentWindow(portrait, nx, ny),
  };
}

function classifySpot(
  alpha: number,
  part: string,
  nearWindow: boolean,
  u: number,
  v: number,
  placed: Placement,
  backdrop: SeenBackdrop,
): {
  readonly kind: number;
  readonly distance: number;
  readonly material: number;
} {
  if (alpha >= COVERED) {
    const mat: Material =
      part === "wall" && nearWindow
        ? "white"
        : (MATERIAL_BY_PART[part] ?? "other");
    return {
      kind: KIND_INDEX[subjectKind(backdrop.kind, part)],
      distance: backdrop.distance,
      material: MATERIAL_INDEX[mat],
    };
  }
  const ridge = farRidge(u, placed.baseV);
  if (v < ridge) {
    return {
      kind: KIND_INDEX.air,
      distance: Infinity,
      material: MATERIAL_INDEX.other,
    };
  }
  const depth = 1 + (1 - v) / Math.max(0.08, 1 - ridge);
  return {
    kind: KIND_INDEX.ground,
    distance: backdrop.distance * depth,
    material: MATERIAL_INDEX.other,
  };
}

/** Composites an `Alone.picture()` portrait onto the hour's sky & region meadow for Gaia's brush planner. */
export function seenFromPortrait(
  portrait: Portrait,
  size: { readonly width: number; readonly height: number },
  backdrop: SeenBackdrop,
): Required<Seen> {
  const { width, height } = size;
  const count = width * height;
  const colors = new Float32Array(count * 3);
  const kinds = new Uint8Array(count);
  const distances = new Float32Array(count);
  const materials = new Uint8Array(count);
  const { sky, ground } = groundColors(backdrop.hour, backdrop.colors);
  const placed = placementOf(portrait, size, backdrop.horizon);

  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    const sy = (y - placed.offsetY) / placed.scale;
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const u = (x + 0.5) / width;
      const sx = (x - placed.offsetX) / placed.scale;
      const bg = backdropAt(u, v, placed, sky, ground);
      const fg = samplePortrait(portrait, sx, sy);
      colors[i * 3] = fg.r * fg.a + bg[0] * (1 - fg.a);
      colors[i * 3 + 1] = fg.g * fg.a + bg[1] * (1 - fg.a);
      colors[i * 3 + 2] = fg.b * fg.a + bg[2] * (1 - fg.a);
      const spot = classifySpot(
        fg.a,
        fg.part,
        fg.nearWindow,
        u,
        v,
        placed,
        backdrop,
      );
      kinds[i] = spot.kind;
      distances[i] = spot.distance;
      materials[i] = spot.material;
    }
  }
  return { width, height, colors, kinds, distances, materials };
}

/** A stroke tagged with the painter stage that produced it. */
export interface StagedStroke {
  readonly stroke: Stroke;
  readonly stage: Stage;
}

/** A stroke paired with its continuous tip-to-tail animation window in seconds. */
export interface TimedStroke {
  readonly stroke: Stroke;
  readonly begins: number;
  readonly ends: number;
}

/** Alla-prima reveal windows (start, end, individual stroke sweep duration in seconds) across ~0.80s. */
const STAGE_WINDOWS: Readonly<
  Record<
    Stage,
    { readonly start: number; readonly end: number; readonly sweep: number }
  >
> = {
  sketched: { start: 0.0, end: 0.13, sweep: 0.05 },
  washed: { start: 0.08, end: 0.2, sweep: 0.065 },
  covered: { start: 0.1, end: 0.29, sweep: 0.075 },
  closed: { start: 0.24, end: 0.5, sweep: 0.062 },
  painted: { start: 0.44, end: 0.66, sweep: 0.052 },
  refined: { start: 0.58, end: STUDY_DURATION_S, sweep: 0.044 },
  ended: { start: 0.72, end: STUDY_DURATION_S, sweep: 0.04 },
};

/**
 * Schedules staged study strokes onto a continuous, strictly monotonic `ends` timeline so
 * `Sheet`'s bristle shader sweeps every stroke smoothly tip-to-tail at 60fps over ~0.80s
 * instead of popping in coarse multi-stroke waves.
 */
export function scheduleStudyStrokes(staged: readonly StagedStroke[]): {
  readonly timed: readonly TimedStroke[];
  readonly duration: number;
} {
  if (staged.length === 0) return { timed: [], duration: 0 };
  // Group contiguous stage runs while preserving the planner's exact painter order.
  const counts = new Map<Stage, number>();
  for (const item of staged) {
    counts.set(item.stage, (counts.get(item.stage) ?? 0) + 1);
  }
  const seenInStage = new Map<Stage, number>();
  const timed: TimedStroke[] = [];
  let lastEnd = 0;

  for (const { stroke, stage } of staged) {
    const win = STAGE_WINDOWS[stage];
    const total = counts.get(stage) ?? 1;
    const idx = seenInStage.get(stage) ?? 0;
    seenInStage.set(stage, idx + 1);
    const frac = total > 1 ? idx / (total - 1) : 0;
    const maxBegin = Math.max(win.start, win.end - win.sweep);
    const rawBegin = lerp(win.start, maxBegin, frac);
    const rawEnd = Math.min(win.end, rawBegin + win.sweep);
    // Satisfy `Notes.between`'s binary-search invariant: every stroke ends strictly after the previous one.
    const ends = Math.max(rawEnd, lastEnd + 1e-4);
    const begins = Math.min(rawBegin, ends - Math.min(win.sweep * 0.5, 0.015));
    lastEnd = ends;
    timed.push({ stroke, begins: Math.max(0, begins), ends });
  }
  return { timed, duration: lastEnd };
}
