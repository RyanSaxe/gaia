// Shared civic architecture helpers: dressed stone blocks, hanging lanterns,
// reusable painterly foliage/moss/flower/water Parts (all <= 64 marks), and
// budget-capped Form finalization grounded to sink = 1.2 m.

import {
  type Stream,
  TAU,
  type Vec3,
  drawsFrom,
  lerp,
  noise,
  oneOf,
} from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { boxOf, coneOf, cylinderOf } from "../bodies.ts";
import type { Age, Block, Form, Lamp, Post, Weight } from "../form.ts";
import { reshaped } from "../home/sheets.ts";
import { R } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import { type Paint, TINT } from "../paint/paint.ts";
import { spread } from "../paint/touches.ts";
import { normalized } from "../paint/turns.ts";
import {
  STONE_HUES,
  type StoneHue,
  type StonePalette,
  budgetFor,
  keepBudget,
  measureForm,
} from "../parts/budget.ts";
import { Matrix4, Vector3 } from "../three.ts";

/** Grounding depth required for all plot-scale civic structures. */
export const CIVIC_SINK = 1.2;

/** Decay factor across ages 0 (thriving) .. 4 (ruined). */
export const CIVIC_DECAY = [0, 0.14, 0.4, 0.72, 1] as const;

/** Lamp reach multiplier across ages 0..4 (strictly 0 at age 4). */
export const LAMP_REACH = [1, 0.9, 0.7, 0.42, 0] as const;

/** Lamp emissive tone across ages 0..4. */
export const LAMP_TONE = [0.36, 0.26, 0.12, -0.04, -0.3] as const;

/** Base request accepted by every civic structure builder. */
export interface CivicBaseAsked {
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
  readonly stone?: StoneHue;
}

const STONE_ORDER: readonly StoneHue[] = ["honey", "silver", "chalk", "rose"];

/** Deterministically resolves a stone hue and palette from the request or stream. */
export function resolveStone(
  stone: StoneHue | undefined,
  draw: Draw,
): { readonly hue: StoneHue; readonly palette: StonePalette } {
  const hue = stone ?? oneOf(STONE_ORDER, draw);
  return { hue, palette: STONE_HUES[hue] };
}

/** Forks a deterministic integer seed and draw function from a Stream. */
export function civicStream(
  rand: Stream,
  tag: string,
): { readonly seed: number; readonly draw: Draw } {
  const child = rand.fork(tag);
  const seed = 1 + Math.floor(child.next() * 900_000);
  return { seed, draw: drawsFrom(seed) };
}

/** Picks an indexed value across weight 0..4. */
export const byWeight = (
  values: readonly [number, number, number, number, number],
  weight: Weight,
): number => values[weight];

/** Shared velvety moss & lichen cushion part (24 marks <= 64). */
export function civicMoss(marks: Marks, draw: Draw): void {
  for (const [x, z] of spread(24, draw)) {
    const s = lerp(0.13, 0.28, draw());
    marks.add({
      p: [x * 0.76, 0.02 + draw() * 0.09, z * 0.76],
      n: normalized([x * 0.3, 0.9, z * 0.3]),
      dir: [wobble(draw, 1), 0.18, wobble(draw, 1)],
      w: s,
      h: s * 0.78,
      mark: oneOf([MARK.ragged, MARK.blot, MARK.leaves, MARK.birch], draw),
      row: TINT,
      tone: -0.07 + wobble(draw, 0.11),
      ao: 0.8 + 0.2 * draw(),
      face: 0.38,
      lift: 0.014,
      seed: draw(),
    });
  }
}

const IVY_SIZES = [0.24, 0.19, 0.14] as const;

/** Shared painterly layered ivy spray (32 marks <= 64): deep under-leaves + sunlit tips, never balls. */
export function civicIvy(marks: Marks, draw: Draw): void {
  for (let i = 0; i < 32; i++) {
    let layer: 0 | 1 | 2 = 2;
    if (i < 9) layer = 0;
    else if (i < 23) layer = 1;
    const x = wobble(draw, 0.95);
    const y = lerp(-0.55, 0.55, draw());
    const z = lerp(-0.14, 0.22, layer / 2) + wobble(draw, 0.12);
    const s = IVY_SIZES[layer] * lerp(0.75, 1.25, draw());
    marks.add({
      p: [x * 0.62, y * 0.78, z * 0.45],
      n: normalized([x * 0.4, 0.25 + layer * 0.2, 0.85]),
      dir: [wobble(draw, 0.7), -1, wobble(draw, 0.3)],
      w: s,
      h: s * 0.86,
      mark:
        layer === 0
          ? MARK.ragged
          : oneOf([MARK.leaves, MARK.birch, MARK.lobed, MARK.ragged], draw),
      row: TINT,
      tone: (layer - 1) * 0.1 + wobble(draw, 0.08),
      ao: layer === 0 ? 0.74 : 0.96,
      face: 0.46,
      lift: 0.015 + layer * 0.018,
      flex: 0.008,
      seed: draw(),
    });
  }
}

/** Shared ragged meadow weed tuft part for ruins and joints (22 marks <= 64). */
export function civicWeeds(marks: Marks, draw: Draw): void {
  for (let i = 0; i < 22; i++) {
    const a = draw() * TAU;
    const r = Math.sqrt(draw()) * 0.52;
    const isBlade = i < 16;
    marks.add({
      p: [
        Math.cos(a) * r,
        isBlade ? 0.16 + draw() * 0.22 : 0.06,
        Math.sin(a) * r,
      ],
      n: normalized([Math.cos(a) * 0.35, 0.9, Math.sin(a) * 0.35]),
      dir: [Math.cos(a) * 0.35, 1, Math.sin(a) * 0.35],
      w: isBlade ? lerp(0.14, 0.26, draw()) : lerp(0.12, 0.2, draw()),
      h: isBlade ? lerp(0.028, 0.055, draw()) : lerp(0.1, 0.16, draw()),
      mark: isBlade ? MARK.blade : MARK.ragged,
      row: TINT,
      tone: -0.06 + wobble(draw, 0.12),
      ao: 0.82 + 0.18 * draw(),
      face: 0.72,
      flex: 0.012,
      seed: draw(),
    });
  }
}

/** Shared dainty herb & flower border cluster (24 marks <= 64). */
export function civicFlowers(marks: Marks, draw: Draw): void {
  for (let i = 0; i < 24; i++) {
    const a = draw() * TAU;
    const r = Math.sqrt(draw()) * 0.48;
    const isBloom = i >= 14;
    const y = isBloom ? lerp(0.16, 0.36, draw()) : lerp(0.05, 0.2, draw());
    marks.add({
      p: [Math.cos(a) * r, y, Math.sin(a) * r],
      n: normalized([Math.cos(a) * 0.4, 0.88, Math.sin(a) * 0.4]),
      dir: [wobble(draw, 0.8), 0.7, wobble(draw, 0.8)],
      w: isBloom ? lerp(0.08, 0.15, draw()) : lerp(0.12, 0.2, draw()),
      h: isBloom ? lerp(0.07, 0.13, draw()) : lerp(0.08, 0.14, draw()),
      mark: isBloom
        ? oneOf([MARK.petal, MARK.dots, MARK.clump], draw)
        : oneOf([MARK.birch, MARK.leaves, MARK.ragged], draw),
      row: isBloom ? TINT : R.leaf,
      tone: (isBloom ? 0.04 : -0.08) + wobble(draw, 0.1),
      ao: 0.88,
      face: isBloom ? 0.85 : 0.55,
      lift: isBloom ? 0.03 : 0.01,
      flex: 0.01,
      seed: draw(),
    });
  }
}

const WALL_ROSE_LEAF = {
  marks: [MARK.leaves, MARK.birch, MARK.ragged] as const,
  z: [0.01, 0.08] as const,
  w: [0.11, 0.19] as const,
  h: [0.09, 0.16] as const,
  row: R.ivy,
  tone: -0.07,
  ao: 0.84,
  face: 0.44,
  lift: 0.012,
};

const WALL_ROSE_BLOOM = {
  marks: [MARK.petal, MARK.dots, MARK.clump] as const,
  z: [0.06, 0.16] as const,
  w: [0.075, 0.13] as const,
  h: [0.065, 0.115] as const,
  row: TINT,
  tone: 0.05,
  ao: 0.96,
  face: 0.62,
  lift: 0.025,
};

/** Shared wall-flush climbing rose spray (24 marks <= 64) oriented in the vertical X-Y wall plane. */
export function civicWallRoses(marks: Marks, draw: Draw): void {
  for (let i = 0; i < 24; i++) {
    const style = i >= 10 ? WALL_ROSE_BLOOM : WALL_ROSE_LEAF;
    const x = wobble(draw, 0.82);
    const y = lerp(-0.58, 0.58, draw());
    marks.add({
      p: [x * 0.45, y * 0.65, lerp(style.z[0], style.z[1], draw())],
      n: normalized([x * 0.35, 0.25, 0.9]),
      dir: [wobble(draw, 0.7), -0.8, wobble(draw, 0.2)],
      w: lerp(style.w[0], style.w[1], draw()),
      h: lerp(style.h[0], style.h[1], draw()),
      mark: oneOf(style.marks, draw),
      row: style.row,
      tone: style.tone + wobble(draw, 0.09),
      ao: style.ao,
      face: style.face,
      lift: style.lift,
      flex: 0.008,
      seed: draw(),
    });
  }
}

/** Shared warm lantern glow halo (10 marks <= 64). */
export function civicHalo(marks: Marks, draw: Draw): void {
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    marks.add({
      p: [Math.cos(a) * 0.12, wobble(draw, 0.18), Math.sin(a) * 0.12],
      n: normalized([Math.cos(a), 0.2, Math.sin(a)]),
      dir: UP,
      w: lerp(0.16, 0.24, draw()),
      h: lerp(0.16, 0.24, draw()),
      mark: MARK.puff,
      row: TINT,
      tone: 0.3 + wobble(draw, 0.06),
      face: 1,
      lift: 0.015,
      seed: draw(),
    });
  }
}

/** Shared sparkling water foam / ripple spray (18 marks <= 64). */
export function civicWaterFoam(marks: Marks, draw: Draw): void {
  for (let i = 0; i < 18; i++) {
    const a = draw() * TAU;
    const r = Math.sqrt(draw()) * 0.65;
    marks.add({
      p: [Math.cos(a) * r, 0.02 + draw() * 0.06, Math.sin(a) * r],
      n: UP,
      dir: [-Math.sin(a), 0.1, Math.cos(a)],
      w: lerp(0.12, 0.28, draw()),
      h: lerp(0.03, 0.08, draw()),
      mark: oneOf([MARK.streak, MARK.clump, MARK.dab], draw),
      row: TINT,
      tone: 0.08 + 0.12 * draw(),
      face: 0.35,
      lift: 0.015,
      seed: draw(),
    });
  }
}

/** One dressed ashlar or beveled stone block with hand-hewn corner wear. */
export function dressedBlock(
  paint: Paint,
  draw: Draw,
  pose: Matrix4,
  [w, h, d]: Vec3,
  row: number,
  tone: number,
  rough = 0.024,
  bevelTop = 0.04,
): void {
  const k = draw() * 90;
  const body = reshaped(boxOf(w, h, d, 2, 1, 2).apart(), ([x, y, z]) => {
    const stray = (off: number): number =>
      (noise(x * 3.1 + off + k, y * 2.5 + z * 3.1 + off) - 0.5) * 2 * rough;
    const inset = y > 0 ? 1 - bevelTop : 1;
    return [
      x * inset + stray(1) * w,
      y + stray(4) * h,
      z * inset + stray(8) * d,
    ];
  });
  paint.wood.add(body.relit(), row, tone, pose);
}

/** Builds a detailed hanging iron lantern suspended from `hangFrom` down to `drop`. */
export function hangingLantern(
  paint: Paint,
  draw: Draw,
  hangFrom: Vec3,
  drop: number,
  age: Age,
  baseReach: number,
  lamps: Lamp[],
  pose: Matrix4 = new Matrix4(),
): void {
  const [hx, hy, hz] = hangFrom;
  const cy = hy - drop;
  const h = 0.34;
  const rTop = 0.135;
  const rBot = 0.095;
  // Iron suspension rod / chain from eave or roof peak.
  if (drop > 0.18) {
    paint.wood.bar(
      [hx, hy, hz],
      [hx, cy + h * 0.5 + 0.16, hz],
      [0.024, 0.024],
      R.dark,
      0.08,
      pose,
    );
  }
  // Pagoda iron hood, finial loop, and drip base.
  paint.wood.add(
    coneOf(rTop * 1.48, 0.15, 6).shifted(hx, cy + h * 0.5 + 0.075, hz),
    R.dark,
    0.08,
    pose,
  );
  paint.wood.add(
    cylinderOf(0.026, 0.036, 0.08, 6).shifted(hx, cy + h * 0.5 + 0.17, hz),
    R.dark,
    0.1,
    pose,
  );
  paint.wood.add(
    cylinderOf(rBot * 1.15, rBot * 0.65, 0.06, 6).shifted(
      hx,
      cy - h * 0.5 - 0.03,
      hz,
    ),
    R.dark,
    0.06,
    pose,
  );
  // Four slender iron cage bars.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    paint.wood.bar(
      [hx + cos * rBot, cy - h * 0.5, hz + sin * rBot],
      [hx + cos * rTop, cy + h * 0.5, hz + sin * rTop],
      [0.018, 0.018],
      R.dark,
      0.08,
      pose,
    );
  }
  if (age >= 4) {
    const shard = boxOf(rBot * 0.85, h * 0.42, rBot * 0.85)
      .turnedZ(wobble(draw, 0.45))
      .shifted(hx, cy - h * 0.16, hz);
    paint.wood.add(shard, R.slate, -0.16, pose);
    return;
  }
  paint.wood.add(
    cylinderOf(rTop * 0.82, rBot * 0.82, h * 0.9, 6).shifted(hx, cy, hz),
    R.lamp,
    LAMP_TONE[age],
    pose,
  );
  const worldCenter = new Vector3(hx, cy, hz).applyMatrix4(pose).toArray();
  const reach = baseReach * LAMP_REACH[age];
  if (reach > 0) lamps.push({ at: worldCenter, reach });
  if (age <= 2) {
    paint.part("civic/lantern-halo", age, civicHalo, {
      bag: "stains",
      p: worldCenter,
      turn: draw() * TAU,
      size: lerp(0.5, 0.3, CIVIC_DECAY[age]),
      full: lerp(1, 0.45, CIVIC_DECAY[age]),
      row: R.lamp,
      tone: LAMP_TONE[age],
    });
  }
}

/** Finalizes a civic Paint into a budget-capped, grounded (`sink: 1.2`) Form. */
export function finalizeCivic(
  paint: Paint,
  solids: readonly (Post | Block)[],
  lamps: readonly Lamp[],
  weight: Weight,
  frontZ?: number,
): Form {
  keepBudget([paint], budgetFor("civic", weight));
  const size = measureForm([paint]);
  return {
    paints: [paint],
    ...size,
    sink: CIVIC_SINK,
    solids,
    lamps,
    front: { at: [0, 0, frontZ ?? size.radius + 1.4], turn: 0 },
  };
}
