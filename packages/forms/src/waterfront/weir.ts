// Weir and Sluice Gate: low mossy dressed-stone dam spanning a brook with side
// wing walls (`sink: 1.2`), timber sluice gate frame & vertical slide board,
// spoked wooden/iron lifting wheel (inspired by waterwheel joinery), gleaming
// painted aqua water overflow & white foam brushstrokes, and a keeper's lantern.
// At age 4: breached stone courses, jammed/rotted planks, dry mossy spillway,
// mortar-joint weeds, and extinguished dark lantern.

import { TAU, type Vec3, clamp, drawsFrom, lerp, oneOf } from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { boxOf, cylinderOf } from "../bodies.ts";
import type { Age, Block, Form, Lamp, Post, Weight } from "../form.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import {
  STONE_HUES,
  type StoneHue,
  type StonePalette,
} from "../parts/budget.ts";
import { gridOf } from "../surface.ts";
import { Matrix4 } from "../three.ts";
import {
  DECAY_BY_AGE,
  WATER_SINK,
  addDressedStone,
  addHangingLantern,
  byWeight,
  finishWaterfront,
  waterfrontMossCap,
  waterfrontWaterlineBand,
} from "./shared.ts";

export interface WeirAsked {
  readonly weight: Weight;
  readonly age: Age;
  readonly seed: number;
  /** Dressed-stone hue family matching landmark palettes. */
  readonly stone?: StoneHue;
}

interface WeirSpec {
  readonly paint: Paint;
  readonly draw: Draw;
  readonly weight: Weight;
  readonly age: Age;
  readonly decay: number;
  readonly span: number;
  readonly damH: number;
  readonly damD: number;
  readonly sluiceW: number;
  readonly frameH: number;
  readonly hue: StonePalette;
}

/** Paints mortar-joint lines and stone texture dabs across one face of a wing wall tier. */
function dressWingMasonryFace(
  spec: WeirSpec,
  xFace: number,
  nx: -1 | 1,
  z: number,
  len: number,
  h: number,
  rows: number,
): void {
  const { paint, draw, hue } = spec;
  const rh = h / rows;
  const segs = Math.max(2, Math.round(len / 0.44));
  const segLen = len / segs;
  for (let r = 0; r < rows; r++) {
    const yJoint = (r + 1) * rh;
    const yMid = (r + 0.5) * rh;
    const damp = yMid < 0.45 ? -0.14 : 0;
    if (r < rows - 1) {
      paint.bags.solids.add({
        p: [xFace, yJoint, z],
        n: [nx, 0, 0],
        dir: [0, 0, 1],
        w: len * 0.48,
        h: 0.015,
        mark: MARK.streak,
        row: hue.main,
        tone: hue.tone - 0.16 + damp + wobble(draw, 0.04),
        face: 0,
        lift: 0.014,
        seed: draw(),
      });
    }
    const stagger = (r % 2) * 0.5;
    for (let s = 0; s < segs; s++) {
      const zBlock = z - len * 0.5 + (s + 0.5) * segLen;
      paint.bags.solids.add({
        p: [xFace, yMid, zBlock],
        n: [nx, 0, 0],
        dir: [0, 0, 1],
        w: segLen * 0.42,
        h: rh * 0.4,
        mark: MARK.flat,
        row: draw() < 0.25 ? hue.alt : hue.main,
        tone: hue.tone + damp + wobble(draw, 0.11),
        face: 0,
        lift: 0.01,
        seed: draw(),
      });
      const zJoint = z - len * 0.5 + (s + stagger) * segLen;
      if (zJoint > z - len * 0.44 && zJoint < z + len * 0.44) {
        paint.bags.solids.add({
          p: [xFace, yMid, zJoint],
          n: [nx, 0, 0],
          dir: UP,
          w: rh * 0.44,
          h: 0.014,
          mark: MARK.streak,
          row: hue.main,
          tone: hue.tone - 0.17 + damp,
          face: 0,
          lift: 0.014,
          seed: draw(),
        });
      }
    }
  }
  // Damp waterline dark moss/silt stain hugging the lower courses.
  for (let i = 0; i < 3; i++) {
    paint.bags.stains.add({
      p: [xFace, lerp(0.08, 0.36, draw()), z + wobble(draw, len * 0.78)],
      n: [nx, 0, 0],
      dir: [0, 0, 1],
      w: lerp(0.28, 0.52, draw()),
      h: lerp(0.16, 0.3, draw()),
      mark: MARK.puff,
      row: draw() < 0.65 ? R.moss : hue.main,
      tone: -0.22 + wobble(draw, 0.06),
      face: 0,
      lift: 0.016,
      seed: draw(),
    });
  }
}

/** Chooses a dressed stone ramp for a coping or ashlar block. */
function pickStoneRow(hue: StonePalette, draw: Draw, isCap: boolean): number {
  if (isCap) return hue.trim;
  return draw() < 0.22 ? hue.alt : hue.main;
}

const WING_CAP = {
  wBlock: 0.78,
  lenScale: 1.01,
  tilt: 0.09,
  toneOffset: 0.04,
  bevel: 0.11,
} as const;
const WING_ASHLAR = {
  wBlock: 0.68,
  lenScale: 0.94,
  tilt: 0.03,
  toneOffset: -0.04,
  bevel: 0.04,
} as const;

/** Places one running-bond course of ashlar stones along a wing wall tier. */
function buildWingCourse(
  spec: WeirSpec,
  {
    wx,
    z,
    len,
    y,
    rh,
    r,
    segs,
    isCap,
  }: Readonly<
    Record<"wx" | "z" | "len" | "y" | "rh" | "r" | "segs", number>
  > & { readonly isCap: boolean },
): void {
  const { paint, draw, decay, hue } = spec;
  const damp = y < 0.45 ? -0.12 : 0;
  const blocks = isCap ? Math.max(1, Math.round(len / 0.68)) : segs;
  const bw = len / blocks;
  const shift = isCap ? 0 : (r % 2 === 0 ? -0.04 : 0.04) * (len / segs);
  const { wBlock, lenScale, tilt, toneOffset, bevel } = isCap
    ? WING_CAP
    : WING_ASHLAR;
  for (let b = 0; b < blocks; b++) {
    const bz = lerp(z - len * 0.5, z + len * 0.5, (b + 0.5) / blocks) + shift;
    const pose = new Matrix4()
      .makeTranslation(wx + wobble(draw, 0.016), y, bz)
      .multiply(new Matrix4().makeRotationZ(decay * wobble(draw, tilt)));
    addDressedStone(
      paint,
      draw,
      pose,
      [wBlock, rh * 0.94, bw * lenScale],
      pickStoneRow(hue, draw, isCap),
      hue.tone + damp + toneOffset + wobble(draw, 0.1),
      0.024 + decay * 0.024,
      bevel,
    );
  }
}

/** Stacks coursed running-bond ashlar blocks for one tier of a wing wall. */
function buildWingTierCourses(
  spec: WeirSpec,
  wx: number,
  side: -1 | 1,
  z: number,
  len: number,
  h: number,
  dropCap: boolean,
): void {
  const { paint, hue } = spec;
  paint.built.box(
    [wx, -WATER_SINK * 0.5 - 0.02, z],
    [0.64, WATER_SINK + 0.08, len],
    hue.main,
    hue.tone - 0.18,
  );
  const rows = Math.max(2, Math.round(h / 0.34));
  const rh = h / rows;
  const segs = Math.max(2, Math.round(len / 0.46));
  for (let r = 0; r < rows; r++) {
    const isCap = r === rows - 1;
    if (isCap && dropCap) continue;
    buildWingCourse(spec, {
      wx,
      z,
      len,
      y: (r + 0.5) * rh,
      rh,
      r,
      segs,
      isCap,
    });
  }
  const innerDir: -1 | 1 = side > 0 ? -1 : 1;
  dressWingMasonryFace(spec, wx + side * 0.35, side, z, len, h, rows);
  dressWingMasonryFace(spec, wx - side * 0.35, innerDir, z, len, h, rows);
}

/** One stepped dressed-stone wing wall sloping gently down toward the downstream brook. */
function buildWingWallSide(spec: WeirSpec, side: -1 | 1): void {
  const { age, span, damH, damD } = spec;
  const wx = side * (span * 0.5 + 0.34);
  const tiers = [
    { z: -damD * 0.5 - 0.62, len: 0.88, h: damH + 0.42 },
    { z: 0, len: damD + 0.38, h: damH + 0.56 },
    { z: damD * 0.5 + 0.66, len: 0.96, h: damH + 0.14 },
    { z: damD * 0.5 + 1.38, len: 0.68, h: damH * 0.52 },
  ] as const;
  for (const [ti, tier] of tiers.entries()) {
    buildWingTierCourses(
      spec,
      wx,
      side,
      tier.z,
      tier.len,
      tier.h,
      age >= 4 && ti === 2 && side > 0,
    );
  }
}

/** Flanking dressed-stone wing walls extending upstream & downstream (`sink: 1.2`). */
function buildWingWalls(spec: WeirSpec): void {
  buildWingWallSide(spec, -1);
  buildWingWallSide(spec, 1);
}

/** Paints horizontal bed-joint streaks on upstream & downstream spillway stone faces. */
function addSpillwayJoints(
  spec: WeirSpec,
  x: number,
  y: number,
  blockW: number,
  courseH: number,
  depth: number,
  damp: number,
): void {
  const { paint, draw, hue } = spec;
  for (const sz of [-1, 1] as const) {
    paint.bags.solids.add({
      p: [x, y - courseH * 0.48, sz * (depth * 0.5 + 0.015)],
      n: [0, 0, sz],
      dir: [1, 0, 0],
      w: blockW * 0.46,
      h: 0.014,
      mark: MARK.streak,
      row: hue.main,
      tone: hue.tone - 0.16 + damp,
      face: 0,
      lift: 0.012,
      seed: draw(),
    });
  }
}

/** Places one dressed-stone course row across a weir side section with mortar joints and damp shading. */
function buildSpillwayCourseRow(
  spec: WeirSpec,
  xStart: number,
  xEnd: number,
  cols: number,
  rowIndex: number,
  y: number,
  courseH: number,
  isTop: boolean,
  breachCol: number,
): void {
  const { paint, draw, decay, damD, hue } = spec;
  const blockW = (xEnd - xStart) / cols;
  const tiltSpread = isTop ? 0.12 : 0.035;
  const depth = isTop ? damD * 1.08 : damD;
  const damp = y < 0.45 ? -0.12 : 0;
  const baseTone = hue.tone + damp + (isTop ? 0.03 : -0.04);
  const bevel = isTop ? 0.11 : 0.04;
  const shift = isTop ? 0 : (rowIndex % 2 === 0 ? -0.06 : 0.06) * blockW;
  for (let c = 0; c < cols; c++) {
    if (c === breachCol) continue;
    const x = clamp(
      lerp(xStart, xEnd, (c + 0.5) / cols) + shift,
      xStart + blockW * 0.45,
      xEnd - blockW * 0.45,
    );
    const pose = new Matrix4()
      .makeTranslation(x, y, wobble(draw, 0.022))
      .multiply(new Matrix4().makeRotationX(decay * wobble(draw, tiltSpread)));
    addDressedStone(
      paint,
      draw,
      pose,
      [blockW * 0.94, courseH * 0.93, depth],
      pickStoneRow(hue, draw, isTop),
      baseTone + wobble(draw, 0.1),
      0.024 + decay * 0.026,
      bevel,
    );
    addSpillwayJoints(spec, x, y, blockW, courseH, depth, damp);
  }
}

/** One side of the stepped dressed-stone spillway courses with a breach at age 4. */
function buildSpillwayCourseSide(spec: WeirSpec, side: -1 | 1): void {
  const { age, span, damH, sluiceW } = spec;
  const xStart = side > 0 ? sluiceW * 0.5 : -span * 0.5;
  const xEnd = side > 0 ? span * 0.5 : -sluiceW * 0.5;
  const courses = Math.max(3, Math.round(damH / 0.32));
  const courseH = damH / courses;
  const cols = Math.max(3, Math.round((xEnd - xStart) / 0.48));
  const breachTarget = Math.floor(cols * 0.5);
  for (let r = 0; r < courses; r++) {
    const canBreach = age >= 4 && side < 0 && r >= courses - 2;
    buildSpillwayCourseRow(
      spec,
      xStart,
      xEnd,
      cols,
      r,
      (r + 0.5) * courseH,
      courseH,
      r === courses - 1,
      canBreach ? breachTarget : -1,
    );
  }
}

/** Dressed-stone dam wall, side wing walls (`sink: 1.2`), spillway courses, and breach rubble. */
function buildMasonryDam(spec: WeirSpec): void {
  const { paint, draw, age, span, damD, sluiceW, hue } = spec;
  paint.built.box(
    [0, -WATER_SINK * 0.5 - 0.04, 0.25],
    [span + 1.1, WATER_SINK, damD + 2.4],
    hue.main,
    hue.tone - 0.16,
  );
  buildWingWalls(spec);
  buildSpillwayCourseSide(spec, -1);
  buildSpillwayCourseSide(spec, 1);
  if (age < 4) return;
  for (let i = 0; i < 6; i++) {
    const rx = lerp(-span * 0.39, -sluiceW * 0.35, draw());
    const rz = lerp(damD * 0.55, damD * 0.55 + 1.05, draw());
    const pose = new Matrix4()
      .makeTranslation(rx, 0.12, rz)
      .multiply(new Matrix4().makeRotationY(draw() * TAU))
      .multiply(new Matrix4().makeRotationZ(wobble(draw, 0.45)));
    addDressedStone(
      paint,
      draw,
      pose,
      [
        lerp(0.28, 0.44, draw()),
        lerp(0.16, 0.24, draw()),
        lerp(0.24, 0.36, draw()),
      ],
      hue.trim,
      hue.tone - 0.06,
      0.06,
      0.08,
    );
  }
}

/** Vertical timber sluice slide board and forged-iron rack bar. */
function buildSlideGateBoard(spec: WeirSpec, crossY: number): void {
  const { paint, draw, age, decay, damH, sluiceW } = spec;
  const isRuined = age >= 4;
  const liftY = isRuined ? 0.08 : 0.28;
  const gateH = damH * 0.92;
  const planks = 5;
  const gatePose = new Matrix4()
    .makeTranslation(0, liftY + gateH * 0.5, 0.02)
    .multiply(new Matrix4().makeRotationZ(isRuined ? 0.16 : 0));
  for (let i = 0; i < planks; i++) {
    if (isRuined && i === 1) continue;
    const py = lerp(-gateH * 0.42, gateH * 0.42, i / (planks - 1));
    const spanShare = isRuined && i === 2 ? 0.74 : 0.98;
    paint.built.box(
      [0, py, 0],
      [sluiceW * spanShare, gateH / planks - 0.016, 0.09],
      R.timber,
      -0.1 - decay * 0.08 + wobble(draw, 0.06),
      { pose: gatePose },
    );
  }
  // Rack bar passes cleanly through the iron gearbox at (0, crossY + 0.24, 0.06) even when jammed crooked at age 4.
  paint.wood.bar(
    [isRuined ? -0.09 : 0, liftY + gateH * 0.4, 0.06],
    [isRuined ? 0.02 : 0, crossY + 0.68, 0.06],
    [0.065, 0.065],
    R.dark,
    0.1,
  );
}

/** Timber plank inspection catwalk across the weir on weight >= 1. */
function buildCatwalk(spec: WeirSpec): void {
  const { paint, draw, weight, age, decay, span, damH } = spec;
  if (weight < 1) return;
  const walkY = damH + 0.44;
  const walkZ = -0.52;
  paint.built.bar(
    [-span * 0.5 - 0.35, walkY - 0.08, walkZ],
    [span * 0.5 + 0.35, walkY - 0.08, walkZ],
    [0.12, 0.12],
    R.timber,
    -0.07,
  );
  const stepPlanks = Math.max(8, Math.round(span / 0.34));
  for (let i = 0; i < stepPlanks; i++) {
    if (age >= 4 && draw() < 0.25) continue;
    const x = lerp(-span * 0.5, span * 0.5, (i + 0.5) / stepPlanks);
    paint.built.box(
      [x, walkY, walkZ],
      [span / stepPlanks - 0.02, 0.05, 0.58],
      R.timber,
      0.02 - decay * 0.08,
      { roll: age >= 4 ? wobble(draw, 0.14) : 0 },
    );
  }
}

/** Heavy oak sluice portal frame, vertical slide gate planks, and plank catwalk. */
function buildSluiceFrameAndGate(spec: WeirSpec): { readonly crossY: number } {
  const { paint, age, decay, damH, sluiceW, frameH } = spec;
  const sluiceHalf = sluiceW * 0.5;
  const crossY = damH + frameH;
  const postLean = age >= 4 ? 0.11 : decay * 0.02;
  for (const side of [-1, 1] as const) {
    const x = side * (sluiceHalf + 0.09);
    const lean = side > 0 ? postLean : -postLean * 0.4;
    paint.built.bar(
      [x, -WATER_SINK, 0],
      [x + lean * 1.4, crossY + 0.14, 0],
      [0.18, 0.2],
      R.timber,
      -0.08,
    );
    paint.built.bar(
      [x, crossY - 0.55, 0],
      [x - side * 0.42, crossY - 0.05, 0],
      [0.09, 0.09],
      R.timber,
      -0.05,
    );
    paint.wood.add(
      boxOf(0.05, damH + 0.6, 0.14).shifted(
        side * (sluiceHalf - 0.01),
        damH * 0.5,
        0,
      ),
      R.dark,
      0.08,
    );
  }
  paint.built.bar(
    [-sluiceHalf - 0.45, crossY, 0],
    [sluiceHalf + 0.45, crossY, 0],
    [0.2, 0.24],
    R.timber,
    -0.05,
  );
  buildSlideGateBoard(spec, crossY);
  buildCatwalk(spec);
  return { crossY };
}

/** Spoked wooden-and-iron sluice lifting wheel mounted on the crosshead (waterwheel-inspired joinery). */
function buildLiftingWheel(spec: WeirSpec, crossY: number): void {
  const { paint, draw, weight, age, decay } = spec;
  const isRuined = age >= 4;
  const wheelR = byWeight([0.46, 0.52, 0.58, 0.64, 0.7], weight);
  const wheelPose = new Matrix4()
    .makeTranslation(0.28, crossY + 0.26, 0.22)
    .multiply(new Matrix4().makeRotationY(isRuined ? 0.22 : 0))
    .multiply(new Matrix4().makeRotationZ(isRuined ? -0.24 : 0));
  paint.wood.add(
    boxOf(0.26, 0.24, 0.24).shifted(0, crossY + 0.24, 0.06),
    R.dark,
    0.08,
  );
  paint.wood.add(
    cylinderOf(0.05, 0.05, 0.42, 8)
      .turnedZ(Math.PI / 2)
      .shifted(0.16, crossY + 0.26, 0.14),
    R.dark,
    0.1,
  );
  paint.wood.add(
    cylinderOf(0.11, 0.11, 0.12, 10).turnedX(Math.PI / 2),
    R.dark,
    0.1,
    wheelPose,
  );
  const segs = 12;
  for (let i = 0; i < segs; i++) {
    if (isRuined && i === 3) continue;
    const a0 = (i / segs) * TAU;
    const a1 = ((i + 1) / segs) * TAU;
    paint.built.bar(
      [Math.cos(a0) * wheelR, Math.sin(a0) * wheelR, 0],
      [Math.cos(a1) * wheelR, Math.sin(a1) * wheelR, 0],
      [0.075, 0.065],
      R.timber,
      -0.02 - decay * 0.08,
      wheelPose,
    );
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const snapped = isRuined && i === 1;
    const reach = snapped ? wheelR * 0.52 : wheelR * 0.98;
    paint.built.bar(
      [0, 0, 0],
      [Math.cos(a) * reach, Math.sin(a) * reach, 0],
      [0.055, 0.05],
      R.timber,
      -0.04,
      wheelPose,
    );
    if (snapped) continue;
    paint.wood.add(
      cylinderOf(0.022, 0.026, 0.14, 6)
        .turnedX(Math.PI / 2)
        .shifted(Math.cos(a) * wheelR, Math.sin(a) * wheelR, 0.09),
      R.dark,
      0.08 + wobble(draw, 0.04),
      wheelPose,
    );
  }
}

/** Crisp white foam streaks, bubbling boil, and soft spray mist along the weir fall. */
function buildSpillwayFoam(spec: WeirSpec, poolW: number): void {
  const { paint, draw, decay, damH, damD } = spec;
  const streakCount = Math.round(lerp(110, 32, decay));
  for (let i = 0; i < streakCount; i++) {
    const k = draw();
    const x = wobble(draw, poolW * 0.92);
    const y = lerp(damH * 0.94, 0.1, k * k);
    const z = lerp(damD * 0.5, damD * 0.5 + 0.78, k);
    paint.bags.bloom.add({
      p: [x, y, z + 0.04],
      n: [0, 0.35, 0.94],
      dir: [wobble(draw, 0.24), -0.9, 0.48],
      w: lerp(0.1, 0.3, draw()),
      h: lerp(0.02, 0.055, draw()),
      mark: draw() < 0.72 ? MARK.streak : MARK.clump,
      row: draw() < 0.76 ? R.foam : R.sky,
      tone: 0.08 + 0.14 * draw(),
      face: 0.45,
      seed: draw(),
    });
  }
  const boilCount = Math.round(lerp(96, 26, decay));
  for (let i = 0; i < boilCount; i++) {
    const z = lerp(damD * 0.5 + 0.38, damD * 0.5 + 1.32, draw());
    paint.bags.bloom.add({
      p: [wobble(draw, poolW * 0.94), 0.08 + draw() * 0.18, z],
      n: UP,
      dir: [wobble(draw, 0.6), 0.2, 1],
      w: lerp(0.1, 0.26, draw()),
      h: lerp(0.035, 0.085, draw()),
      mark: oneOf([MARK.clump, MARK.dab, MARK.puff], draw),
      row: draw() < 0.8 ? R.foam : R.sky,
      tone: 0.08 + 0.12 * draw(),
      face: 0.55,
      seed: draw(),
    });
  }
  for (let i = 0; i < Math.round(lerp(14, 4, decay)); i++) {
    paint.bags.stains.add({
      p: [
        wobble(draw, poolW * 0.85),
        lerp(0.16, 0.44, draw()),
        damD * 0.5 + lerp(0.55, 0.95, draw()),
      ],
      n: [0, 0.5, 0.85],
      dir: [wobble(draw, 0.4), 0.8, 0.2],
      w: lerp(0.28, 0.48, draw()),
      h: lerp(0.22, 0.36, draw()),
      mark: MARK.puff,
      row: R.foam,
      tone: 0.1 + 0.08 * draw(),
      face: 1,
      lift: 0.02,
      seed: draw(),
    });
  }
}

/** Evaluates upstream water height: level impounded pond near the crest curving smoothly down below waterline inside the upstream wing walls. */
function upstreamPoolY(damH: number, u: number, v: number): number {
  const dropFrac = clamp((v - 0.44) / 0.56, 0, 1);
  const smoothDrop = dropFrac * dropFrac * (3 - 2 * dropFrac);
  const ripple = 0.02 * Math.sin(u * 9 + v * 6) * (1 - smoothDrop);
  return lerp(damH * 0.94, -0.36, smoothDrop) + ripple;
}

/** Evaluates recessed dry basin silt height at age 4 so mud never floats proud above live brook water. */
function dryBasinY(u: number, v: number): number {
  const rim = Math.sin(u * Math.PI) ** 0.45 * Math.sin(v * Math.PI) ** 0.45;
  return lerp(-0.28, -0.05, rim) + 0.014 * Math.sin(u * 8 + v * 7);
}

/** Solid stepped masonry backing tucked under the upstream water transition so viewing from upstream never exposes a hollow gap. */
function buildUpstreamBacking(spec: WeirSpec): void {
  const { paint, span, damH, damD, hue } = spec;
  const zNear = -damD * 0.45;
  const zFar = -damD * 0.5 - 1.04;
  const steps = [
    { v0: 0, v1: 0.5, topY: damH * 0.84 },
    { v0: 0.46, v1: 0.78, topY: damH * 0.42 },
    { v0: 0.74, v1: 1, topY: 0.02 },
  ] as const;
  for (const s of steps) {
    const z0 = lerp(zNear, zFar, s.v0);
    const z1 = lerp(zNear, zFar, s.v1);
    const h = s.topY + 0.44;
    paint.built.box(
      [0, s.topY - h * 0.5, (z0 + z1) * 0.5],
      [span * 0.98, h, Math.abs(z0 - z1)],
      hue.main,
      hue.tone - 0.16,
    );
  }
}

/** Gleaming painted aqua water overflow curtain + white foam boil (or recessed mossy silt bed at age 4). */
function buildSpillwayWater(spec: WeirSpec): void {
  const { paint, draw, age, decay, span, damH, damD } = spec;
  const isDry = age >= 4;
  const poolW = span * 0.96;
  const upPool = gridOf(
    (u, v) => [
      lerp(-poolW * 0.5, poolW * 0.5, u),
      isDry ? dryBasinY(u, v) : upstreamPoolY(damH, u, v),
      lerp(-damD * 0.45, -damD * 0.5 - 1.04, v),
    ],
    8,
    7,
  );
  const downPool = gridOf(
    (u, v) => [
      lerp(-poolW * 0.5, poolW * 0.5, u),
      isDry ? dryBasinY(u, v) : 0.06 + 0.028 * Math.sin(u * 12 + v * 10),
      lerp(damD * 0.5 + 1.35, damD * 0.42, v),
    ],
    8,
    6,
  );
  if (!isDry) buildUpstreamBacking(spec);
  for (const mesh of [upPool, downPool]) {
    paint.washes.push({
      mesh,
      row: isDry ? R.earth : R.water,
      second: {
        row: R.moss,
        mix: Array.from({ length: mesh.count }, () =>
          clamp(isDry ? 0.65 + draw() * 0.25 : decay * 0.45, 0, 1),
        ),
      },
      shift: isDry ? -0.18 : 0.06,
      patch: 0.85,
      rough: 0.1,
    });
  }
  if (isDry) return;
  // Traverse k = 1 - v (bottom -> top) so gridOf normal (du x dv) points forward (+Z) and upward (+Y).
  const fall = gridOf(
    (u, v) => {
      const k = 1 - v;
      const x = lerp(-poolW * 0.48, poolW * 0.48, u);
      const y = lerp(damH * 0.95, 0.07, k * k);
      const z =
        lerp(damD * 0.48, damD * 0.5 + 0.72, k) + 0.03 * Math.sin(u * 16);
      return [x, y, z];
    },
    12,
    8,
  );
  paint.washes.push({
    mesh: fall,
    row: R.water,
    second: {
      row: R.foam,
      mix: Array.from({ length: fall.count }, (_, i) => {
        const k = 1 - Math.floor(i / 13) / 8;
        return clamp(0.18 + k * 0.65 + draw() * 0.15, 0, 1);
      }),
    },
    shift: 0.1,
    patch: 0.65,
    rough: 0.08,
  });
  buildSpillwayFoam(spec, poolW);
}

/** Damp emerald waterline moss collars where wing walls meet the brook banks. */
function buildWeirWaterlineMoss(spec: WeirSpec): void {
  const { paint, draw, decay, span, damD } = spec;
  for (const side of [-1, 1] as const) {
    for (const [k, z] of [-damD * 0.55, damD * 0.72].entries()) {
      paint.part(
        "waterfront/waterline",
        k + (side > 0 ? 2 : 0),
        waterfrontWaterlineBand,
        {
          bag: "leaves",
          p: [side * (span * 0.5 + 0.34), 0.12, z],
          turn: draw() * TAU,
          size: 0.76,
          mark: 0.55,
          full: lerp(0.5, 1, decay),
          row: R.moss,
          tone: -0.1,
        },
      );
    }
  }
}

/** Moss cushions, waterline algae bands & mortar-joint weeds flourishing along the stone weir and wing walls. */
function buildWeirMoss(spec: WeirSpec): void {
  const { paint, draw, age, decay, span, damH, damD } = spec;
  const mossCount = Math.round(lerp(12, 26, decay));
  for (let i = 0; i < mossCount; i++) {
    const side = i % 4 < 2 ? -1 : 1;
    const p: Vec3 =
      i % 2 === 0
        ? [
            side * (span * 0.5 + 0.34),
            damH + (i % 3 === 0 ? 0.56 : 0.16),
            wobble(draw, damD + 1.5),
          ]
        : [
            wobble(draw, span * 0.9),
            damH * lerp(0.32, 1.02, draw()),
            damD * 0.52,
          ];
    paint.part("waterfront/moss-cap", i % 6, waterfrontMossCap, {
      bag: "leaves",
      p,
      turn: draw() * TAU,
      size: lerp(0.24, 0.44, decay),
      full: lerp(0.45, 1, decay),
      row: draw() < 0.68 ? R.moss : R.ivy,
      tone: -0.08 + wobble(draw, 0.08),
    });
  }
  buildWeirWaterlineMoss(spec);
  // Mortar-joint weeds & grass blades sprouting through dry stonework at age 3..4.
  const weedCount = age >= 3 ? Math.round(lerp(18, 42, decay)) : 0;
  for (let i = 0; i < weedCount; i++) {
    paint.bags.leaves.add({
      p: [
        wobble(draw, span * 0.92),
        damH * lerp(0.15, 1.04, draw()),
        damD * 0.54,
      ],
      n: [0, 0.7, 0.7],
      dir: [wobble(draw, 0.4), 1, wobble(draw, 0.4)],
      w: lerp(0.08, 0.18, draw()),
      h: lerp(0.022, 0.042, draw()),
      mark: MARK.streak,
      row: draw() < 0.55 ? R.lawn : R.moss,
      tone: -0.08 + wobble(draw, 0.08),
      face: 0.75,
      seed: draw(),
    });
  }
}

/** Builds a mossy dressed-stone weir with timber sluice gate, lifting wheel, water overflow, and lantern. */
export function weir(asked: WeirAsked, parts: Parts): Form {
  const { weight, age, seed, stone = "honey" } = asked;
  const draw = drawsFrom(seed * 281 + 109);
  const paint = new Paint(parts);
  const decay = DECAY_BY_AGE[age];

  const span = byWeight([3.4, 4.1, 4.9, 5.8, 6.8], weight);
  const damH = byWeight([1.05, 1.18, 1.32, 1.48, 1.65], weight);
  const damD = byWeight([0.82, 0.92, 1.02, 1.14, 1.26], weight);
  const sluiceW = byWeight([1.15, 1.3, 1.48, 1.65, 1.85], weight);
  const frameH = byWeight([1.45, 1.62, 1.82, 2.02, 2.25], weight);

  const spec: WeirSpec = {
    paint,
    draw,
    weight,
    age,
    decay,
    span,
    damH,
    damD,
    sluiceW,
    frameH,
    hue: STONE_HUES[stone],
  };

  buildMasonryDam(spec);
  const { crossY } = buildSluiceFrameAndGate(spec);
  buildLiftingWheel(spec, crossY);
  buildSpillwayWater(spec);
  buildWeirMoss(spec);

  // Small warm keeper's lantern hung on a forged-iron bracket on the left sluice upright.
  const lamps: Lamp[] = [];
  const lanternX = -(sluiceW * 0.5 + 0.14);
  paint.wood.bar(
    [lanternX, crossY - 0.1, 0],
    [lanternX - 0.36, crossY - 0.1, 0.18],
    [0.036, 0.036],
    R.dark,
    0.08,
  );
  addHangingLantern(paint, draw, lamps, {
    localAt: [lanternX - 0.34, crossY - 0.34, 0.18],
    age,
    reach: byWeight([5.2, 5.8, 6.6, 7.4, 8.4], weight),
    scale: 0.96,
  });

  const solids: (Post | Block)[] = [
    {
      at: [0, damH * 0.5, 0],
      half: [span * 0.54 + 0.35, damH * 0.6, damD * 0.6],
      turn: 0,
    },
    {
      at: [0, (damH + crossY) * 0.5, 0],
      half: [sluiceW * 0.62, frameH * 0.55, 0.36],
      turn: 0,
    },
  ];
  return finishWaterfront(paint, weight, solids, lamps, damD * 0.5 + 2.2);
}
