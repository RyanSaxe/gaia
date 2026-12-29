// Boathouse: gabled timber shed perched over shallow water on oak pilings
// (`sink: 1.2`), open arched boat slipway facing the water with swung timber
// doors, painted red-and-cream lifebuoy ring on the wall, sloped shingle roof,
// small side deck & striped awning, and warm doorway & slipway lamps that
// extinguish cleanly at age 4.

import { TAU, type Vec3, drawsFrom, lerp, oneOf } from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { boxOf, cylinderOf, planeOf, torusOf } from "../bodies.ts";
import type { Age, Block, Form, Lamp, Post, Weight } from "../form.ts";
import { R } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import { Paint, type Parts, TINT } from "../paint/paint.ts";
import { awning } from "../parts/awning.ts";
import { mountPart } from "../parts/budget.ts";
import { Surface } from "../surface.ts";
import { Matrix4 } from "../three.ts";
import {
  DECAY_BY_AGE,
  addDeckRopeCoil,
  addHangingLantern,
  addWaterlineRipples,
  addWeatheredPiling,
  byWeight,
  finishWaterfront,
  waterfrontMossCap,
} from "./shared.ts";

export interface BoathouseAsked {
  readonly weight: Weight;
  readonly age: Age;
  readonly seed: number;
  /** Roof shingle ramp family. */
  readonly roof?: "slate" | "clay";
}

/** Shared shingled roof brushstroke part (22 marks <= 64). */
function shinglePatch(marks: Marks, draw: Draw): void {
  for (let i = 0; i < 22; i++) {
    marks.add({
      p: [wobble(draw, 0.85), 0.02, wobble(draw, 0.85)],
      n: UP,
      dir: [1, 0, wobble(draw, 0.12)],
      w: lerp(0.14, 0.24, draw()),
      h: lerp(0.09, 0.16, draw()),
      mark: oneOf([MARK.flat, MARK.dab], draw),
      row: TINT,
      tone: wobble(draw, 0.11),
      face: 0,
      lift: 0.012,
      seed: draw(),
    });
  }
}

interface ShedSpec {
  readonly paint: Paint;
  readonly draw: Draw;
  readonly weight: Weight;
  readonly age: Age;
  readonly decay: number;
  readonly width: number;
  readonly length: number;
  readonly deckY: number;
  readonly eaveY: number;
  readonly ridgeY: number;
  readonly archW: number;
  readonly archSpringY: number;
  readonly sideDeckW: number;
  readonly roofRow: number;
  readonly solids: (Post | Block)[];
  readonly lamps: Lamp[];
}

/** Adds a bollard's rope coil wraps and collision post. */
function addBollardWraps(
  spec: ShedSpec,
  x: number,
  z: number,
  topY: number,
): void {
  const { paint, age, solids } = spec;
  solids.push({ at: [x, 0, z], radius: 0.2, height: topY });
  const turns = age >= 4 ? 2 : 3;
  const ropeRow = age >= 3 ? R.earth : R.straw;
  for (let c = 0; c < turns; c++) {
    paint.wood.add(
      torusOf(0.145, 0.024, 6, 12)
        .turnedX(Math.PI / 2)
        .shifted(x, spec.deckY + 0.18 + c * 0.055, z),
      ropeRow,
      -0.02,
    );
  }
}

/** Side landing deck planks and coiled mooring line on +x. */
function buildSideDeck(spec: ShedSpec): void {
  const { paint, draw, age, decay, width, length, deckY, sideDeckW } = spec;
  const hw = width * 0.5;
  const hl = length * 0.5;
  const planks = Math.max(8, Math.round(length / 0.26));
  for (let i = 0; i < planks; i++) {
    if (age >= 4 && draw() < 0.22) continue;
    const z = lerp(-hl, hl, (i + 0.5) / planks);
    const tilt = age >= 4 ? wobble(draw, 0.08) : wobble(draw, 0.012);
    paint.built.box(
      [hw + sideDeckW * 0.5, deckY + wobble(draw, 0.008), z],
      [sideDeckW + 0.08, 0.055, length / planks - 0.02],
      R.timber,
      0.01 - decay * 0.08 + wobble(draw, 0.06),
      { roll: tilt },
    );
  }
  addDeckRopeCoil(
    paint,
    draw,
    [hw + sideDeckW * 0.55, deckY + 0.03, hl * 0.32],
    0.22,
    age >= 3 ? R.earth : R.straw,
  );
}

/** Heavy oak piling substructure (`sink: 1.2`), timber deck frame around central open water slipway, and side landing apron. */
function buildSubstructure(spec: ShedSpec): void {
  const { paint, draw, decay, width, length, deckY, archW, sideDeckW } = spec;
  const hw = width * 0.5;
  const hl = length * 0.5;
  const deckRight = hw + sideDeckW;
  const xs = [
    -hw + 0.14,
    -archW * 0.54,
    archW * 0.54,
    hw - 0.14,
    deckRight - 0.14,
  ];
  const zs = [-hl + 0.18, 0, hl - 0.18];
  let idx = 0;
  for (const z of zs) {
    for (const x of xs) {
      const isBollard = x > hw + 0.1 && z !== 0;
      const topY = isBollard ? deckY + 0.52 : deckY - 0.06;
      addWeatheredPiling(paint, draw, {
        x,
        z,
        topY,
        radius: isBollard ? 0.13 : 0.12,
        decay,
        leanX: decay * wobble(draw, 0.06),
        leanZ: decay * wobble(draw, 0.06),
        variant: idx++,
        band: true,
      });
      if (isBollard) addBollardWraps(spec, x, z, topY);
    }
    paint.built.bar(
      [-hw - 0.08, deckY - 0.14, z],
      [-archW * 0.5, deckY - 0.14, z],
      [0.14, 0.16],
      R.timber,
      -0.08,
    );
    paint.built.bar(
      [archW * 0.5, deckY - 0.14, z],
      [deckRight + 0.06, deckY - 0.14, z],
      [0.14, 0.16],
      R.timber,
      -0.08,
    );
  }
  paint.built.bar(
    [-hw, deckY - 0.14, -hl + 0.18],
    [hw, deckY - 0.14, -hl + 0.18],
    [0.14, 0.16],
    R.timber,
    -0.08,
  );
  const catW = (width - archW) * 0.5;
  for (const side of [-1, 1] as const) {
    paint.built.box(
      [side * (archW * 0.5 + catW * 0.5), deckY, 0],
      [catW, 0.06, length + 0.2],
      R.timber,
      -0.02,
    );
  }
  paint.built.box(
    [0, deckY, -hl + 0.48],
    [archW + 0.1, 0.06, 0.92],
    R.timber,
    -0.04,
  );
  // Support pilings directly beneath the side awning's front posts so they never end mid-air.
  const awningPostX = hw + sideDeckW * 0.46 + (sideDeckW + 0.15) * 0.48;
  const awningPostZ = length * 0.64 * 0.48;
  for (const [k, az] of [-awningPostZ, awningPostZ].entries()) {
    addWeatheredPiling(paint, draw, {
      x: awningPostX,
      z: az,
      topY: deckY + 0.04,
      radius: 0.11,
      decay,
      variant: k + 2,
      band: true,
    });
  }
  buildSideDeck(spec);
}

/** Vertical board-and-batten timber side walls and structural corner posts. */
function buildSideWalls(spec: ShedSpec): void {
  const { paint, draw, age, decay, width, length, deckY, eaveY } = spec;
  const hw = width * 0.5;
  const hl = length * 0.5;
  const wallH = eaveY - deckY;
  const wallMidY = deckY + wallH * 0.5;
  const sideBoards = Math.max(10, Math.round(length / 0.34));
  for (const side of [-1, 1] as const) {
    const x = side * hw;
    for (let i = 0; i < sideBoards; i++) {
      if (age >= 4 && draw() < 0.14) continue;
      const z = lerp(-hl + 0.12, hl - 0.12, (i + 0.5) / sideBoards);
      paint.built.box(
        [x, wallMidY, z],
        [0.09, wallH, length / sideBoards - 0.016],
        R.timber,
        -0.02 - decay * 0.1 + wobble(draw, 0.08),
      );
    }
    for (const pz of [-hl, 0, hl]) {
      paint.built.bar(
        [x, deckY - 0.1, pz],
        [x, eaveY + 0.04, pz],
        [0.14, 0.14],
        R.timber,
        -0.1,
      );
    }
    paint.built.bar(
      [x, eaveY, -hl - 0.2],
      [x, eaveY, hl + 0.2],
      [0.14, 0.14],
      R.timber,
      -0.08,
    );
  }
}

/** Rear wall, glowing interior backdrop, gable triangles, and front slipway piers. */
function buildWalls(spec: ShedSpec): void {
  const { paint, age, decay, width, length, deckY, eaveY, ridgeY, archW } =
    spec;
  buildSideWalls(spec);
  const hw = width * 0.5;
  const hl = length * 0.5;
  const wallH = eaveY - deckY;
  const wallMidY = deckY + wallH * 0.5;
  paint.built.box([0, wallMidY, -hl], [width, wallH, 0.12], R.timber, -0.05);
  const isLit = age <= 2;
  const backGlow = planeOf(archW * 0.94, wallH * 0.9, 2, 2).shifted(
    0,
    wallMidY,
    -hl + 0.12,
  );
  paint.wood.add(
    backGlow,
    isLit ? R.room : R.dark,
    isLit ? 0.32 - age * 0.1 : -0.15,
  );
  // Warm interior slipway side lining when walls are intact; omitted at age 4 so daylight shines cleanly through missing exterior boards.
  if (age < 4) {
    for (const side of [-1, 1] as const) {
      const innerPanel = planeOf(length * 0.88, wallH * 0.72, 2, 2)
        .turnedY((-side * Math.PI) / 2)
        .shifted(side * (hw - 0.1), wallMidY + 0.1, 0);
      paint.wood.add(
        innerPanel,
        isLit ? R.room : R.dark,
        isLit ? 0.18 - age * 0.08 : -0.16,
      );
    }
  }
  for (const zSign of [-1, 1] as const) {
    const z = zSign * hl;
    const pts: Vec3[] = [
      [-hw, eaveY, z],
      [hw, eaveY, z],
      [0, ridgeY, z],
    ];
    paint.wood.add(
      Surface.of(pts, zSign > 0 ? [0, 1, 2] : [0, 2, 1]),
      R.timber,
      -0.03 - decay * 0.1,
    );
  }
  const pierW = (width - archW) * 0.5;
  for (const side of [-1, 1] as const) {
    paint.built.box(
      [side * (archW * 0.5 + pierW * 0.5), wallMidY, hl],
      [pierW, wallH, 0.12],
      R.timber,
      -0.02,
    );
  }
  buildArchSpandrels(spec);
}

/** Seals the front wall spandrel cheeks between the curved slipway arch and eave line so night light never leaks through triangular gaps. */
function buildArchSpandrels(spec: ShedSpec): void {
  const { paint, decay, length, eaveY, archW, archSpringY } = spec;
  const hl = length * 0.5;
  const archR = archW * 0.5;
  const segs = 12;
  const topY = eaveY + 0.04;
  const frontPts: Vec3[] = [];
  const frontIdx: number[] = [];
  const backPts: Vec3[] = [];
  const backIdx: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI;
    const x = Math.cos(a) * archR;
    const y = archSpringY + Math.sin(a) * archR * 0.68;
    frontPts.push([x, y, hl + 0.055], [x, topY, hl + 0.055]);
    backPts.push([x, y, hl - 0.055], [x, topY, hl - 0.055]);
    if (i === segs) continue;
    const b0 = i * 2;
    const t0 = b0 + 1;
    const b1 = b0 + 2;
    const t1 = b0 + 3;
    // x decreases as i increases (+archR -> -archR), so (b1 -> b0) is +X and (b1 -> t1) is +Y => +Z normal.
    frontIdx.push(b1, b0, t0, b1, t0, t1);
    backIdx.push(b1, t0, b0, b1, t1, t0);
  }
  const tone = -0.04 - decay * 0.08;
  paint.wood.add(Surface.of(frontPts, frontIdx), R.timber, tone);
  paint.wood.add(Surface.of(backPts, backIdx), R.timber, tone - 0.05);
}

/** Gable attic porthole window and projecting hoist beam + pulley. */
function buildGableDetails(spec: ShedSpec): void {
  const { paint, age, decay, length, eaveY, ridgeY } = spec;
  const hl = length * 0.5;
  const loftY = lerp(eaveY, ridgeY, 0.42);
  const isDark = age >= 4;
  paint.wood.add(
    torusOf(0.28, 0.045, 7, 16).shifted(0, loftY, hl + 0.05),
    R.white,
    -0.04 - decay * 0.12,
  );
  paint.wood.add(
    cylinderOf(0.25, 0.25, 0.04, 14)
      .turnedX(Math.PI / 2)
      .shifted(0, loftY, hl + 0.04),
    isDark ? R.slate : R.glass,
    isDark ? -0.14 : 0.08,
  );
  const hoistY = ridgeY - 0.32;
  paint.built.bar(
    [0, hoistY, hl - 0.4],
    [0, hoistY, hl + 0.78],
    [0.12, 0.12],
    R.timber,
    -0.06,
  );
  paint.wood.add(
    cylinderOf(0.08, 0.08, 0.07, 10)
      .turnedZ(Math.PI / 2)
      .shifted(0, hoistY - 0.14, hl + 0.64),
    R.dark,
    0.08,
  );
  if (isDark) return;
  paint.wood.bar(
    [0, hoistY - 0.16, hl + 0.64],
    [0, hoistY - 0.92, hl + 0.64],
    [0.022, 0.022],
    R.straw,
    -0.02,
  );
}

/** Open curved timber slipway arch and swung paneled double doors. */
function buildSlipwayArchAndDoors(spec: ShedSpec): void {
  const { paint, draw, age, decay, length, deckY, archW, archSpringY } = spec;
  const hl = length * 0.5;
  const archR = archW * 0.5;
  for (const side of [-1, 1] as const) {
    paint.built.bar(
      [side * archR, deckY - 0.15, hl + 0.02],
      [side * archR, archSpringY, hl + 0.02],
      [0.13, 0.15],
      R.timber,
      -0.1,
    );
  }
  const segs = 12;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI;
    const a1 = ((i + 1) / segs) * Math.PI;
    paint.built.bar(
      [
        Math.cos(a0) * archR,
        archSpringY + Math.sin(a0) * archR * 0.68,
        hl + 0.03,
      ],
      [
        Math.cos(a1) * archR,
        archSpringY + Math.sin(a1) * archR * 0.68,
        hl + 0.03,
      ],
      [0.12, 0.14],
      R.timber,
      -0.08,
    );
  }
  const doorW = archW * 0.48;
  const doorH = archSpringY - deckY + 0.18;
  for (const side of [-1, 1] as const) {
    const isBroken = age >= 4 && side > 0;
    const swing = side * (isBroken ? 0.98 : 1.48 + wobble(draw, 0.1));
    const doorPose = new Matrix4()
      .makeTranslation(
        side * archR,
        deckY + doorH * 0.5 + (isBroken ? -0.1 : 0.02),
        hl + 0.06,
      )
      .multiply(new Matrix4().makeRotationY(swing))
      .multiply(new Matrix4().makeRotationZ(isBroken ? -0.26 : 0));
    paint.built.box(
      [-side * doorW * 0.5, 0, 0],
      [doorW, doorH, 0.07],
      age >= 4 ? R.timber : R.slate,
      -0.02 - decay * 0.1,
      { pose: doorPose },
    );
    for (const hy of [-doorH * 0.32, doorH * 0.32]) {
      paint.wood.add(
        boxOf(doorW * 0.72, 0.065, 0.09).shifted(-side * doorW * 0.38, hy, 0),
        R.dark,
        0.08,
        doorPose,
      );
    }
  }
  buildGableDetails(spec);
}

/** Iconic painted red-and-cream lifebuoy ring hung visibly on the boathouse side wall above the landing deck. */
function buildLifebuoy(spec: ShedSpec): void {
  const { paint, age, decay, width, length, deckY } = spec;
  const cx = width * 0.5 + 0.11;
  const cy = deckY + 1.46;
  const cz = length * 0.16;
  const pose = new Matrix4()
    .makeTranslation(cx, cy, cz)
    .multiply(new Matrix4().makeRotationY(Math.PI * 0.5))
    .multiply(new Matrix4().makeRotationZ(age >= 4 ? 0.42 : 0.16));
  const redRow = age >= 4 ? R.earth : R.poppy;
  const creamRow = age >= 4 ? R.bone : R.cream;
  // Four alternating painted red & cream torus quadrants.
  for (let q = 0; q < 4; q++) {
    const seg = torusOf(0.28, 0.072, 8, 8, Math.PI * 0.5).turnedZ(
      q * Math.PI * 0.5,
    );
    paint.wood.add(
      seg,
      q % 2 === 0 ? redRow : creamRow,
      0.05 - decay * 0.12,
      pose,
    );
  }
  // Hemp grab-rope straps lashed around the lifebuoy perimeter.
  for (let q = 0; q < 4; q++) {
    const a = q * Math.PI * 0.5 + Math.PI * 0.25;
    paint.wood.add(
      boxOf(0.04, 0.15, 0.15)
        .turnedZ(a)
        .shifted(Math.cos(a) * 0.28, Math.sin(a) * 0.28, 0),
      age >= 4 ? R.earth : R.straw,
      0,
      pose,
    );
  }
  // Iron wall peg holding the lifebuoy.
  paint.wood.add(
    cylinderOf(0.026, 0.026, 0.14, 6)
      .turnedZ(Math.PI / 2)
      .shifted(cx - 0.05, cy + 0.26, cz),
    R.dark,
    0.08,
  );
}

/** Contiguous roof storm-breach hole centers so missing shingles form supported gaps instead of floating tiles. */
interface RoofHole {
  readonly side: -1 | 1;
  readonly u: number;
  readonly v: number;
  readonly ru: number;
  readonly rv: number;
}

/** Checks whether a shingle at normalized slope coordinates `(u, v)` falls inside a storm breach. */
function isBreachedTile(
  holes: readonly RoofHole[],
  side: -1 | 1,
  u: number,
  v: number,
): boolean {
  for (const h of holes) {
    if (h.side !== side) continue;
    const du = (u - h.u) / h.ru;
    const dv = (v - h.v) / h.rv;
    if (du * du + dv * dv < 1) return true;
  }
  return false;
}

/** One shingle course along a roof pitch with continuous horizontal batten support and contiguous breach holes. */
function buildRoofSlopeCourse(
  spec: ShedSpec,
  side: -1 | 1,
  c: number,
  courses: number,
  cols: number,
  run: number,
  hl: number,
  courseH: number,
  colW: number,
  pitch: number,
  holes: readonly RoofHole[],
): void {
  const { paint, draw, age, decay, eaveY, ridgeY, roofRow } = spec;
  const frac = (c + 0.5) / courses;
  const sx = side * run * frac;
  const sy = lerp(ridgeY + 0.05, eaveY - 0.12, frac);
  const u = frac;
  // Horizontal timber roof batten/purlin spanning rafters underneath this shingle course.
  paint.built.bar(
    [sx, sy - 0.045, -hl + 0.1],
    [sx, sy - 0.045, hl - 0.1],
    [0.055, 0.04],
    R.timber,
    -0.08,
  );
  const stagger = (c % 2) * (colW * 0.45);
  for (let k = 0; k < cols; k++) {
    const v = (k + 0.5) / cols;
    if (isBreachedTile(holes, side, u, v)) continue;
    const z =
      lerp(-hl + colW * 0.25, hl - colW * 0.25, v) +
      (k < cols - 1 ? stagger : 0);
    const tilt = age >= 4 ? wobble(draw, 0.12) : wobble(draw, 0.022);
    const pose = new Matrix4()
      .makeTranslation(sx, sy + (c % 2) * 0.012, z)
      .multiply(new Matrix4().makeRotationZ(-side * (pitch + 0.045) + tilt));
    paint.wood.add(
      boxOf(courseH * 1.18, 0.048, colW * 0.96),
      roofRow,
      -0.05 - decay * 0.08 + wobble(draw, 0.12),
      pose,
    );
    if (c % 3 === 0 && k % 3 === 0) {
      paint.part("waterfront/shingle", (c + k) % 6, shinglePatch, {
        bag: "solids",
        p: [sx, sy + 0.035, z],
        turn: 0,
        size: Math.min(courseH, colW) * 0.8,
        mark: 0.2,
        full: lerp(0.85, 0.5, decay),
        row: roofRow,
        tone: -0.02 + wobble(draw, 0.08),
      });
    }
  }
}

/** Ridge cap boards and damp moss cushions on the sloped roof. */
function buildRoofCrownAndMoss(
  spec: ShedSpec,
  run: number,
  hl: number,
  cols: number,
  colW: number,
): void {
  const { paint, draw, age, decay, length, eaveY, ridgeY, roofRow } = spec;
  for (let i = 0; i < cols; i++) {
    if (age >= 4 && draw() < 0.3) continue;
    const z = lerp(-hl + 0.2, hl - 0.2, (i + 0.5) / cols);
    paint.wood.add(
      boxOf(0.24, 0.1, colW * 0.95)
        .turnedZ(age >= 4 ? wobble(draw, 0.16) : 0)
        .shifted(0, ridgeY + 0.09, z),
      roofRow,
      0.04 - decay * 0.08,
    );
  }
  if (age < 2) return;
  const mossCount = Math.round(lerp(4, 14, decay));
  for (let i = 0; i < mossCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const frac = lerp(0.2, 0.9, draw());
    paint.part("waterfront/moss-cap", i % 6, waterfrontMossCap, {
      bag: "leaves",
      p: [
        side * run * frac,
        lerp(ridgeY + 0.08, eaveY - 0.08, frac),
        wobble(draw, length * 0.9),
      ],
      turn: draw() * TAU,
      size: lerp(0.24, 0.48, decay),
      full: lerp(0.45, 1, decay),
      row: draw() < 0.7 ? R.moss : R.ivy,
      tone: -0.08,
    });
  }
}

/** Sloped overhanging shingle roof with exposed rafters, ridge cap, missing shingles & sag at age 4. */
function buildRoof(spec: ShedSpec): void {
  const { paint, draw, age, width, length, eaveY, ridgeY } = spec;
  const run = width * 0.5 + 0.42;
  const rise = ridgeY - eaveY;
  const slopeLen = Math.hypot(run, rise);
  const pitch = Math.atan2(rise, run);
  const hl = length * 0.5 + 0.44;
  paint.built.bar(
    [0, ridgeY - 0.04, -hl],
    [0, ridgeY - 0.04, hl],
    [0.14, 0.16],
    R.timber,
    -0.06,
  );
  const rafterCount = Math.max(5, Math.round((length + 0.6) / 0.72));
  for (let i = 0; i <= rafterCount; i++) {
    const z = lerp(-hl + 0.12, hl - 0.12, i / rafterCount);
    const isInner = i > 0 && i < rafterCount;
    const sag = age >= 4 && isInner ? -0.18 * draw() : 0;
    for (const side of [-1, 1] as const) {
      paint.built.bar(
        [0, ridgeY - 0.05 + sag, z],
        [side * run, eaveY - 0.18 + sag * 0.4, z],
        [0.09, 0.11],
        R.timber,
        -0.06,
      );
    }
  }
  const holes: RoofHole[] = [];
  if (age >= 4) {
    holes.push(
      { side: 1, u: 0.42, v: 0.34, ru: 0.28, rv: 0.22 },
      { side: 1, u: 0.72, v: 0.7, ru: 0.22, rv: 0.18 },
      { side: -1, u: 0.52, v: 0.58, ru: 0.26, rv: 0.22 },
    );
  } else if (age === 3) {
    holes.push({ side: 1, u: 0.46, v: 0.38, ru: 0.18, rv: 0.14 });
  }
  const courses = 9;
  const cols = Math.max(9, Math.round((hl * 2) / 0.44));
  const courseH = slopeLen / courses;
  const colW = (hl * 2) / cols;
  for (const side of [-1, 1] as const) {
    for (let c = 0; c < courses; c++) {
      buildRoofSlopeCourse(
        spec,
        side,
        c,
        courses,
        cols,
        run,
        hl,
        courseH,
        colW,
        pitch,
        holes,
      );
    }
  }
  buildRoofCrownAndMoss(spec, run, hl, cols, colW);
}

/** Builds a coastal timber boathouse over water with slipway arch, lifebuoy, side awning, and warm lamps. */
export function boathouse(asked: BoathouseAsked, parts: Parts): Form {
  const { weight, age, seed, roof = "slate" } = asked;
  const draw = drawsFrom(seed * 269 + 97);
  const paint = new Paint(parts);
  const decay = DECAY_BY_AGE[age];

  const width = byWeight([3.3, 3.7, 4.1, 4.6, 5.1], weight);
  const length = byWeight([3.8, 4.3, 4.9, 5.5, 6.2], weight);
  const deckY = 0.76;
  const eaveY = deckY + byWeight([2.15, 2.35, 2.55, 2.75, 2.95], weight);
  const ridgeY = eaveY + byWeight([1.25, 1.42, 1.6, 1.8, 2.0], weight);
  const archW = width * 0.56;
  const archSpringY = deckY + (eaveY - deckY) * 0.62;
  const sideDeckW = byWeight([1.15, 1.35, 1.55, 1.75, 1.95], weight);
  const roofRow = roof === "clay" ? R.clay : R.lead;

  const solids: (Post | Block)[] = [
    {
      at: [0, (deckY + eaveY) * 0.5, 0],
      half: [width * 0.52, (eaveY - deckY) * 0.55, length * 0.52],
      turn: 0,
    },
  ];
  const lamps: Lamp[] = [];
  const spec: ShedSpec = {
    paint,
    draw,
    weight,
    age,
    decay,
    width,
    length,
    deckY,
    eaveY,
    ridgeY,
    archW,
    archSpringY,
    sideDeckW,
    roofRow,
    solids,
    lamps,
  };

  buildSubstructure(spec);
  buildWalls(spec);
  buildSlipwayArchAndDoors(spec);
  buildLifebuoy(spec);
  buildRoof(spec);

  // Small side canvas awning sheltering the +x landing deck.
  const sideAwning = awning(
    {
      age,
      seed: seed + 19,
      width: length * 0.64,
      depth: sideDeckW + 0.15,
      height: eaveY - deckY - 0.12,
      stripe: roof === "clay" ? "blue" : "coral",
      hasBackPosts: false,
    },
    parts,
  );
  mountPart(
    { paint, parts, solids, lamps },
    sideAwning,
    [width * 0.5 + sideDeckW * 0.46, deckY, 0],
    Math.PI * 0.5,
  );

  // Warm doorway bulkhead lantern + interior slipway ridge lantern (both extinguish at age 4).
  const hl = length * 0.5;
  const lanternX = archW * 0.5 + (width - archW) * 0.25;
  paint.wood.bar(
    [lanternX, eaveY - 0.42, hl],
    [lanternX, eaveY - 0.42, hl + 0.34],
    [0.04, 0.04],
    R.dark,
    0.08,
  );
  addHangingLantern(paint, draw, lamps, {
    localAt: [lanternX, eaveY - 0.64, hl + 0.32],
    age,
    reach: byWeight([5.6, 6.4, 7.2, 8.0, 9.0], weight),
    scale: 1.02,
  });
  // Interior hanging slipway lantern casting warm glow out through the open arch.
  paint.wood.bar(
    [0, ridgeY - 0.1, hl * 0.24],
    [0, archSpringY + 0.08, hl * 0.24],
    [0.025, 0.025],
    R.dark,
    0.06,
  );
  addHangingLantern(paint, draw, lamps, {
    localAt: [0, archSpringY - 0.14, hl * 0.24],
    age,
    reach: byWeight([5.2, 6.0, 6.8, 7.6, 8.6], weight),
    scale: 1.0,
  });

  // Gentle water ripples emerging from the open slipway mouth.
  addWaterlineRipples(
    paint,
    draw,
    [0, hl * 0.55],
    archW * 0.48,
    length * 0.46,
    20 + weight * 4,
    decay,
  );
  return finishWaterfront(paint, weight, solids, lamps, hl + 1.8);
}
