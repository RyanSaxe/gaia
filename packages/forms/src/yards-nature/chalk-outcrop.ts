// Stratified chalk outcrop: layered pale limestone shelves with crisp
// horizontal bedding strata, shallow reflective rainwater pockets, scree
// rubble, and chalkland wildflowers.

import { type Stream, TAU, drawsFrom, lerp, noise } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { boxOf, discOf } from "../bodies.ts";
import type { Age, Form, Post, Weight } from "../form.ts";
import { reshaped } from "../home/sheets.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { Matrix4 } from "../three.ts";
import {
  DECAY,
  WEIGHT_SCALE,
  dressFoot,
  finishFixture,
  mossCushion,
  roughBlock,
} from "../wayfinding/shared.ts";

export interface ChalkOutcropAsked {
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
}

/** One fractured horizontally bedded chalk limestone slab. */
function addChalkSlab(
  paint: Paint,
  draw: Draw,
  pose: Matrix4,
  w: number,
  h: number,
  d: number,
  row: number,
  tone: number,
): void {
  const k = draw() * 90;
  const slab = reshaped(boxOf(w, h, d, 4, 2, 4), ([x, y, z]) => {
    const n1 = (noise(x * 1.9 + k, z * 1.9 + y * 3.8 + k) - 0.5) * 0.22;
    const n2 = (noise(x * 4.5 + k + 7, z * 4.5 + k) - 0.5) * 0.08;
    const edgeBevel = y > 0 ? 0.94 : 1.04;
    return [x * (edgeBevel + n1), y + n2 * h, z * (edgeBevel + n1)];
  });
  paint.wood.add(slab.smoothRelit(0.42, 0.18), row, tone, pose);
}

/** Shallow rainwater basin nestled on an upper chalk terrace (dries out at age 4). */
function addRainPocket(
  paint: Paint,
  draw: Draw,
  x: number,
  y: number,
  z: number,
  r: number,
  age: Age,
  decay: number,
): void {
  const isDry = age >= 4;
  const pool = discOf(r, 14)
    .turnedX(-Math.PI / 2)
    .shifted(x, y, z);
  paint.washes.push({
    mesh: pool,
    row: isDry ? R.earth : R.water,
    second: {
      row: isDry ? R.moss : R.sky,
      mix: Array.from({ length: pool.count }, () => lerp(0.3, 0.7, draw())),
    },
    shift: isDry ? -0.14 : 0.08,
    patch: 0.5,
    rough: 0.06,
  });
  if (isDry) {
    paint.part("fixture/moss-cushion", 3, mossCushion, {
      bag: "leaves",
      p: [x, y + 0.01, z],
      turn: draw() * TAU,
      size: r * 1.15,
      full: 0.9,
      row: R.moss,
      tone: -0.06,
    });
    return;
  }
  // Soft sunlit sky-glint streaks on the rainwater surface.
  for (let i = 0; i < 6; i++) {
    paint.bags.bloom.add({
      p: [x + wobble(draw, r * 1.1), y + 0.012, z + wobble(draw, r * 1.1)],
      n: [0, 1, 0],
      dir: [1, 0, 0.3],
      w: lerp(0.08, 0.16, draw()),
      h: 0.018,
      mark: MARK.streak,
      row: R.foam,
      tone: 0.14 - decay * 0.08,
      face: 0,
      seed: draw(),
    });
  }
}

/** Scree rubble and shelf moss surrounding the stratified outcrop. */
function dressChalkScree(
  paint: Paint,
  draw: Draw,
  scale: number,
  midY: number,
  weight: Weight,
  age: Age,
  decay: number,
): void {
  const scree = 6 + weight * 2 + age * 2;
  for (let i = 0; i < scree; i++) {
    const a = draw() * TAU;
    const dist = lerp(0.95, 1.55, draw()) * scale;
    const pose = new Matrix4()
      .makeTranslation(Math.cos(a) * dist, 0.05, Math.sin(a) * dist)
      .multiply(new Matrix4().makeRotationY(draw() * TAU))
      .multiply(new Matrix4().makeRotationZ(wobble(draw, 0.4)));
    roughBlock(
      paint,
      draw,
      pose,
      [
        lerp(0.16, 0.32, draw()),
        lerp(0.08, 0.16, draw()),
        lerp(0.14, 0.26, draw()),
      ],
      i % 2 === 0 ? R.white : R.bone,
      -0.02,
      0.06,
      0.14,
    );
  }
  for (let i = 0; i < 3 + age; i++) {
    paint.part("fixture/moss-cushion", i % 6, mossCushion, {
      bag: "leaves",
      p: [wobble(draw, 1.1 * scale), midY + 0.02, wobble(draw, 0.8 * scale)],
      turn: draw() * TAU,
      size: lerp(0.18, 0.32, draw()) * scale,
      full: lerp(0.55, 1, decay),
      row: draw() < 0.65 ? R.moss : R.lichen,
      tone: -0.06,
    });
  }
}

/** Builds an asymmetric stratified pale chalk outcrop with rainwater pockets and scree. */
export function chalkOutcrop(asked: ChalkOutcropAsked, parts: Parts): Form {
  const { weight, age, rand } = asked;
  const seed = Math.floor(rand.fork("chalk-outcrop").next() * 1e6);
  const draw = drawsFrom(seed * 263 + 89);
  const paint = new Paint(parts);
  const decay = DECAY[age];
  const scale = WEIGHT_SCALE[weight];
  const layers = 4 + Math.floor(weight / 2);
  const solids: Post[] = [];
  let topY = 0;
  let shelfY = 0;
  for (let l = 0; l < layers; l++) {
    const t = l / Math.max(1, layers - 1);
    const w = lerp(2.15, 0.88, t) * scale * lerp(0.92, 1.12, draw());
    const d = lerp(1.55, 0.68, t) * scale;
    const h = lerp(0.32, 0.24, t) * scale;
    // Asymmetric westward cliff rise leaving a broad sunlit lower shelf on the +X/+Z side.
    const ox = lerp(-0.08 * scale, -0.78 * scale, t) + wobble(draw, 0.14);
    const oz = lerp(0.05 * scale, -0.44 * scale, t) + wobble(draw, 0.12);
    const y = topY + h * 0.44 - 0.06;
    topY = y + h * 0.5;
    if (l === 1) shelfY = topY;
    const pose = new Matrix4()
      .makeTranslation(ox, y, oz)
      .multiply(new Matrix4().makeRotationY(wobble(draw, 0.34)))
      .multiply(new Matrix4().makeRotationZ(0.05 + decay * wobble(draw, 0.08)));
    const row = l % 2 === 0 ? R.white : R.bone;
    addChalkSlab(
      paint,
      draw,
      pose,
      w,
      h,
      d,
      row,
      (l % 2 === 0 ? 0.05 : -0.05) - decay * 0.05,
    );
    for (let s = 0; s < 5; s++) {
      const sa = (s / 5) * TAU + wobble(draw, 0.3);
      paint.bags.solids.add({
        p: [
          ox + Math.cos(sa) * (w * 0.48),
          y - h * 0.18,
          oz + Math.sin(sa) * (d * 0.48),
        ],
        n: normalized([Math.cos(sa), 0.08, Math.sin(sa)]),
        dir: [-Math.sin(sa), 0, Math.cos(sa)],
        w: lerp(0.18, 0.34, draw()),
        h: 0.028,
        mark: MARK.streak,
        row: R.lead,
        tone: -0.14,
        face: 0,
        lift: 0.012,
        seed: draw(),
      });
    }
    if (l === 0) {
      solids.push({
        at: [ox, 0, oz],
        radius: Math.min(w, d) * 0.48,
        height: topY,
      });
    }
  }
  // Low flanking chalk ledge terrace on the +X/+Z side cradling a clear rainwater pool.
  const flankH = shelfY * 0.72;
  const flankPose = new Matrix4()
    .makeTranslation(0.72 * scale, flankH * 0.5 - 0.04, 0.32 * scale)
    .multiply(new Matrix4().makeRotationY(0.28));
  addChalkSlab(
    paint,
    draw,
    flankPose,
    1.32 * scale,
    flankH + 0.08,
    1.05 * scale,
    R.white,
    0.04 - decay * 0.04,
  );
  addRainPocket(
    paint,
    draw,
    0.72 * scale,
    flankH + 0.015,
    0.34 * scale,
    0.42 * scale,
    age,
    decay,
  );
  addRainPocket(
    paint,
    draw,
    -0.68 * scale,
    topY + 0.012,
    -0.38 * scale,
    0.28 * scale,
    age,
    decay,
  );
  dressChalkScree(paint, draw, scale, shelfY, weight, age, decay);
  dressFoot(paint, draw, 1.5 * scale, age, 6 + weight * 2, R.sky);
  return finishFixture(paint, weight, solids, {
    sink: 0.05,
    drape: 0.75,
    frontPad: 1.2,
  });
}
