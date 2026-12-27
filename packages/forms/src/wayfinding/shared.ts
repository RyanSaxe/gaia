// Shared pure helpers and instanced Parts (each <= 64 marks) for wayfinding,
// yard craft, and richer nature fixtures.

import { TAU, type Vec3, lerp, noise, oneOf } from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { boxOf } from "../bodies.ts";
import type { Age, Block, Form, Lamp, Post, Weight } from "../form.ts";
import { reshaped } from "../home/sheets.ts";
import { R } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import type { Paint } from "../paint/paint.ts";
import { TINT } from "../paint/paint.ts";
import { spread } from "../paint/touches.ts";
import { normalized } from "../paint/turns.ts";
import { budgetFor, keepBudget, measureForm } from "../parts/budget.ts";
import { Matrix4 } from "../three.ts";

/** Decay fraction from age 0 (thriving) to age 4 (ruined). */
export const DECAY = [0, 0.14, 0.4, 0.72, 1] as const;

/** Overall scale multiplier across weights 0..4. */
export const WEIGHT_SCALE = [0.78, 0.89, 1.0, 1.13, 1.26] as const;

/** Shared moss cushion part (24 marks <= 64). */
export function mossCushion(marks: Marks, draw: Draw): void {
  for (const [x, z] of spread(24, draw)) {
    const s = lerp(0.14, 0.28, draw());
    marks.add({
      p: [x * 0.78, 0.02 + draw() * 0.07, z * 0.78],
      n: normalized([x * 0.35, 0.9, z * 0.35]),
      dir: [wobble(draw, 1), 0.15, wobble(draw, 1)],
      w: s,
      h: s * 0.8,
      mark: oneOf([MARK.ragged, MARK.blot, MARK.leaves, MARK.birch], draw),
      row: TINT,
      tone: -0.06 + wobble(draw, 0.1),
      ao: 0.8 + 0.2 * draw(),
      face: 0.38,
      lift: 0.012,
      seed: draw(),
    });
  }
}

/** Shared airy leaf spray part for climbers, hedges and borders (28 marks <= 64). */
export function leafSpray(marks: Marks, draw: Draw): void {
  for (const [x, z] of spread(28, draw)) {
    const y = wobble(draw, 0.65);
    const s = lerp(0.14, 0.27, draw());
    const topLit = y > 0.05;
    marks.add({
      p: [x * 0.72, y, z * 0.72],
      n: normalized([x * 0.6, 0.55 + y * 0.3, z * 0.6]),
      dir: [wobble(draw, 0.8), topLit ? 0.35 : -0.75, wobble(draw, 0.8)],
      w: s,
      h: s * 0.82,
      mark: oneOf([MARK.leaves, MARK.birch, MARK.ragged, MARK.lobed], draw),
      row: topLit ? TINT : R.deep,
      tone: (topLit ? 0.04 : -0.1) + wobble(draw, 0.08),
      ao: topLit ? 0.95 : 0.75,
      face: 0.48,
      lift: 0.015,
      flex: 0.01,
      seed: draw(),
    });
  }
}

/** Shared wildflower tuft part with stems and bright blossoms (24 marks <= 64). */
export function flowerTuft(marks: Marks, draw: Draw): void {
  for (let i = 0; i < 14; i++) {
    const a = draw() * TAU;
    const d = Math.sqrt(draw()) * 0.42;
    const h = lerp(0.18, 0.44, draw());
    marks.add({
      p: [Math.cos(a) * d, h * 0.5, Math.sin(a) * d],
      n: normalized([Math.cos(a) * 0.4, 0.9, Math.sin(a) * 0.4]),
      dir: [Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3],
      w: h * 0.65,
      h: lerp(0.025, 0.045, draw()),
      mark: MARK.blade,
      row: draw() < 0.65 ? R.lawn : R.leaf,
      tone: -0.06 + wobble(draw, 0.08),
      face: 0.6,
      flex: 0.012,
      seed: draw(),
    });
  }
  for (let i = 0; i < 10; i++) {
    const a = draw() * TAU;
    const d = Math.sqrt(draw()) * 0.36;
    const h = lerp(0.28, 0.52, draw());
    const s = lerp(0.055, 0.095, draw());
    marks.add({
      p: [Math.cos(a) * d, h, Math.sin(a) * d],
      n: UP,
      dir: [Math.cos(a), 0.3, Math.sin(a)],
      w: s,
      h: s * 0.92,
      mark: oneOf([MARK.petal, MARK.dab, MARK.dots], draw),
      row: TINT,
      tone: 0.04 + wobble(draw, 0.08),
      face: 0.85,
      lift: 0.016,
      flex: 0.014,
      seed: draw(),
    });
  }
}

/** Shared grass tuft part for grounding bases and crevices (20 marks <= 64). */
export function grassTuft(marks: Marks, draw: Draw): void {
  for (let i = 0; i < 20; i++) {
    const a = draw() * TAU;
    const d = Math.sqrt(draw()) * 0.48;
    const h = lerp(0.18, 0.48, draw());
    marks.add({
      p: [Math.cos(a) * d, h * 0.48, Math.sin(a) * d],
      n: UP,
      dir: [Math.cos(a) * 0.42, 1, Math.sin(a) * 0.42],
      w: h * 0.72,
      h: lerp(0.024, 0.044, draw()),
      mark: MARK.blade,
      row: TINT,
      tone: -0.06 + wobble(draw, 0.1),
      face: 0.65,
      flex: 0.015,
      seed: draw(),
    });
  }
}

/** Shared woodland fern crown spray part (30 marks <= 64). */
export function fernSpray(marks: Marks, draw: Draw): void {
  const fronds = 5;
  for (let f = 0; f < fronds; f++) {
    const a = (f / fronds) * TAU + wobble(draw, 0.25);
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const pitch = lerp(0.45, 0.82, draw());
    for (let s = 0; s < 6; s++) {
      const t = (s + 0.5) / 6;
      const r = t * 0.68;
      const y = Math.sin(pitch) * r - 0.32 * r * r;
      const w = lerp(0.16, 0.06, Math.abs(t - 0.38));
      marks.add({
        p: [cos * r, Math.max(0.03, y), sin * r],
        n: normalized([cos * 0.25, 0.92, sin * 0.25]),
        dir: [cos, 0.35 - t * 0.75, sin],
        w: w * 1.25,
        h: w * 0.58,
        mark: s === 5 ? MARK.dab : MARK.ragged,
        row: s < 2 ? R.deep : TINT,
        tone: lerp(-0.14, 0.05, t) + wobble(draw, 0.05),
        face: 0.4,
        flex: 0.014 * t,
        seed: draw(),
      });
    }
  }
}

/** One dressed ashlar or fieldstone block with soft knocked edges. */
export function roughBlock(
  paint: Paint,
  draw: Draw,
  pose: Matrix4,
  [w, h, d]: Vec3,
  row: number,
  tone: number,
  rough = 0.03,
  bevel = 0.06,
): void {
  const k = draw() * 90;
  const body = reshaped(boxOf(w, h, d, 2, 1, 2).apart(), ([x, y, z]) => {
    const stray = (off: number): number =>
      (noise(x * 3.1 + off + k, y * 2.6 + z * 3.1 + off) - 0.5) * 2 * rough;
    const inset = y > 0 ? 1 - bevel : 1;
    return [
      x * inset + stray(1) * w,
      y + stray(4) * h,
      z * inset + stray(8) * d,
    ];
  });
  paint.wood.add(body.relit(), row, tone, pose);
}

/** Lays a circular cobbled flagstone pad extending slightly below y = 0. */
export function layCobblePad(
  paint: Paint,
  draw: Draw,
  radius: number,
  decay: number,
  stoneRow = R.stone,
): void {
  // Subtle dark earth grout base extending below ground to prevent slope gaps.
  paint.built.box(
    [0, -0.07, 0],
    [radius * 1.8, 0.14, radius * 1.8],
    R.earth,
    -0.14,
  );
  const rings = Math.max(2, Math.round(radius / 0.36));
  for (let r = 0; r < rings; r++) {
    const d = lerp(0.24, radius * 0.9, rings === 1 ? 0.5 : r / (rings - 1));
    const count = Math.max(6, Math.round((TAU * d) / 0.36));
    for (let i = 0; i < count; i++) {
      if (decay > 0.7 && draw() < 0.12) continue;
      const a = ((i + (r % 2) * 0.5 + wobble(draw, 0.2)) / count) * TAU;
      const pose = new Matrix4()
        .makeTranslation(
          Math.sin(a) * d,
          -0.015 + wobble(draw, 0.012),
          Math.cos(a) * d,
        )
        .multiply(new Matrix4().makeRotationY(a + wobble(draw, 0.35)))
        .multiply(new Matrix4().makeRotationX(decay * wobble(draw, 0.12)));
      roughBlock(
        paint,
        draw,
        pose,
        [lerp(0.24, 0.36, draw()), 0.11, lerp(0.2, 0.32, draw())],
        draw() < 0.72 ? stoneRow : R.lichen,
        -0.05 + wobble(draw, 0.1),
        0.04,
        0.12,
      );
    }
  }
}

/** Places grounding grass and optional wildflower tufts around a ring. */
export function dressFoot(
  paint: Paint,
  draw: Draw,
  radius: number,
  age: Age,
  count: number,
  bloomRow?: number,
): void {
  const decay = DECAY[age];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + wobble(draw, 0.35);
    const d = radius * lerp(0.86, 1.15, draw());
    const p: Vec3 = [Math.cos(a) * d, 0, Math.sin(a) * d];
    const isWild = age >= 3;
    paint.part("fixture/grass-tuft", i % 6, grassTuft, {
      bag: "grass",
      p,
      turn: draw() * TAU,
      size: lerp(0.35, 0.62, decay) * lerp(0.8, 1.2, draw()),
      full: lerp(0.55, 1, decay),
      row: isWild && draw() < 0.45 ? R.straw : R.lawn,
      tone: -0.05 + wobble(draw, 0.08),
    });
    if (bloomRow !== undefined && age <= 2 && i % 2 === 0) {
      paint.part("fixture/flower-tuft", i % 6, flowerTuft, {
        bag: "bloom",
        p: [Math.cos(a) * (d * 0.94), 0, Math.sin(a) * (d * 0.94)],
        turn: draw() * TAU,
        size: lerp(0.42, 0.64, draw()),
        full: lerp(1, 0.5, age / 2),
        row: bloomRow,
        tone: wobble(draw, 0.06),
      });
    }
  }
}

/** Finalizes a fixture Form with strict TIER_BUDGETS.fixture enforcement. */
export function finishFixture(
  paint: Paint,
  weight: Weight,
  solids: readonly (Post | Block)[],
  options: {
    readonly sink?: number;
    readonly drape?: number;
    readonly lamps?: readonly Lamp[];
    readonly frontPad?: number;
  } = {},
): Form {
  keepBudget([paint], budgetFor("fixture", weight));
  const size = measureForm([paint]);
  const sink = options.sink ?? 0.05;
  const frontPad = options.frontPad ?? 1.2;
  return {
    paints: [paint],
    ...size,
    sink,
    ...(options.drape === undefined ? {} : { drape: options.drape }),
    solids,
    lamps: options.lamps ?? [],
    front: { at: [0, 0, size.radius + frontPad], turn: 0 },
  };
}
