// Stepped circular or octagonal dressed-stone plinth with beveled capstones and
// cobbled apron, grounded cleanly to `sink`. Moss in joints and chipped or
// fallen blocks appear at high age.

import {
  TAU,
  type Vec3,
  clamp,
  drawsFrom,
  lerp,
  noise,
  oneOf,
} from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { boxOf, cylinderOf } from "../bodies.ts";
import type { Age, Form, Post } from "../form.ts";
import { reshaped } from "../home/sheets.ts";
import { R } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import { Paint, type Parts, TINT } from "../paint/paint.ts";
import { spread } from "../paint/touches.ts";
import { normalized } from "../paint/turns.ts";
import { Matrix4 } from "../three.ts";
import {
  STONE_HUES,
  type StoneHue,
  type StonePalette,
  measureForm,
} from "./budget.ts";

export interface StonePlinthAsked {
  readonly age: Age;
  readonly seed: number;
  /** Outer radius of the lowest step in meters. */
  readonly radius?: number;
  /** Total top platform height in meters. */
  readonly height?: number;
  /** Number of concentric stepped tiers (1..3). */
  readonly steps?: number;
  /** Plan outline: octagonal or circular. */
  readonly shape?: "octagonal" | "circular";
  /** Stone hue family matching landmark palettes. */
  readonly stone?: StoneHue;
  /** Foundation sink depth in meters (1.2 m for slopes, or 0.05 m for flat pads). */
  readonly sink?: number;
  /** Whether to lay a cobbled flagstone apron around the foot. */
  readonly hasApron?: boolean;
}

const DECAY = [0, 0.14, 0.42, 0.74, 1] as const;

/** Shared lichen & moss joint cushion part (24 marks <= 64). */
function jointMoss(marks: Marks, draw: Draw): void {
  for (const [x, z] of spread(24, draw)) {
    const s = lerp(0.14, 0.28, draw());
    marks.add({
      p: [x * 0.75, 0.02 + draw() * 0.08, z * 0.75],
      n: normalized([x * 0.3, 0.9, z * 0.3]),
      dir: [wobble(draw, 1), 0.2, wobble(draw, 1)],
      w: s,
      h: s * 0.78,
      mark: oneOf([MARK.ragged, MARK.blot, MARK.leaves, MARK.birch], draw),
      row: TINT,
      tone: -0.08 + wobble(draw, 0.1),
      ao: 0.8 + 0.2 * draw(),
      face: 0.35,
      lift: 0.012,
      seed: draw(),
    });
  }
}

/** One dressed ashlar or beveled capstone block with subtle knocked edges. */
function dressedBlock(
  paint: Paint,
  draw: Draw,
  pose: Matrix4,
  [w, h, d]: Vec3,
  row: number,
  tone: number,
  rough: number,
  bevelTop: number,
): void {
  const k = draw() * 80;
  const body = reshaped(boxOf(w, h, d, 2, 1, 2).apart(), ([x, y, z]) => {
    const stray = (off: number): number =>
      (noise(x * 3.1 + off + k, y * 2.5 + z * 3.1 + off) - 0.5) * 2 * rough;
    const isTop = y > 0;
    const inset = isTop ? 1 - bevelTop : 1;
    return [
      x * inset + stray(1) * w,
      y + stray(4) * h,
      z * inset + stray(8) * d,
    ];
  });
  paint.wood.add(body.relit(), row, tone, pose);
}

interface PlinthSpec {
  readonly paint: Paint;
  readonly draw: Draw;
  readonly radius: number;
  readonly height: number;
  readonly tiers: number;
  readonly sides: number;
  readonly hue: StonePalette;
  readonly sink: number;
  readonly decay: number;
  readonly age: Age;
}

/** Solid stepped stone core grounded down to `-sink` with dressed retaining courses so the plinth anchors cleanly into sloped ground. */
function buildCore(spec: PlinthSpec): void {
  const { paint, draw, radius, height, tiers, sides, hue, sink, decay } = spec;
  // Sub-grade foundation drum extending down to `-sink`.
  const skirtH = sink + 0.08;
  const skirt = cylinderOf(radius * 1.01, radius * 1.05, skirtH, sides).shifted(
    0,
    -sink + skirtH * 0.5,
    0,
  );
  paint.wood.add(skirt, hue.main, hue.tone - 0.14);
  // Coursed retaining ashlar blocks along the upper sub-grade skirt for exposed downhill slopes.
  if (sink >= 0.8) {
    const count =
      sides === 8 ? 8 : Math.max(10, Math.round((TAU * radius) / 0.62));
    const segW = (TAU * (radius * 1.02)) / count;
    for (const courseY of [-0.52, -0.2]) {
      for (let i = 0; i < count; i++) {
        const a = ((i + (courseY < -0.3 ? 0.5 : 0)) / count) * TAU;
        const pose = new Matrix4()
          .makeTranslation(
            Math.sin(a) * (radius * 0.96),
            courseY,
            Math.cos(a) * (radius * 0.96),
          )
          .multiply(new Matrix4().makeRotationY(a));
        dressedBlock(
          paint,
          draw,
          pose,
          [segW * 0.96, 0.3, 0.24],
          draw() < 0.7 ? hue.main : hue.alt,
          hue.tone - 0.09 + wobble(draw, 0.08),
          0.03 + decay * 0.02,
          0.04,
        );
      }
    }
  }
  for (let t = 0; t < tiers; t++) {
    const frac = t / tiers;
    const r = radius * lerp(1, 0.72, frac);
    const y0 = (t / tiers) * height;
    const stepH = height / tiers;
    const core = cylinderOf(r * 0.96, r * 0.98, stepH, sides).shifted(
      0,
      y0 + stepH * 0.5,
      0,
    );
    paint.wood.add(core, hue.main, hue.tone - 0.08);
  }
}

/** Dressed ashlar blocks and beveled capstones wrapping each tier. */
function buildTierBlocks(spec: PlinthSpec, tier: number): void {
  const { paint, draw, radius, height, tiers, sides, hue, decay, age } = spec;
  const r = radius * lerp(1, 0.72, tier / tiers);
  const y0 = (tier / tiers) * height;
  const stepH = height / tiers;
  const capH = clamp(stepH * 0.28, 0.07, 0.12);
  const riserH = Math.max(0.08, stepH - capH);
  const count = sides === 8 ? 8 : Math.max(10, Math.round((TAU * r) / 0.52));
  const segW = (TAU * r) / count;
  for (let i = 0; i < count; i++) {
    const a = ((i + 0.5) / count) * TAU;
    const chipped = decay > 0.45 && draw() < decay * 0.24;
    const tilt = chipped ? wobble(draw, 0.14) : wobble(draw, 0.015);
    // Riser stone course.
    const riserPose = new Matrix4()
      .makeTranslation(
        Math.sin(a) * (r - 0.11),
        y0 + riserH * 0.5,
        Math.cos(a) * (r - 0.11),
      )
      .multiply(new Matrix4().makeRotationY(a))
      .multiply(new Matrix4().makeRotationZ(tilt * 0.4));
    dressedBlock(
      paint,
      draw,
      riserPose,
      [segW * 0.96, riserH - 0.012, 0.24],
      draw() < 0.75 ? hue.main : hue.alt,
      hue.tone - 0.04 + wobble(draw, 0.09),
      0.025 + decay * 0.025,
      0.03,
    );
    // Beveled overhanging capstone (some knocked loose at age 4).
    if (age >= 4 && draw() < 0.2) continue;
    const capPose = new Matrix4()
      .makeTranslation(
        Math.sin(a) * (r - 0.08),
        y0 + riserH + capH * 0.5,
        Math.cos(a) * (r - 0.08),
      )
      .multiply(new Matrix4().makeRotationY(a))
      .multiply(new Matrix4().makeRotationX(tilt));
    dressedBlock(
      paint,
      draw,
      capPose,
      [segW * 1.02, capH, 0.34],
      hue.trim,
      hue.tone + 0.03 + wobble(draw, 0.08),
      0.02 + decay * 0.03,
      0.1,
    );
  }
}

/** Cobbled flagstone apron around the foot and fallen chipped blocks at high age. */
function buildApron(spec: PlinthSpec): void {
  const { paint, draw, radius, hue, decay, age } = spec;
  const apronCount = Math.max(14, Math.round(radius * 12));
  for (let i = 0; i < apronCount; i++) {
    const a = ((i + wobble(draw, 0.25)) / apronCount) * TAU;
    const ring = i % 2 === 0 ? radius + 0.24 : radius + 0.54;
    const d = ring + wobble(draw, 0.08);
    const pose = new Matrix4()
      .makeTranslation(
        Math.sin(a) * d,
        -0.01 + wobble(draw, 0.015),
        Math.cos(a) * d,
      )
      .multiply(new Matrix4().makeRotationY(a + wobble(draw, 0.3)))
      .multiply(new Matrix4().makeRotationX(decay * wobble(draw, 0.14)));
    dressedBlock(
      paint,
      draw,
      pose,
      [lerp(0.28, 0.48, draw()), 0.09, lerp(0.24, 0.4, draw())],
      draw() < 0.65 ? R.stone : R.earth,
      -0.06 + wobble(draw, 0.1),
      0.04,
      0.14,
    );
  }
  // Chipped fallen blocks tumbled onto the apron in ruin.
  const fallen = age >= 4 ? 6 : 0;
  const count = age === 3 ? 3 : fallen;
  for (let i = 0; i < count; i++) {
    const a = draw() * TAU;
    const d = radius + lerp(0.18, 0.72, draw());
    const pose = new Matrix4()
      .makeTranslation(Math.sin(a) * d, 0.06, Math.cos(a) * d)
      .multiply(new Matrix4().makeRotationY(draw() * TAU))
      .multiply(new Matrix4().makeRotationZ(wobble(draw, 0.5)));
    dressedBlock(
      paint,
      draw,
      pose,
      [
        lerp(0.22, 0.36, draw()),
        lerp(0.12, 0.18, draw()),
        lerp(0.18, 0.28, draw()),
      ],
      hue.trim,
      hue.tone - 0.05,
      0.06,
      0.08,
    );
  }
}

/** Moss tufts in stone joints and grass/lichen weathering across the plinth. */
function buildWeathering(spec: PlinthSpec): void {
  const { paint, draw, radius, height, tiers, decay } = spec;
  const mossCount = Math.round(lerp(4, 18, decay));
  for (let i = 0; i < mossCount; i++) {
    const tier = i % tiers;
    const r = radius * lerp(1, 0.72, tier / tiers);
    const a = draw() * TAU;
    const y = ((tier + 1) / tiers) * height - 0.02;
    paint.part("parts/plinth-moss", i % 6, jointMoss, {
      bag: "leaves",
      p: [Math.sin(a) * (r + 0.02), y, Math.cos(a) * (r + 0.02)],
      turn: draw() * TAU,
      size: lerp(0.18, 0.38, decay) * lerp(0.8, 1.25, draw()),
      full: lerp(0.35, 1, decay),
      row: draw() < 0.72 ? R.moss : R.lichen,
      tone: -0.08 + wobble(draw, 0.08),
    });
  }
  // Top platform moss & grass blades when neglected.
  const blades = Math.round(decay * 26);
  const topR = radius * lerp(1, 0.72, (tiers - 1) / tiers) * 0.85;
  for (let i = 0; i < blades; i++) {
    const a = draw() * TAU;
    const d = Math.sqrt(draw()) * topR;
    paint.bags.leaves.add({
      p: [Math.sin(a) * d, height + 0.05, Math.cos(a) * d],
      n: UP,
      dir: [wobble(draw, 0.4), 1, wobble(draw, 0.4)],
      w: lerp(0.08, 0.16, draw()),
      h: lerp(0.022, 0.04, draw()),
      mark: MARK.streak,
      row: draw() < 0.5 ? R.lawn : R.moss,
      tone: -0.1 + wobble(draw, 0.08),
      face: 0.8,
      seed: draw(),
    });
  }
}

const PLINTH_DEFAULTS = {
  radius: 1.6,
  height: 0.72,
  steps: 2,
  shape: "octagonal",
  stone: "honey",
  sink: 1.2,
  hasApron: true,
} as const;

/** Builds a stepped circular or octagonal dressed-stone plinth sub-part. */
export function stonePlinth(asked: StonePlinthAsked, parts: Parts): Form {
  const { age, seed, radius, height, steps, shape, stone, sink, hasApron } = {
    ...PLINTH_DEFAULTS,
    ...asked,
  };
  const draw = drawsFrom(seed * 211 + 53);
  const paint = new Paint(parts);
  const tiers = clamp(Math.round(steps), 1, 3);
  const spec: PlinthSpec = {
    paint,
    draw,
    radius,
    height,
    tiers,
    sides: shape === "octagonal" ? 8 : 20,
    hue: STONE_HUES[stone],
    sink: Math.max(0.05, sink),
    decay: DECAY[age],
    age,
  };
  buildCore(spec);
  for (let t = 0; t < tiers; t++) buildTierBlocks(spec, t);
  if (hasApron) buildApron(spec);
  buildWeathering(spec);
  const solids: Post[] = [{ at: [0, 0, 0], radius: radius * 0.92, height }];
  const size = measureForm([paint]);
  return {
    paints: [paint],
    ...size,
    sink: spec.sink,
    solids,
    lamps: [],
    front: { at: [0, 0, size.radius + 1.2], turn: 0 },
  };
}
