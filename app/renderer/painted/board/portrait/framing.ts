// Pure camera framing and brush-study `Seen` construction for a single world item's
// live portrait on the code board.

import { type Eye, PARTS, type Portrait } from "@gaia/draw";
import { clamp, lerp } from "@gaia/numbers";
import { COUNTRIES, type Country, airBetween } from "@gaia/palettes";
import type { Blend, Look, Stand } from "@gaia/pieces";
import {
  KINDS,
  MATERIALS,
  type Material,
  type Seen,
  type SpotKind,
} from "../../arrive/seen.ts";

/** Portrait spot grid (what the brush planner sees) and linen canvas size in stroke pixels. */
export const STUDY = {
  seen: { width: 168, height: 202 },
  canvas: { width: 520, height: 624 },
  aspect: 520 / 624,
  /** Gentle portrait lens in radians (~30 deg) to avoid wide-angle distortion. */
  upright: (30 * Math.PI) / 180,
  /** Film samples per spot for crisp supersampled silhouettes. */
  fine: 3,
} as const;

/** Three-quarter front offset in radians (~24 deg) so front facades and side depth both read. */
const THREE_QUARTER = 0.42;
/** Minimum alpha coverage (0..1) for a portrait spot to belong to the subject rather than backdrop. */
const COVERED = 0.28;

export interface SubjectBounds {
  readonly kind: string;
  readonly radius: number;
  readonly height: number;
  readonly look: Pick<Look, "high" | "low">;
}

export interface FramedShot {
  readonly eye: Eye;
  readonly upright: number;
  readonly near: number;
  readonly distance: number;
  /** Fraction from top (0) to bottom (1) where the subject's ground base sits. */
  readonly horizon: number;
}

/** Computes a tight, heroic front-three-quarter portrait framing for any unique world item. */
export function frameFor(
  thing: SubjectBounds,
  stand: Stand,
  aspect = STUDY.aspect,
): FramedShot {
  const { at, yaw: frontYaw, scale } = stand;
  const { low, high } = thing.look;
  const minY = Math.min(0, low[1]) * scale;
  const maxY = Math.max(thing.height, high[1]) * scale;
  const tall = Math.max(0.45, maxY - minY);
  const spanX = Math.max(0.4, (high[0] - low[0]) * scale);
  const spanZ = Math.max(0.4, (high[2] - low[2]) * scale);
  // Apparent width from a 24-degree three-quarter view.
  const wide = Math.max(
    0.55,
    spanX * Math.cos(THREE_QUARTER) + spanZ * Math.sin(THREE_QUARTER),
  );
  const depth =
    spanZ * Math.cos(THREE_QUARTER) + spanX * Math.sin(THREE_QUARTER);
  const centerY = at[1] + minY + tall * 0.49;
  const yaw = frontYaw + THREE_QUARTER;
  const pitch =
    tall < 2.2 ? -0.32 : clamp(-0.11 + Math.min(tall, 14) * 0.011, -0.11, 0.04);
  const tanV = Math.tan(STUDY.upright / 2);
  const tanH = tanV * aspect;
  const projectedH =
    tall * Math.cos(pitch) + depth * Math.abs(Math.sin(pitch)) * 0.5;
  // Fill ~74% vertically or ~78% horizontally so architectural and foliage details read crisply.
  const distV = (projectedH * 0.5) / (tanV * 0.74);
  const distH = (wide * 0.5) / (tanH * 0.78);
  // Keep every corner of Alone's bounding box safely in front of the camera.
  const boxRadius = Math.hypot(thing.radius * scale + 0.5, (tall + 1) * 0.5);
  const distance = Math.max(
    Math.max(distV, distH) + depth * 0.32,
    boxRadius * 1.18 + 0.6,
  );
  const eye: Eye = {
    at: [
      at[0] + Math.sin(yaw) * Math.cos(pitch) * distance,
      centerY - Math.sin(pitch) * distance,
      at[2] + Math.cos(yaw) * Math.cos(pitch) * distance,
    ],
    yaw,
    pitch,
  };
  const near = Math.max(0.08, Math.min(1, (distance - boxRadius) * 0.35));
  const baseDy = at[1] - eye.at[1];
  const basePitch = Math.atan2(baseDy, distance * Math.cos(pitch));
  const horizon = clamp(
    0.5 - Math.tan(basePitch - pitch) / (2 * tanV),
    0.66,
    0.88,
  );
  return { eye, upright: STUDY.upright, near, distance, horizon };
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
}

/** Finds the tight pixel bounds of actual opaque subject pixels inside a `Portrait`. */
function subjectSpan(portrait: Portrait): SubjectSpan | undefined {
  let [minX, minY] = [portrait.width, portrait.height];
  let [maxX, maxY] = [-1, -1];
  for (let y = 0; y < portrait.height; y++) {
    for (let x = 0; x < portrait.width; x++) {
      const a = portrait.colors[(y * portrait.width + x) * 4 + 3] as number;
      if (a < COVERED * 255) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return maxX >= minX ? { minX, maxX, minY, maxY } : undefined;
}

/** Computes a tight scale & offset so any subject fills the portrait canvas cleanly and sits grounded. */
interface Placement {
  readonly scale: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly baseV: number;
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
      footWidth: 0.34,
    };
  }
  const spanW = Math.max(1, span.maxX - span.minX + 1);
  const spanH = Math.max(1, span.maxY - span.minY + 1);
  // Fill up to ~80% width and ~72% height, leaving generous sky above and meadow below.
  const maxScale = Math.min(
    (size.width * 0.8) / spanW,
    (size.height * 0.72) / spanH,
  );
  // Allow modest zoom-in if Alone rendered slightly small, never pixelating excessively.
  const scale = clamp(maxScale, 0.75, 2.2);
  const drawnW = spanW * scale;
  const drawnH = spanH * scale;
  const targetLeft = (size.width - drawnW) * 0.5;
  // Ground the subject cleanly near ~80% down the portrait (higher for tiny low items).
  const targetBottom = size.height * clamp(0.82, 0.74, 0.84);
  const targetTop = Math.max(size.height * 0.08, targetBottom - drawnH);
  const actualBottom = targetTop + drawnH;
  return {
    scale,
    offsetX: targetLeft - span.minX * scale,
    offsetY: targetTop - span.minY * scale,
    baseV: clamp(actualBottom / size.height, 0.62, 0.88),
    footWidth: clamp((drawnW / size.width) * 0.54, 0.16, 0.44),
  };
}

/** Gentle hill horizon contour so the meadow meets the sky organically instead of a ruler-flat bar. */
function hillHorizon(u: number, baseV: number): number {
  const ridge = Math.sin((u - 0.18) * Math.PI * 1.15) * 0.022;
  // Sit slightly behind the subject's feet so the building/trunk is firmly planted in the grass.
  return clamp(baseV - 0.045 - ridge, 0.52, 0.86);
}

function backdropAt(
  u: number,
  v: number,
  baseV: number,
  footWidth: number,
  sky: { readonly high: Rgb; readonly mid: Rgb; readonly low: Rgb },
  ground: { readonly hill: Rgb; readonly far: Rgb; readonly near: Rgb },
): Rgb {
  const horizon = hillHorizon(u, baseV);
  if (v < horizon) {
    const t = clamp(v / Math.max(0.05, horizon));
    const [a, b, f] =
      t < 0.52
        ? [sky.high, sky.mid, t / 0.52]
        : [sky.mid, sky.low, (t - 0.52) / 0.48];
    return [lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)];
  }
  const g = clamp((v - horizon) / Math.max(0.05, 1 - horizon));
  // Soft atmospheric mist right along the distant hill crest blending into meadow grass.
  const mist = Math.exp(-g * 12) * 0.22;
  const baseR = lerp(
    lerp(ground.hill[0], ground.far[0], Math.min(1, g * 2.2)),
    ground.near[0],
    g,
  );
  const baseG = lerp(
    lerp(ground.hill[1], ground.far[1], Math.min(1, g * 2.2)),
    ground.near[1],
    g,
  );
  const baseB = lerp(
    lerp(ground.hill[2], ground.far[2], Math.min(1, g * 2.2)),
    ground.near[2],
    g,
  );
  // Soft grounded contact shadow right under the subject's footprint.
  const dx = (u - 0.5) / footWidth;
  const dy = (v - (baseV + 0.008)) / 0.048;
  const shade = 1 - 0.28 * Math.exp(-(dx * dx + dy * dy));
  return [
    lerp(baseR, sky.low[0], mist) * shade,
    lerp(baseG, sky.low[1], mist) * shade,
    lerp(baseB, sky.low[2], mist) * shade,
  ];
}

function groundColors(
  hour: number,
  colors: Blend,
): {
  readonly sky: { readonly high: Rgb; readonly mid: Rgb; readonly low: Rgb };
  readonly ground: {
    readonly hill: Rgb;
    readonly far: Rgb;
    readonly near: Rgb;
  };
} {
  const [first, second, share] = colors;
  const air = airBetween(
    [countryOf(first), countryOf(second), clamp(share)],
    hour,
  );
  // Keep meadows luminous by day and softly moonlit (never pitch black) at night.
  const lit = (base: Rgb, floorLight: Rgb): Rgb => [
    clamp(
      Math.max(
        floorLight[0],
        base[0] * (air.ambient * air.air[0] * 0.95 + air.beam[0] * 0.62),
      ),
    ),
    clamp(
      Math.max(
        floorLight[1],
        base[1] * (air.ambient * air.air[1] * 0.95 + air.beam[1] * 0.62),
      ),
    ),
    clamp(
      Math.max(
        floorLight[2],
        base[2] * (air.ambient * air.air[2] * 0.95 + air.beam[2] * 0.62),
      ),
    ),
  ];
  return {
    sky: air.sky,
    ground: {
      hill: lit([0.56, 0.68, 0.45], [0.14, 0.22, 0.22]),
      far: lit([0.46, 0.6, 0.34], [0.12, 0.19, 0.18]),
      near: lit([0.36, 0.49, 0.27], [0.09, 0.15, 0.15]),
    },
  };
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
} {
  if (sx < 0 || sy < 0 || sx >= portrait.width || sy >= portrait.height) {
    return { r: 0, g: 0, b: 0, a: 0, part: "none" };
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
  const nearest = at(
    Math.min(portrait.width - 1, Math.round(sx)),
    Math.min(portrait.height - 1, Math.round(sy)),
  );
  return {
    r: bilerp(0),
    g: bilerp(1),
    b: bilerp(2),
    a: bilerp(3),
    part: PARTS[portrait.faces[nearest] as number] ?? "none",
  };
}

function classifySpot(
  alpha: number,
  part: string,
  u: number,
  v: number,
  baseV: number,
  backdrop: SeenBackdrop,
): {
  readonly kind: number;
  readonly distance: number;
  readonly material: number;
} {
  if (alpha >= COVERED) {
    return {
      kind: KIND_INDEX[subjectKind(backdrop.kind, part)],
      distance: backdrop.distance,
      material: MATERIAL_INDEX[MATERIAL_BY_PART[part] ?? "other"],
    };
  }
  const horizon = hillHorizon(u, baseV);
  if (v < horizon) {
    return {
      kind: KIND_INDEX.air,
      distance: Infinity,
      material: MATERIAL_INDEX.other,
    };
  }
  const depth = 1 + (1 - v) / Math.max(0.08, 1 - horizon);
  return {
    kind: KIND_INDEX.ground,
    distance: backdrop.distance * depth,
    material: MATERIAL_INDEX.other,
  };
}

/** Composites an `Alone.picture()` portrait onto the hour's sky & rolling meadow for Gaia's brush planner. */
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
      const bg = backdropAt(u, v, placed.baseV, placed.footWidth, sky, ground);
      const fg = samplePortrait(portrait, sx, sy);
      colors[i * 3] = fg.r * fg.a + bg[0] * (1 - fg.a);
      colors[i * 3 + 1] = fg.g * fg.a + bg[1] * (1 - fg.a);
      colors[i * 3 + 2] = fg.b * fg.a + bg[2] * (1 - fg.a);
      const spot = classifySpot(fg.a, fg.part, u, v, placed.baseV, backdrop);
      kinds[i] = spot.kind;
      distances[i] = spot.distance;
      materials[i] = spot.material;
    }
  }
  return { width, height, colors, kinds, distances, materials };
}
