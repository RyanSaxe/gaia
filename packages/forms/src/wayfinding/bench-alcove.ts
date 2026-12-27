// Stone bench alcove: low curved dry-stone seating crescent with beveled
// flagstone capstones, flanking stone piers, and mossy crevice weathering.

import { type Stream, TAU, drawsFrom, lerp } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import type { Age, Block, Form, Post, Weight } from "../form.ts";
import { R } from "../paint/light.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import { STONE_HUES, type StoneHue } from "../parts/budget.ts";
import { Matrix4 } from "../three.ts";
import {
  DECAY,
  WEIGHT_SCALE,
  dressFoot,
  fernSpray,
  finishFixture,
  flowerTuft,
  layCobblePad,
  mossCushion,
  roughBlock,
} from "./shared.ts";

export interface BenchAlcoveAsked {
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
  readonly stone?: StoneHue;
}

/** Curved dry-stone backrest wall with overhanging beveled coping. */
function buildBackWall(
  paint: Paint,
  draw: Draw,
  radius: number,
  wallH: number,
  arcHalf: number,
  stone: StoneHue,
  age: Age,
  decay: number,
  solids: (Post | Block)[],
): void {
  const hue = STONE_HUES[stone];
  const segments = Math.max(7, Math.round((arcHalf * 2 * radius) / 0.42));
  const segW = ((arcHalf * 2 * radius) / segments) * 1.04;
  for (let i = 0; i < segments; i++) {
    const a = lerp(-arcHalf, arcHalf, (i + 0.5) / segments) + Math.PI;
    const x = Math.sin(a) * radius;
    const z = Math.cos(a) * radius;
    // Three courses of dry-stone blocks.
    for (let c = 0; c < 3; c++) {
      if (age >= 4 && c === 2 && draw() < 0.26) continue;
      const cy = lerp(0.14, wallH - 0.14, c / 2);
      const pose = new Matrix4()
        .makeTranslation(x, cy, z)
        .multiply(new Matrix4().makeRotationY(a))
        .multiply(new Matrix4().makeRotationZ(decay * wobble(draw, 0.1)));
      roughBlock(
        paint,
        draw,
        pose,
        [segW, wallH / 3 + 0.02, 0.34],
        draw() < 0.72 ? hue.main : hue.alt,
        hue.tone - 0.04 + wobble(draw, 0.08),
        0.04,
        0.05,
      );
    }
    // Overhanging dressed coping stone.
    if (age >= 4 && draw() < 0.22) continue;
    const capPose = new Matrix4()
      .makeTranslation(x, wallH + 0.04, z)
      .multiply(new Matrix4().makeRotationY(a))
      .multiply(new Matrix4().makeRotationX(decay * wobble(draw, 0.14)));
    roughBlock(
      paint,
      draw,
      capPose,
      [segW * 1.04, 0.1, 0.42],
      hue.trim,
      hue.tone + 0.04,
      0.03,
      0.1,
    );
    if (i % 2 === 0) {
      solids.push({ at: [x, 0, z], radius: 0.28, height: wallH });
    }
  }
}

/** Curved stone bench seat slabs supported on corbel legs along the inner arc. */
function buildCurvedSeat(
  paint: Paint,
  draw: Draw,
  seatR: number,
  arcHalf: number,
  stone: StoneHue,
  age: Age,
  decay: number,
): void {
  const hue = STONE_HUES[stone];
  const slabs = Math.max(5, Math.round((arcHalf * 2 * seatR) / 0.5));
  const slabW = ((arcHalf * 2 * seatR) / slabs) * 1.03;
  for (let i = 0; i < slabs; i++) {
    const a = lerp(-arcHalf * 0.9, arcHalf * 0.9, (i + 0.5) / slabs) + Math.PI;
    const x = Math.sin(a) * seatR;
    const z = Math.cos(a) * seatR;
    const tilt = decay * wobble(draw, 0.12);
    const slabPose = new Matrix4()
      .makeTranslation(x, 0.46, z)
      .multiply(new Matrix4().makeRotationY(a))
      .multiply(new Matrix4().makeRotationX(tilt));
    roughBlock(
      paint,
      draw,
      slabPose,
      [slabW, 0.095, 0.44],
      hue.trim,
      hue.tone + 0.05,
      0.025,
      0.08,
    );
    if (i % 2 === 0 || i === slabs - 1) {
      const legPose = new Matrix4()
        .makeTranslation(x, 0.21, z)
        .multiply(new Matrix4().makeRotationY(a));
      roughBlock(
        paint,
        draw,
        legPose,
        [0.16, 0.42, 0.36],
        hue.main,
        hue.tone - 0.08,
        0.03,
        0.04,
      );
    }
    if (age >= 2 && draw() < 0.25 + decay * 0.55) {
      paint.part("fixture/moss-cushion", i % 6, mossCushion, {
        bag: "leaves",
        p: [x, 0.51, z],
        turn: draw() * TAU,
        size: lerp(0.14, 0.26, decay),
        full: lerp(0.4, 1, decay),
        row: R.moss,
        tone: -0.06,
      });
    }
  }
}

/** Flanking end piers framing the open view with tiny crest planters. */
function buildEndPiers(
  paint: Paint,
  draw: Draw,
  radius: number,
  wallH: number,
  arcHalf: number,
  stone: StoneHue,
  age: Age,
  decay: number,
  solids: (Post | Block)[],
): void {
  const hue = STONE_HUES[stone];
  const pierH = wallH + 0.22;
  for (const side of [-1, 1]) {
    const a = side * (arcHalf + 0.08) + Math.PI;
    const x = Math.sin(a) * radius;
    const z = Math.cos(a) * radius;
    const pose = new Matrix4()
      .makeTranslation(x, pierH * 0.5, z)
      .multiply(new Matrix4().makeRotationY(a));
    roughBlock(
      paint,
      draw,
      pose,
      [0.46, pierH + 0.14, 0.46],
      hue.main,
      hue.tone - 0.02,
      0.03,
      0.05,
    );
    const capPose = new Matrix4()
      .makeTranslation(x, pierH + 0.06, z)
      .multiply(new Matrix4().makeRotationY(a));
    roughBlock(
      paint,
      draw,
      capPose,
      [0.56, 0.1, 0.56],
      hue.trim,
      hue.tone + 0.05,
      0.025,
      0.12,
    );
    solids.push({ at: [x, 0, z], radius: 0.3, height: pierH });
    if (age <= 2) {
      paint.part("fixture/flower-tuft", side > 0 ? 2 : 3, flowerTuft, {
        bag: "bloom",
        p: [x, pierH + 0.1, z],
        turn: draw() * TAU,
        size: 0.36,
        full: lerp(1, 0.5, age / 2),
        row: R.violet,
        tone: 0.04,
      });
    } else {
      paint.part("fixture/moss-cushion", side > 0 ? 4 : 5, mossCushion, {
        bag: "leaves",
        p: [x, pierH + 0.12, z],
        turn: draw() * TAU,
        size: lerp(0.22, 0.34, decay),
        full: 1,
        row: R.moss,
        tone: -0.06,
      });
    }
  }
}

/** Builds a curved dry-stone bench alcove framing an open view. */
export function benchAlcove(asked: BenchAlcoveAsked, parts: Parts): Form {
  const { weight, age, rand, stone = "honey" } = asked;
  const seed = Math.floor(rand.fork("bench-alcove").next() * 1e6);
  const draw = drawsFrom(seed * 127 + 41);
  const paint = new Paint(parts);
  const decay = DECAY[age];
  const scale = WEIGHT_SCALE[weight];
  const radius = 1.65 * scale;
  const wallH = 0.98 * lerp(0.92, 1.08, weight / 4);
  const arcHalf = 1.24;
  const solids: (Post | Block)[] = [];
  layCobblePad(paint, draw, radius * 0.96, decay);
  buildBackWall(paint, draw, radius, wallH, arcHalf, stone, age, decay, solids);
  buildCurvedSeat(paint, draw, radius - 0.42, arcHalf, stone, age, decay);
  buildEndPiers(paint, draw, radius, wallH, arcHalf, stone, age, decay, solids);
  // Crevice ferns and tumbled stones in age 3..4.
  if (age >= 3) {
    for (let i = 0; i < (age >= 4 ? 5 : 2); i++) {
      const a = lerp(-arcHalf, arcHalf, draw()) + Math.PI;
      paint.part("fixture/fern-spray", i % 6, fernSpray, {
        bag: "leaves",
        p: [Math.sin(a) * (radius + 0.22), 0.02, Math.cos(a) * (radius + 0.22)],
        turn: draw() * TAU,
        size: lerp(0.32, 0.5, draw()),
        full: 0.9,
        row: R.leaf,
        tone: -0.06,
      });
    }
  }
  dressFoot(paint, draw, radius + 0.25, age, 6 + weight * 2, R.daisy);
  return finishFixture(paint, weight, solids, {
    sink: 0.05,
    drape: 0.6,
    frontPad: 1.0,
  });
}
