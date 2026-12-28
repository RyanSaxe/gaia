// Stone bench alcove: low curved dry-stone seating crescent with beveled
// flagstone capstones, flanking stone piers, and mossy crevice weathering.

import {
  type Stream,
  TAU,
  type Vec3,
  drawsFrom,
  lerp,
  oneOf,
} from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import type { Age, Block, Form, Post, Weight } from "../form.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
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

interface BackSegment {
  readonly paint: Paint;
  readonly draw: Draw;
  readonly a: number;
  readonly x: number;
  readonly z: number;
  readonly segW: number;
  readonly wallH: number;
  readonly hue: (typeof STONE_HUES)[StoneHue];
  readonly blockRows: readonly number[];
  readonly age: Age;
  readonly decay: number;
  readonly index: number;
}

/** Four staggered running-bond courses of dressed ashlar blocks with painterly mortar strokes. */
function buildBackCourses({
  paint,
  draw,
  a,
  x,
  z,
  segW,
  wallH,
  hue,
  blockRows,
  age,
  decay,
  index,
}: BackSegment): void {
  const [sin, cos] = [Math.sin(a), Math.cos(a)];
  const outN = normalized([sin, 0.1, cos]);
  const courseH = wallH / 4;
  for (let c = 0; c < 4; c++) {
    if (age >= 4 && c === 3 && draw() < 0.26) continue;
    const cy = (c + 0.5) * courseH;
    const baseDim = c === 0 ? -0.07 : 0;
    const split = (c + index) % 2 === 0 ? 0.58 : 0.42;
    const pieces: readonly (readonly [off: number, w: number])[] = [
      [-segW * 0.5 + segW * split * 0.5, segW * split - 0.02],
      [segW * 0.5 - segW * (1 - split) * 0.5, segW * (1 - split) - 0.02],
    ];
    for (const [off, bw] of pieces) {
      const bx = x + cos * off;
      const bz = z - sin * off;
      const row = oneOf(blockRows, draw);
      const tone = hue.tone + baseDim - 0.04 + wobble(draw, 0.12);
      const pose = new Matrix4()
        .makeTranslation(bx, cy, bz)
        .multiply(new Matrix4().makeRotationY(a))
        .multiply(new Matrix4().makeRotationZ(decay * wobble(draw, 0.08)));
      roughBlock(
        paint,
        draw,
        pose,
        [bw, courseH - 0.018, 0.35],
        row,
        tone,
        0.035,
        0.05,
      );
      const alongDir: Vec3 = [cos, wobble(draw, 0.04), -sin];
      paint.bags.solids.add({
        p: [bx + sin * 0.185, cy, bz + cos * 0.185],
        n: outN,
        dir: alongDir,
        w: bw * 0.44,
        h: courseH * 0.65,
        mark: MARK.flat,
        row,
        tone: tone - 0.05,
        face: 0,
        lift: 0.012,
        seed: draw(),
      });
      paint.bags.solids.add({
        p: [bx + sin * 0.19, cy - courseH * 0.46, bz + cos * 0.19],
        n: outN,
        dir: alongDir,
        w: bw * 0.5,
        h: 0.022,
        mark: MARK.streak,
        row: R.stone,
        tone: tone - 0.2,
        face: 0,
        lift: 0.016,
        seed: draw(),
      });
    }
  }
}

/** Curved dry-stone backrest wall with staggered coursed ashlar blocks, mortar joints & beveled coping. */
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
  const segments = Math.max(7, Math.round((arcHalf * 2 * radius) / 0.46));
  const segW = (arcHalf * 2 * radius) / segments;
  const blockRows = [hue.main, R.stone, hue.alt, R.bone, R.lichen] as const;
  for (let i = 0; i < segments; i++) {
    const a = lerp(-arcHalf, arcHalf, (i + 0.5) / segments) + Math.PI;
    const [sin, cos] = [Math.sin(a), Math.cos(a)];
    const x = sin * radius;
    const z = cos * radius;
    const corePose = new Matrix4()
      .makeTranslation(x, (wallH - 0.36) * 0.5, z)
      .multiply(new Matrix4().makeRotationY(a));
    paint.built.box(
      [0, 0, 0],
      [segW * 1.03, wallH + 0.32, 0.28],
      R.stone,
      -0.24,
      { pose: corePose },
    );
    buildBackCourses({
      paint,
      draw,
      a,
      x,
      z,
      segW,
      wallH,
      hue,
      blockRows,
      age,
      decay,
      index: i,
    });
    if (age < 4 || draw() >= 0.22) {
      const capPose = new Matrix4()
        .makeTranslation(x, wallH + 0.045, z)
        .multiply(new Matrix4().makeRotationY(a))
        .multiply(new Matrix4().makeRotationX(decay * wobble(draw, 0.14)));
      roughBlock(
        paint,
        draw,
        capPose,
        [segW * 0.97, 0.11, 0.44],
        i % 2 === 0 ? hue.trim : R.stone,
        hue.tone + 0.03 + wobble(draw, 0.06),
        0.03,
        0.1,
      );
    }
    if (i % 2 === 0) {
      paint.part("fixture/moss-cushion", i % 6, mossCushion, {
        bag: "leaves",
        p: [sin * (radius + 0.24), 0.04, cos * (radius + 0.24)],
        turn: draw() * TAU,
        size: lerp(0.16, 0.28, 0.3 + 0.7 * decay),
        full: lerp(0.45, 0.95, 0.25 + 0.75 * decay),
        row: R.moss,
        tone: -0.07,
      });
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

/** Flanking end piers built in coursed ashlar stone framing the open view with crest planters. */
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
  const pierCourses = 4;
  const pierStep = pierH / pierCourses;
  const pierRows = [hue.main, R.stone, R.bone, hue.alt] as const;
  for (const side of [-1, 1]) {
    const a = side * (arcHalf + 0.08) + Math.PI;
    const x = Math.sin(a) * radius;
    const z = Math.cos(a) * radius;
    const corePose = new Matrix4()
      .makeTranslation(x, (pierH - 0.34) * 0.5, z)
      .multiply(new Matrix4().makeRotationY(a));
    paint.built.box([0, 0, 0], [0.42, pierH + 0.34, 0.42], R.stone, -0.22, {
      pose: corePose,
    });
    for (let c = 0; c < pierCourses; c++) {
      const cy = (c + 0.5) * pierStep;
      const pose = new Matrix4()
        .makeTranslation(x, cy, z)
        .multiply(new Matrix4().makeRotationY(a));
      roughBlock(
        paint,
        draw,
        pose,
        [0.48, pierStep - 0.018, 0.48],
        oneOf(pierRows, draw),
        hue.tone - 0.04 + (c === 0 ? -0.06 : 0) + wobble(draw, 0.1),
        0.03,
        0.05,
      );
    }
    const capPose = new Matrix4()
      .makeTranslation(x, pierH + 0.06, z)
      .multiply(new Matrix4().makeRotationY(a));
    roughBlock(
      paint,
      draw,
      capPose,
      [0.58, 0.11, 0.58],
      R.stone,
      hue.tone + 0.04,
      0.025,
      0.12,
    );
    // Subtle vertical masonry corner accent strokes on the pier faces.
    for (let f = 0; f < 4; f++) {
      const fa = a + (f * Math.PI) / 2;
      const [fs, fc] = [Math.sin(fa), Math.cos(fa)];
      paint.bags.solids.add({
        p: [x + fs * 0.25, pierH * 0.5, z + fc * 0.25],
        n: [fs, 0, fc],
        dir: UP,
        w: pierH * 0.4,
        h: 0.022,
        mark: MARK.streak,
        row: R.stone,
        tone: -0.18,
        face: 0,
        lift: 0.012,
        seed: draw(),
      });
    }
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
