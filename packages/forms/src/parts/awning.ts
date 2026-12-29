// Striped canvas awning: timber posts, diagonal knee brackets, gently sagging
// striped canopy with scalloped valance and crisp brush marks. Torn edges and
// faded stripes appear at high age.

import {
  TAU,
  type Vec3,
  drawsFrom,
  fbm,
  lerp,
  noise,
  oneOf,
} from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import type { Age, Form, Post } from "../form.ts";
import { R } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import { Paint, type Parts, TINT } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { Surface, gridOf } from "../surface.ts";
import { measureForm } from "./budget.ts";

const STRIPE_RAMPS = {
  coral: R.coral,
  blue: R.sky,
  ochre: R.ochre,
  rose: R.rose,
} as const;

export type AwningStripe = keyof typeof STRIPE_RAMPS;

export interface AwningAsked {
  readonly age: Age;
  readonly seed: number;
  /** Canopy width along x in meters. */
  readonly width?: number;
  /** Canopy projection depth along z in meters. */
  readonly depth?: number;
  /** Back eaves height in meters. */
  readonly height?: number;
  /** Colored stripe ramp alternating with cream canvas. */
  readonly stripe?: AwningStripe;
  /** Freestanding 4-post market canopy vs wall-mounted 2-front-post porch awning. */
  readonly hasBackPosts?: boolean;
}

const DECAY = [0, 0.14, 0.4, 0.72, 1] as const;

/** Shared woven canvas brushstroke part (18 marks <= 64) swaying in lockstep with canopy flex. */
function clothWeave(marks: Marks, draw: Draw): void {
  for (let i = 0; i < 18; i++) {
    const along = i < 12;
    marks.add({
      p: [wobble(draw, 0.85), 0.012, wobble(draw, 1.45)],
      n: UP,
      dir: along ? [0, 0, 1] : [1, 0, 0],
      w: lerp(0.24, 0.52, draw()),
      h: lerp(0.025, 0.06, draw()),
      mark: oneOf([MARK.streak, MARK.flat], draw),
      row: TINT,
      tone: wobble(draw, 0.06) - 0.02,
      face: 0,
      lift: 0.01,
      flex: 0.04,
      seed: draw(),
    });
  }
}

/** Canopy surface wind-flex weight at normalized depth `v` for a stripe reaching `maxV`. */
function canopyFlex(v: number, maxV: number): number {
  if (v <= 0 || maxV <= 0) return 0;
  const f = Math.min(1, v / maxV);
  if (maxV >= 0.94) {
    return f >= 1 ? 0 : Math.sin(Math.PI * f) * 0.25;
  }
  return f ** 1.3 * 0.42;
}

interface AwningSpec {
  readonly paint: Paint;
  readonly draw: Draw;
  readonly width: number;
  readonly depth: number;
  readonly backH: number;
  readonly frontH: number;
  readonly decay: number;
  readonly age: Age;
  readonly stripeRow: number;
  readonly clothSeed: number;
  readonly solids: Post[];
}

/** Timber posts, eaves beams, rafters and diagonal knee brackets. */
function buildFrame(spec: AwningSpec, hasBackPosts: boolean): void {
  const { paint, draw, width, depth, backH, frontH, decay, solids } = spec;
  const hx = width * 0.48;
  const hz = depth * 0.48;
  const rows: readonly (readonly [z: number, h: number])[] = hasBackPosts
    ? [
        [-hz, backH],
        [hz, frontH],
      ]
    : [[hz, frontH]];
  for (const [z, topH] of rows) {
    for (const side of [-1, 1]) {
      const x = side * hx;
      const leanX = decay * wobble(draw, 0.09);
      const leanZ = decay * wobble(draw, 0.09);
      paint.built.bar(
        [x, -0.4, z],
        [x + leanX, topH, z + leanZ],
        [0.11, 0.11],
        R.timber,
        -0.05 + wobble(draw, 0.06),
      );
      solids.push({ at: [x, 0, z], radius: 0.14, height: topH });
      // Diagonal knee bracket bracing post to eaves beam.
      if (decay < 0.85 || draw() > 0.3) {
        paint.built.bar(
          [x, topH - 0.46, z],
          [x - side * 0.44, topH - 0.04, z],
          [0.07, 0.07],
          R.timber,
          -0.02,
        );
      }
    }
    paint.built.bar(
      [-hx - 0.12, topH, z],
      [hx + 0.12, topH, z],
      [0.1, 0.1],
      R.timber,
      -0.04,
    );
  }
  if (!hasBackPosts) {
    // Wall-mounted ledger beam + diagonal wall brackets so the back edge anchors cleanly.
    paint.built.bar(
      [-hx - 0.08, backH, -hz],
      [hx + 0.08, backH, -hz],
      [0.12, 0.14],
      R.timber,
      -0.06,
    );
    for (const side of [-1, 1]) {
      paint.built.bar(
        [side * hx, backH - 0.52, -hz],
        [side * hx, backH - 0.04, -hz + 0.54],
        [0.075, 0.075],
        R.timber,
        -0.04,
      );
    }
  }
  // Sloping side rafters + ridge purlin.
  for (const side of [-1, 0, 1]) {
    paint.built.bar(
      [side * hx, backH, -hz],
      [side * hx, frontH, hz],
      [0.08, 0.08],
      R.timber,
      -0.05,
    );
  }
}

/** Canopy surface height with natural catenary sag between rafters. */
function canopyPoint(spec: AwningSpec, u: number, v: number): Vec3 {
  const { width, depth, backH, frontH, decay, clothSeed } = spec;
  const x = lerp(-width * 0.5, width * 0.5, u);
  const z = lerp(-depth * 0.5, depth * 0.52, v);
  const baseY = lerp(backH + 0.04, frontH + 0.04, v);
  const bayWave = Math.sin(u * Math.PI * 2) ** 2;
  const sag =
    (0.08 + decay * 0.1) * Math.sin(v * Math.PI) * (0.45 + 0.55 * bayWave);
  const flutter = 0.025 * (noise(u * 5 + clothSeed, v * 5) - 0.5);
  return [x, baseY - sag + flutter, z];
}

/** Monotonic outer-edge tear reach for a stripe so cloth always stays anchored to its back ledger. */
function stripeReach(
  spec: AwningSpec,
  stripeIndex: number,
  uMid: number,
): number {
  const { age, clothSeed } = spec;
  if (age <= 2) return 1;
  const n = fbm(uMid * 3.8 + clothSeed, stripeIndex * 0.7 + clothSeed, 2);
  if (age === 3) return lerp(0.84, 1, n);
  return lerp(0.28, 0.56, n);
}

/** Builds one striped canvas ribbon (either colored or cream) anchored continuously from the back ledger. */
function buildStripeRibbon(
  spec: AwningSpec,
  stripeIndex: number,
  stripes: number,
): number {
  const { paint, draw, decay, age, stripeRow, clothSeed } = spec;
  const u0 = stripeIndex / stripes;
  const u1 = (stripeIndex + 1) / stripes;
  const maxV = stripeReach(spec, stripeIndex, (u0 + u1) * 0.5);
  const isColored = stripeIndex % 2 === 0;
  const row = resolveStripeRow(isColored, stripeRow, age);
  // Traverse v from maxV -> 0 so gridOf triangle normals point upward (+Y).
  const rows = Math.max(2, Math.round(8 * maxV));
  const mesh = gridOf(
    (su, sv) => canopyPoint(spec, lerp(u0, u1, su), lerp(maxV, 0, sv)),
    2,
    rows,
  );
  const tones = Float32Array.from({ length: mesh.count }, (_, i) => {
    const sv = 1 - Math.floor(i / 3) / rows;
    const stain = decay * 0.16 * noise(i * 0.4 + stripeIndex, clothSeed);
    const fade = isColored ? -decay * 0.08 : -decay * 0.12;
    return lerp(0.06, -0.04, sv) + fade - stain;
  });
  const flex = Float32Array.from({ length: mesh.count }, (_, i) => {
    const rowIdx = Math.floor(i / 3);
    if (rowIdx === rows) return 0;
    const sv = rowIdx / rows;
    return canopyFlex((1 - sv) * maxV, maxV);
  });
  const cloth = new Surface(
    mesh.positions,
    mesh.normals,
    mesh.index,
    tones,
    flex,
  );
  paint.washes.push({
    mesh: cloth,
    row,
    patch: 0.75,
    rough: 0.08,
  });
  // Shaded underside face so edge-on views read as solid canvas rather than vanishing.
  const underPos = Float32Array.from(mesh.positions);
  const underNorm = Float32Array.from(mesh.normals, (n) => -n);
  for (let i = 1; i < underPos.length; i += 3) {
    underPos[i] = (underPos[i] as number) - 0.014;
  }
  const underIdx: number[] = [];
  for (let i = 0; i < mesh.index.length; i += 3) {
    underIdx.push(
      mesh.index[i] as number,
      mesh.index[i + 2] as number,
      mesh.index[i + 1] as number,
    );
  }
  const underTones = Float32Array.from(tones, (t) => t - 0.1);
  paint.washes.push({
    mesh: new Surface(underPos, underNorm, underIdx, underTones, flex),
    row,
    patch: 0.75,
    rough: 0.08,
  });
  // Crisp painterly weave strokes positioned where canopy sway (0.28 * flex) matches part flex 0.04.
  const weaveStops = maxV >= 0.94 ? [0.22, 0.78] : [maxV * 0.55];
  for (const vFrac of weaveStops) {
    if (vFrac > maxV - 0.06) continue;
    const pt = canopyPoint(spec, (u0 + u1) * 0.5, vFrac);
    paint.part(
      "parts/awning-weave",
      (stripeIndex + (vFrac > 0.5 ? 3 : 0)) % 6,
      clothWeave,
      {
        bag: "solids",
        p: [pt[0], pt[1] + 0.015, pt[2]],
        turn: wobble(draw, 0.08),
        size: spec.depth * 0.24,
        mark: 0.28,
        full: lerp(0.7, 0.4, decay),
        row,
        tone: -0.02 - decay * 0.08,
      },
    );
  }
  return maxV;
}

function resolveStripeRow(
  isColored: boolean,
  stripeRow: number,
  age: Age,
): number {
  if (age >= 4) return isColored ? R.earth : R.bone;
  return isColored ? stripeRow : R.cream;
}

/** Scalloped hanging front valance skirt, only where the stripe reaches the front eaves beam. */
function buildValance(
  spec: AwningSpec,
  stripes: number,
  reaches: readonly number[],
): void {
  const { paint, draw, decay, age, stripeRow } = spec;
  const drop = 0.28;
  for (let i = 0; i < stripes; i++) {
    if ((reaches[i] ?? 0) < 0.94) continue;
    if (age >= 4 && draw() < 0.42) continue;
    const u0 = i / stripes;
    const u1 = (i + 1) / stripes;
    const left = canopyPoint(spec, u0, 1);
    const right = canopyPoint(spec, u1, 1);
    const mid = canopyPoint(spec, (u0 + u1) * 0.5, 1);
    const tabDrop = drop * (age >= 3 ? lerp(0.45, 1.15, draw()) : 1);
    const sway = wobble(draw, 0.04 + decay * 0.06);
    const corners: Vec3[] = [
      left,
      right,
      [right[0], right[1] - tabDrop * 0.62, right[2] + sway],
      [mid[0], mid[1] - tabDrop, mid[2] + sway * 1.4],
      [left[0], left[1] - tabDrop * 0.62, left[2] + sway],
    ];
    const index = [0, 4, 3, 0, 3, 1, 1, 3, 2];
    const backIndex = [0, 3, 4, 0, 1, 3, 1, 2, 3];
    const backCorners: Vec3[] = corners.map(([cx, cy, cz]) => [
      cx,
      cy,
      cz - 0.008,
    ]);
    const valanceFlex = [0, 0, 0.36, 0.58, 0.36];
    const row = resolveStripeRow(i % 2 === 0, stripeRow, age);
    paint.wood.add(
      Surface.of(corners, index, undefined, valanceFlex),
      row,
      -0.06 - decay * 0.1,
    );
    paint.wood.add(
      Surface.of(backCorners, backIndex, undefined, valanceFlex),
      row,
      -0.12 - decay * 0.1,
    );
    // Ragged fringe dabs moving in lockstep (0.28 * surfaceFlex) with the fluttering valance tip.
    if (decay > 0.35) {
      paint.bags.solids.add({
        p: [mid[0], mid[1] - tabDrop * 0.9, mid[2] + 0.02],
        n: normalized([0, -0.1, 1]),
        dir: [wobble(draw, 0.3), -1, 0],
        w: lerp(0.08, 0.16, draw()),
        h: lerp(0.03, 0.06, draw()),
        mark: MARK.ragged,
        row,
        tone: -0.14,
        face: 0.25,
        flex: 0.52 * 0.28,
        seed: draw(),
      });
    }
  }
  // Rain stains constrained to intact canvas and flexing in lockstep with the canopy.
  for (let i = 0; i < Math.round(decay * 14); i++) {
    const u = draw();
    const sIdx = Math.min(stripes - 1, Math.floor(u * stripes));
    const reach = reaches[sIdx] ?? 1;
    const v = draw() * reach * 0.92;
    const pt = canopyPoint(spec, u, v);
    paint.bags.stains.add({
      p: [pt[0], pt[1] + 0.02, pt[2]],
      n: UP,
      dir: [Math.cos(draw() * TAU), 0, Math.sin(draw() * TAU)],
      w: lerp(0.18, 0.38, draw()),
      h: lerp(0.14, 0.28, draw()),
      mark: MARK.puff,
      row: R.earth,
      tone: -0.16,
      face: 0,
      lift: 0.015,
      flex: canopyFlex(v, reach) * 0.28,
      seed: draw(),
    });
  }
}

/** Builds a striped canvas awning sub-part with timber posts and knee brackets. */
export function awning(asked: AwningAsked, parts: Parts): Form {
  const {
    age,
    seed,
    width = 3.2,
    depth = 2.1,
    height = 2.45,
    stripe = "coral",
    hasBackPosts = true,
  } = asked;
  const draw = drawsFrom(seed * 173 + 31);
  const paint = new Paint(parts);
  const decay = DECAY[age];
  const solids: Post[] = [];
  const spec: AwningSpec = {
    paint,
    draw,
    width,
    depth,
    backH: height,
    frontH: height - 0.42,
    decay,
    age,
    stripeRow: STRIPE_RAMPS[stripe],
    clothSeed: draw() * 40 + seed * 0.7,
    solids,
  };
  buildFrame(spec, hasBackPosts);
  const stripes = Math.max(5, Math.round(width / 0.38) | 1);
  const reaches: number[] = [];
  for (let i = 0; i < stripes; i++) {
    reaches.push(buildStripeRibbon(spec, i, stripes));
  }
  buildValance(spec, stripes, reaches);
  const size = measureForm([paint]);
  return {
    paints: [paint],
    ...size,
    sink: 0.4,
    solids,
    lamps: [],
    front: { at: [0, 0, depth * 0.5 + 1.2], turn: 0 },
  };
}
