// Timber waterwheel with twin shrouds, radial spokes, angled buckets, iron
// hub and brook trough/apron. Algae and moss clog paddles and warped planks
// break away as age rises.

import { TAU, type Vec3, clamp, drawsFrom, lerp, oneOf } from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { boxOf, cylinderOf } from "../bodies.ts";
import type { Age, Block, Form } from "../form.ts";
import { wayIn } from "../home/space.ts";
import { R } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import { Paint, type Parts, TINT } from "../paint/paint.ts";
import type { Solids } from "../paint/solids.ts";
import { spread } from "../paint/touches.ts";
import { normalized, poseOf } from "../paint/turns.ts";
import { gridOf } from "../surface.ts";
import { Matrix4 } from "../three.ts";
import { measureForm } from "./budget.ts";

export interface WaterwheelAsked {
  readonly age: Age;
  readonly seed: number;
  /** Wheel outer radius in meters. */
  readonly radius?: number;
  /** Wheel width across the axle in meters. */
  readonly width?: number;
  /** Radial spokes per face. */
  readonly spokes?: number;
  /** Paddles or buckets around the rim. */
  readonly buckets?: number;
  /** Whether to include the stone brook trough and timber apron beneath. */
  readonly hasTrough?: boolean;
  /** Overshot adds an upper timber launder chute with falling spray. */
  readonly style?: "overshot" | "undershot";
}

const DECAY = [0, 0.14, 0.42, 0.74, 1] as const;

/** Shared moss/algae clump part (28 marks <= 64). */
function mossTuft(marks: Marks, draw: Draw): void {
  for (const [x, z] of spread(28, draw)) {
    const s = lerp(0.18, 0.34, draw());
    marks.add({
      p: [x * 0.75, wobble(draw, 0.22), z * 0.75],
      n: normalized([x * 0.5, 0.85, z * 0.5]),
      dir: [wobble(draw, 1), -0.6, wobble(draw, 1)],
      w: s,
      h: s * 0.82,
      mark: oneOf([MARK.ragged, MARK.birch, MARK.leaves, MARK.clump], draw),
      row: TINT,
      tone: wobble(draw, 0.12),
      ao: 0.78 + 0.22 * draw(),
      face: 0.5,
      lift: 0.015,
      seed: draw(),
    });
  }
}

interface WheelFrame {
  readonly paint: Paint;
  /** Target solids bucket for the rotating wheel assembly (moving when flowing, static when stopped). */
  readonly wheelWood: Solids;
  readonly wheelBuilt: Solids;
  readonly isSpinning: boolean;
  readonly draw: Draw;
  readonly radius: number;
  readonly width: number;
  readonly axleY: number;
  readonly decay: number;
  readonly age: Age;
  readonly cant: Matrix4;
}

/** Adds an oak hub bound with iron hoops and projecting axle shaft. */
function buildHub(w: WheelFrame): void {
  const { wheelWood, radius, width, cant } = w;
  const hubR = clamp(radius * 0.22, 0.24, 0.42);
  const hubW = width + 0.34;
  const drum = cylinderOf(hubR, hubR, hubW, 14).turnedZ(Math.PI / 2);
  wheelWood.add(drum, R.timber, -0.1, cant);
  const axle = cylinderOf(hubR * 0.42, hubR * 0.42, hubW + 0.9, 10).turnedZ(
    Math.PI / 2,
  );
  wheelWood.add(axle, R.dark, 0.06, cant);
  for (const side of [-1, 1]) {
    const hoop = cylinderOf(hubR * 1.06, hubR * 1.06, 0.08, 14)
      .turnedZ(Math.PI / 2)
      .shifted(side * (hubW * 0.36), 0, 0);
    wheelWood.add(hoop, R.dark, 0.1, cant);
  }
}

/** Builds twin segmented shroud rings and radial spokes. */
function buildRimAndSpokes(w: WheelFrame, spokes: number, spin: number): void {
  const { wheelWood, wheelBuilt, draw, radius, width, decay, cant } = w;
  const innerR = radius * 0.74;
  const rimR = radius * 0.88;
  const rimThick = clamp(radius * 0.14, 0.16, 0.28);
  const segments = Math.max(12, spokes * 2);
  const halfW = width * 0.5;
  for (const side of [-1, 1]) {
    const x = side * halfW;
    for (let i = 0; i < segments; i++) {
      if (decay > 0.7 && draw() < 0.14) continue;
      const a0 = spin + (i / segments) * TAU;
      const a1 = spin + ((i + 1) / segments) * TAU;
      const p0: Vec3 = [x, Math.sin(a0) * rimR, Math.cos(a0) * rimR];
      const p1: Vec3 = [x, Math.sin(a1) * rimR, Math.cos(a1) * rimR];
      const wet = p0[1] < -radius * 0.25 ? -0.16 : 0;
      wheelBuilt.bar(
        p0,
        p1,
        [rimThick, 0.09],
        R.timber,
        wet - 0.04 + wobble(draw, 0.08),
        cant,
      );
      if (i % 2 === 0) {
        const splice = boxOf(0.12, rimThick * 0.72, 0.16).shifted(...p0);
        wheelWood.add(splice, R.dark, 0.06, cant);
      }
    }
    for (let i = 0; i < spokes; i++) {
      const a = spin + (i / spokes) * TAU;
      const snapped = decay > 0.7 && draw() < 0.18;
      const reach = snapped ? lerp(0.45, 0.75, draw()) * innerR : radius * 0.94;
      const end: Vec3 = [x * 0.96, Math.sin(a) * reach, Math.cos(a) * reach];
      wheelBuilt.bar(
        [x * 0.85, 0, 0],
        end,
        [0.11, 0.08],
        R.timber,
        -0.06 + wobble(draw, 0.07),
        cant,
      );
    }
  }
}

/** Places a static moss tuft on a stopped waterwheel paddle. */
function addBucketMoss(
  w: WheelFrame,
  i: number,
  sin: number,
  cos: number,
  outerR: number,
): void {
  const { paint, draw, width, decay, isSpinning } = w;
  // Keep static moss tufts off spinning paddles so they never hover in mid-air while the wheel turns.
  if (isSpinning || decay <= 0.2 || draw() >= 0.25 + decay * 0.65) return;
  paint.part("parts/wheel-moss", i % 6, mossTuft, {
    bag: "leaves",
    p: [
      wobble(draw, width * 0.7),
      w.axleY + sin * outerR * 0.92,
      cos * outerR * 0.92,
    ],
    turn: draw() * TAU,
    size: lerp(0.18, 0.36, decay) * lerp(0.8, 1.25, draw()),
    full: lerp(0.45, 1, decay),
    row: draw() < 0.65 ? R.moss : R.ivy,
    tone: -0.12 + wobble(draw, 0.08),
  });
}

/** Builds one paddle board and optional algae/moss clump. */
function buildSingleBucket(
  w: WheelFrame,
  i: number,
  a: number,
  innerR: number,
  outerR: number,
): void {
  const { wheelBuilt, draw, width, decay, age, cant } = w;
  const missChance = age >= 4 ? 0.36 : decay * 0.18;
  if (draw() < missChance) return;
  const midR = (innerR + outerR) * 0.5;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const warp = decay * wobble(draw, 0.32);
  const brokenLen =
    decay > 0.5 && draw() < decay * 0.45 ? lerp(0.55, 0.85, draw()) : 1;
  const tilt = 0.32 + warp * 0.4;
  const v = normalized([
    0,
    sin * Math.cos(tilt) + cos * Math.sin(tilt),
    cos * Math.cos(tilt) - sin * Math.sin(tilt),
  ]);
  const n = normalized([0, -v[2], v[1]]);
  const center: Vec3 = [
    (1 - brokenLen) * width * 0.3 * (draw() < 0.5 ? -1 : 1),
    sin * midR,
    cos * midR,
  ];
  const plankPose = cant.clone().multiply(poseOf([1, 0, 0], v, n, center));
  const wet = sin < -0.2 ? -0.18 : -0.05;
  wheelBuilt.box(
    [0, 0, 0],
    [width * 0.96 * brokenLen, outerR - innerR, 0.055],
    R.timber,
    wet + wobble(draw, 0.08),
    { roll: warp * 0.3, pose: plankPose },
  );
  addBucketMoss(w, i, sin, cos, outerR);
}

/** Builds angled wooden buckets/paddles between the twin shrouds and mossy decay. */
function buildBuckets(w: WheelFrame, buckets: number, spin: number): void {
  const innerR = w.radius * 0.74;
  const outerR = w.radius * 1.02;
  for (let i = 0; i < buckets; i++) {
    buildSingleBucket(w, i, spin + (i / buckets) * TAU, innerR, outerR);
  }
}

/** Timber A-frame pillow bearings anchored into the ground (`sink: 1.2`). */
function buildBearings(w: WheelFrame): void {
  const { paint, draw, radius, width, axleY } = w;
  const standX = width * 0.5 + 0.36;
  const spreadZ = radius * 0.52;
  for (const side of [-1, 1]) {
    const x = side * standX;
    paint.built.bar(
      [x, -1.2, -spreadZ],
      [x, axleY + 0.08, 0],
      [0.16, 0.16],
      R.timber,
      -0.08,
    );
    paint.built.bar(
      [x, -1.2, spreadZ],
      [x, axleY + 0.08, 0],
      [0.16, 0.16],
      R.timber,
      -0.06,
    );
    paint.built.box(
      [x, axleY - 0.14, 0],
      [0.24, 0.22, 0.44],
      R.timber,
      -0.04 + wobble(draw, 0.05),
    );
    paint.wood.add(
      boxOf(0.28, 0.08, 0.34).shifted(x, axleY + 0.06, 0),
      R.dark,
      0.08,
    );
  }
}

/** Water foam spray and moss cheeks around the brook trough. */
function dressTrough(
  w: WheelFrame,
  troughW: number,
  troughL: number,
  wallH: number,
  dryTrough: boolean,
): void {
  const { paint, draw, radius, decay } = w;
  if (!dryTrough) {
    const splashCount = Math.round(lerp(56, 14, decay));
    for (let i = 0; i < splashCount; i++) {
      const z = wobble(draw, troughL * 0.75);
      const lift = Math.abs(z) < radius * 0.6 ? draw() * 0.35 : 0.02;
      paint.bags.bloom.add({
        p: [wobble(draw, troughW * 0.72), 0.12 + lift, z],
        n: UP,
        dir: [wobble(draw, 0.25), 0.2, 1],
        w: lerp(0.08, 0.22, draw()),
        h: lerp(0.025, 0.055, draw()),
        mark: oneOf([MARK.streak, MARK.clump, MARK.dab], draw),
        row: draw() < 0.72 ? R.foam : R.sky,
        tone: 0.08 + 0.12 * draw(),
        face: 0.45,
        seed: draw(),
      });
    }
  }
  const mossCount = Math.round(lerp(6, 16, decay));
  for (let i = 0; i < mossCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    paint.part("parts/wheel-moss", (i + 2) % 6, mossTuft, {
      bag: "leaves",
      p: [
        side * (troughW * 0.5 + 0.12),
        wallH - 0.04,
        wobble(draw, troughL * 0.82),
      ],
      turn: draw() * TAU,
      size: lerp(0.2, 0.38, decay),
      full: lerp(0.35, 1, decay),
      row: R.moss,
      tone: -0.1,
    });
  }
}

/** Stone brook trough/apron and flowing water froth (or mossy silt in ruin). */
function buildTrough(w: WheelFrame, isOvershot: boolean): void {
  const { paint, draw, radius, width, age, decay } = w;
  const troughW = width + 0.52;
  const troughL = radius * 2.5;
  const wallH = 0.56;
  paint.built.box(
    [0, -0.66, 0],
    [troughW + 0.68, 1.2, troughL],
    R.stone,
    -0.12,
  );
  for (const side of [-1, 1]) {
    paint.built.box(
      [side * (troughW * 0.5 + 0.18), wallH * 0.5 - 0.1, 0],
      [0.34, wallH + 0.2, troughL],
      R.stone,
      -0.06 + wobble(draw, 0.06),
    );
  }
  // Traverse v from +z to -z so gridOf normals point upward (+Y).
  const waterMesh = gridOf(
    (u, v) => [
      lerp(-troughW * 0.48, troughW * 0.48, u),
      0.08 + 0.025 * Math.sin(v * 14 + u * 5),
      lerp(troughL * 0.48, -troughL * 0.48, v),
    ],
    6,
    12,
  );
  const dryTrough = age >= 4;
  paint.washes.push({
    mesh: waterMesh,
    row: dryTrough ? R.earth : R.water,
    second: {
      row: R.moss,
      mix: Array.from({ length: waterMesh.count }, () =>
        clamp(decay * 0.72 + draw() * 0.2, 0, 1),
      ),
    },
    shift: dryTrough ? -0.18 : 0.05,
    patch: 0.9,
    rough: 0.1,
  });
  dressTrough(w, troughW, troughL, wallH, dryTrough);
  if (isOvershot) buildLaunder(w, dryTrough);
}

/** Stepped stone headrace pier and intake abutment grounding the upstream launder end to `sink: 1.2`. */
function buildHeadracePier(
  w: WheelFrame,
  chuteY: number,
  chuteW: number,
  zFrom: number,
): void {
  const { paint } = w;
  const pierZ = zFrom - 0.26;
  const midY = chuteY * 0.44;
  // Wide stepped lower stone footing sunk to -1.2 m.
  paint.built.box(
    [0, (midY - 1.2) * 0.5, pierZ],
    [chuteW + 0.82, midY + 1.2, 0.96],
    R.stone,
    -0.12,
  );
  // Upper stone abutment shaft supporting the launder mouth.
  const shaftH = chuteY - midY + 0.04;
  paint.built.box(
    [0, midY + shaftH * 0.5, pierZ],
    [chuteW + 0.54, shaftH, 0.74],
    R.stone,
    -0.06,
  );
  // Flanking stone intake cheeks and rear headwall sealing the upstream chute opening.
  for (const side of [-1, 1]) {
    paint.built.box(
      [side * (chuteW * 0.5 + 0.14), chuteY + 0.18, pierZ],
      [0.24, 0.38, 0.76],
      R.stone,
      -0.04,
    );
    // Diagonal timber knee braces under the cantilevered launder.
    paint.built.bar(
      [side * (chuteW * 0.42), chuteY - 0.56, zFrom + 0.08],
      [side * (chuteW * 0.42), chuteY - 0.04, zFrom + 0.64],
      [0.09, 0.09],
      R.timber,
      -0.07,
    );
  }
  paint.built.box(
    [0, chuteY + 0.18, pierZ - 0.26],
    [chuteW + 0.52, 0.38, 0.22],
    R.stone,
    -0.05,
  );
  // Dressed stone coping lintel crowning the headrace intake.
  paint.wood.add(
    boxOf(chuteW + 0.68, 0.1, 0.84).shifted(0, chuteY + 0.4, pierZ),
    R.bone,
    -0.02,
  );
}

/** Elevated timber flume chute feeding an overshot wheel from a grounded stone headrace pier. */
function buildLaunder(w: WheelFrame, isDry: boolean): void {
  const { paint, draw, radius, width, axleY, decay } = w;
  const chuteY = axleY + radius + 0.26;
  const chuteW = width * 0.74;
  const zFrom = -radius * 1.45;
  const zTo = -radius * 0.18;
  const zMid = (zFrom + zTo) * 0.5;
  const zLen = zTo - zFrom;
  buildHeadracePier(w, chuteY, chuteW, zFrom);
  paint.built.box([0, chuteY, zMid], [chuteW, 0.07, zLen], R.timber, -0.06);
  const trestleZ = lerp(zFrom, zTo, 0.48);
  for (const side of [-1, 1]) {
    paint.built.box(
      [side * (chuteW * 0.5), chuteY + 0.14, zMid],
      [0.06, 0.26, zLen],
      R.timber,
      -0.03,
    );
    paint.built.bar(
      [side * (chuteW * 0.45), -1.2, trestleZ],
      [side * (chuteW * 0.45), chuteY, trestleZ],
      [0.11, 0.11],
      R.timber,
      -0.08,
    );
  }
  paint.built.bar(
    [-chuteW * 0.48, chuteY - 0.08, trestleZ],
    [chuteW * 0.48, chuteY - 0.08, trestleZ],
    [0.1, 0.1],
    R.timber,
    -0.06,
  );
  if (isDry) return;
  const flumeWater = gridOf(
    (u, v) => [
      lerp(-chuteW * 0.44, chuteW * 0.44, u),
      chuteY + 0.12 + 0.012 * Math.sin(v * 12),
      lerp(zTo, zFrom, v),
    ],
    3,
    6,
  );
  paint.washes.push({
    mesh: flumeWater,
    row: R.water,
    shift: 0.08,
    patch: 0.7,
    rough: 0.08,
  });
  const streamCount = Math.round(lerp(42, 12, decay));
  for (let i = 0; i < streamCount; i++) {
    const k = draw();
    const y = lerp(chuteY + 0.02, axleY + radius * 0.15, k * k);
    const z = lerp(zTo, zTo + 0.52, k);
    paint.bags.bloom.add({
      p: [wobble(draw, chuteW * 0.65), y, z],
      n: [0, 0.3, 1],
      dir: [wobble(draw, 0.15), -1, 0.35],
      w: lerp(0.1, 0.22, draw()),
      h: lerp(0.02, 0.045, draw()),
      mark: MARK.streak,
      row: draw() < 0.7 ? R.foam : R.water,
      tone: 0.1 + 0.1 * draw(),
      face: 0.55,
      seed: draw(),
    });
  }
}

/** Selects moving or static solid buckets for the wheel depending on flow state (`age <= 2`). */
function wheelTargets(
  paint: Paint,
  draw: Draw,
  age: Age,
  radius: number,
  axleY: number,
  cant: Matrix4,
  style: "overshot" | "undershot",
): Pick<WheelFrame, "wheelWood" | "wheelBuilt" | "isSpinning"> {
  if (age > 2) {
    return {
      wheelWood: paint.wood,
      wheelBuilt: paint.built,
      isSpinning: false,
    };
  }
  // Overshot water falls over the top toward +Z (positive spin about +X); undershot pushes the bottom toward +Z (positive spin about -X).
  const speedScale = clamp(1.65 / radius, 0.72, 1.25);
  const baseSpeed = ([0.72, 0.58, 0.36, 0, 0] as const)[age];
  const rotor = paint.moving({
    kind: "spin",
    pivot: [0, axleY, 0],
    axis: wayIn(cant, style === "overshot" ? 1 : -1, 0, 0),
    speed: baseSpeed * speedScale * lerp(0.92, 1.08, draw()),
    phase: draw() * TAU,
  });
  return {
    wheelWood: rotor.wood,
    wheelBuilt: rotor.built,
    isSpinning: true,
  };
}

/** Builds a wooden waterwheel sub-part with iron axle hub and brook apron. */
export function waterwheel(asked: WaterwheelAsked, parts: Parts): Form {
  const {
    age,
    seed,
    radius = 1.65,
    width = 0.78,
    spokes = 8,
    buckets = 16,
    hasTrough = true,
    style = "overshot",
  } = asked;
  const draw = drawsFrom(seed * 97 + 13);
  const paint = new Paint(parts);
  const decay = DECAY[age];
  const axleY = radius * 0.96 + 0.18;
  const cantAngle = decay * wobble(draw, 0.12);
  const cant = new Matrix4()
    .makeTranslation(0, axleY, 0)
    .multiply(new Matrix4().makeRotationZ(cantAngle));
  const spin = draw() * TAU;
  const frame: WheelFrame = {
    paint,
    ...wheelTargets(paint, draw, age, radius, axleY, cant, style),
    draw,
    radius,
    width,
    axleY,
    decay,
    age,
    cant,
  };
  buildHub(frame);
  buildRimAndSpokes(frame, spokes, spin);
  buildBuckets(frame, buckets, spin);
  buildBearings(frame);
  if (hasTrough) buildTrough(frame, style === "overshot");
  const solids: Block[] = [
    {
      at: [0, axleY * 0.5, 0],
      half: [width * 0.65 + 0.4, axleY * 0.55 + radius * 0.5, radius * 1.15],
      turn: 0,
    },
  ];
  const size = measureForm([paint]);
  return {
    paints: [paint],
    ...size,
    sink: 1.2,
    solids,
    lamps: [],
    front: { at: [0, 0, size.radius + 1.2], turn: 0 },
  };
}
