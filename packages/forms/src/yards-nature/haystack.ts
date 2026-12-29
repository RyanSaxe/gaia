// Haystack and handcart: tall golden thatched rural hayrick bound with rope
// ties beside a two-wheeled spoked wooden farm handcart.

import {
  type Stream,
  TAU,
  type Vec3,
  clamp,
  drawsFrom,
  lerp,
  oneOf,
} from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { cylinderOf, torusOf, turnedOf } from "../bodies.ts";
import type { Age, Block, Form, Post, Weight } from "../form.ts";
import { R } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import { Paint, type Parts, TINT } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { Matrix4, Vector3 } from "../three.ts";
import {
  DECAY,
  WEIGHT_SCALE,
  dressFoot,
  finishFixture,
  roughBlock,
} from "../wayfinding/shared.ts";

export interface HaystackAsked {
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
}

/** Shared golden straw/thatch sheaf part (32 marks <= 64). */
function strawSheaf(marks: Marks, draw: Draw): void {
  for (let i = 0; i < 32; i++) {
    const a = draw() * TAU;
    const y = wobble(draw, 0.72);
    const r = lerp(0.18, 0.56, draw());
    marks.add({
      p: [Math.cos(a) * r, y, Math.sin(a) * r],
      n: normalized([Math.cos(a), 0.35, Math.sin(a)]),
      dir: [
        Math.cos(a) * 0.25 + wobble(draw, 0.2),
        -0.92,
        Math.sin(a) * 0.25 + wobble(draw, 0.2),
      ],
      w: lerp(0.22, 0.44, draw()),
      h: lerp(0.032, 0.062, draw()),
      mark: oneOf([MARK.streak, MARK.blade, MARK.ragged], draw),
      row: TINT,
      tone: wobble(draw, 0.14),
      ao: 0.8 + 0.2 * draw(),
      face: 0.35,
      lift: 0.015,
      seed: draw(),
    });
  }
}

/** Weighted stone eaves-bobs tied by taut rope lines down from the rick crown (matching rick tilt). */
function addRickRopesAndBobs(
  paint: Paint,
  draw: Draw,
  pose: Matrix4,
  radius: number,
  h: number,
): void {
  // Horizontal rope collar cinching the bulging shoulder.
  paint.wood.add(
    torusOf(radius * 0.99, 0.015, 5, 16)
      .turnedX(Math.PI / 2)
      .shifted(0, h * 0.6, 0),
    R.straw,
    -0.08,
    pose,
  );
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.3;
    const [ca, sa] = [Math.cos(a), Math.sin(a)];
    const crownPt: Vec3 = [ca * radius * 0.24, h * 0.94, sa * radius * 0.24];
    const eavePt: Vec3 = [ca * radius * 0.99, h * 0.6, sa * radius * 0.99];
    const bobPt: Vec3 = [ca * radius * 1.05, h * 0.45, sa * radius * 1.05];
    paint.wood.bar(crownPt, eavePt, [0.022, 0.022], R.straw, -0.09, pose);
    paint.wood.bar(eavePt, bobPt, [0.02, 0.02], R.straw, -0.09, pose);
    const stonePose = pose
      .clone()
      .multiply(new Matrix4().makeTranslation(...bobPt));
    roughBlock(
      paint,
      draw,
      stonePose,
      [0.13, 0.11, 0.12],
      R.stone,
      -0.06,
      0.05,
      0.1,
    );
  }
}

/** Tall rounded-base, bulging-shoulder, steeply peaked rural hayrick. */
function buildHayrick(
  paint: Paint,
  draw: Draw,
  at: Vec3,
  radius: number,
  height: number,
  age: Age,
  decay: number,
): Post {
  const slump = lerp(1, 0.76, decay);
  const h = height * slump;
  const outline: readonly (readonly [number, number])[] = [
    [radius * 0.82, -0.06],
    [radius * 0.94, h * 0.22],
    [radius * 1.05, h * 0.46],
    [radius * 0.96, h * 0.6],
    [radius * 0.64, h * 0.78],
    [radius * 0.26, h * 0.93],
    [0.02, h],
  ];
  const pose = new Matrix4()
    .makeTranslation(...at)
    .multiply(new Matrix4().makeRotationZ(decay * wobble(draw, 0.18)));
  const baseRow = age >= 4 ? R.earth : R.thatch;
  paint.wood.add(turnedOf(outline, 14), baseRow, -0.04 - decay * 0.08, pose);
  // Dense layered painterly straw sheaves wrapping the tilted body and eaves.
  const rings = 4;
  for (let tier = 0; tier < rings; tier++) {
    const t = lerp(0.14, 0.84, tier / (rings - 1));
    const ringR =
      radius *
      (t < 0.55
        ? lerp(0.86, 1.04, t / 0.55)
        : lerp(1.0, 0.26, (t - 0.55) / 0.45));
    const count = Math.max(5, Math.round((TAU * ringR) / 0.52));
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + tier * 0.5;
      const row = resolveStrawRow(age, draw);
      const p = new Vector3(
        Math.cos(a) * ringR * 0.92,
        t * h,
        Math.sin(a) * ringR * 0.92,
      )
        .applyMatrix4(pose)
        .toArray();
      paint.part("fixture/straw-sheaf", (i + tier) % 6, strawSheaf, {
        bag: "leaves",
        p,
        turn: a,
        size: lerp(0.36, 0.54, draw()) * (radius / 1.0),
        full: lerp(1, 0.62, decay),
        row,
        tone: (t > 0.55 ? 0.06 : -0.05) + wobble(draw, 0.08),
      });
    }
  }
  // Weighted stone eaves-bobs tied by taut ropes around the bulging shoulder at age 0..3.
  if (age <= 3) addRickRopesAndBobs(paint, draw, pose, radius, h);
  return { at, radius: radius * 0.95, height: h };
}

function resolveStrawRow(age: Age, draw: Draw): number {
  if (age >= 4) return draw() < 0.5 ? R.earth : R.thatch;
  if (draw() < 0.45) return R.straw;
  return draw() < 0.65 ? R.gold : R.thatch;
}

/** One iron-rimmed spoked wooden cartwheel. */
function addSpokedWheel(
  paint: Paint,
  pose: Matrix4,
  r: number,
  spokes: number,
  age: Age,
  draw: Draw,
): void {
  paint.wood.add(
    torusOf(r, 0.032, 6, 16).turnedY(Math.PI / 2),
    R.timber,
    -0.05,
    pose,
  );
  paint.wood.add(
    torusOf(r + 0.025, 0.012, 5, 16).turnedY(Math.PI / 2),
    R.dark,
    0.08,
    pose,
  );
  paint.wood.add(
    cylinderOf(0.065, 0.065, 0.14, 8).turnedZ(Math.PI / 2),
    R.timber,
    -0.08,
    pose,
  );
  for (let i = 0; i < spokes; i++) {
    if (age >= 4 && draw() < 0.25) continue;
    const a = (i / spokes) * TAU;
    paint.built.bar(
      [0, 0, 0],
      [0, Math.sin(a) * r, Math.cos(a) * r],
      [0.028, 0.028],
      R.timber,
      0.02,
      pose,
    );
  }
}

/** Two-wheeled spoked wooden handcart with slatted rails, pulling shafts, and loose hay load. */
function buildHandcart(
  paint: Paint,
  draw: Draw,
  at: Vec3,
  scale: number,
  age: Age,
): Block {
  const wheelR = 0.42 * scale;
  const bedW = 0.82 * scale;
  const bedL = 1.24 * scale;
  // Level axle on both wheels (zero roll) and pitch forward so front shaft tips rest cleanly on the ground.
  const shaftTipZ = bedL * 0.95;
  const pitchX = Math.asin(clamp((wheelR + 0.03) / shaftTipZ, 0.2, 0.55));
  const cartPose = new Matrix4()
    .makeTranslation(at[0], wheelR + 0.01, at[2])
    .multiply(new Matrix4().makeRotationY(-0.55))
    .multiply(new Matrix4().makeRotationX(pitchX));
  // Axle and twin spoked wheels.
  paint.built.bar(
    [-bedW * 0.62, 0, 0],
    [bedW * 0.62, 0, 0],
    [0.06, 0.06],
    R.timber,
    -0.08,
    cartPose,
  );
  for (const side of [-1, 1]) {
    const wPose = cartPose
      .clone()
      .multiply(new Matrix4().makeTranslation(side * (bedW * 0.56), 0, 0));
    addSpokedWheel(paint, wPose, wheelR, 8, age, draw);
  }
  // Slatted bed deck + side ladder rails + front pulling shafts.
  paint.built.box([0, 0.06, 0], [bedW, 0.05, bedL], R.timber, -0.04, {
    pose: cartPose,
  });
  for (const side of [-1, 1]) {
    const sx = side * (bedW * 0.48);
    paint.built.bar(
      [sx, 0.06, -bedL * 0.48],
      [sx, 0.06, bedL * 0.95],
      [0.055, 0.055],
      R.timber,
      -0.02,
      cartPose,
    );
    paint.built.bar(
      [sx, 0.42 * scale, -bedL * 0.48],
      [sx, 0.42 * scale, bedL * 0.48],
      [0.045, 0.045],
      R.timber,
      0.02,
      cartPose,
    );
    for (let p = 0; p < 4; p++) {
      const pz = lerp(-bedL * 0.44, bedL * 0.44, p / 3);
      paint.built.bar(
        [sx, 0.06, pz],
        [sx, 0.42 * scale, pz],
        [0.036, 0.036],
        R.timber,
        -0.03,
        cartPose,
      );
    }
  }
  paint.built.box(
    [0, 0.24 * scale, -bedL * 0.48],
    [bedW, 0.34 * scale, 0.045],
    R.timber,
    -0.02,
    { pose: cartPose },
  );
  // Loose golden hay mound resting cleanly inside the pitched cart bed at age 0..2.
  if (age <= 2) {
    for (let i = 0; i < 4; i++) {
      const p = new Vector3(
        wobble(draw, bedW * 0.42),
        0.22 * scale,
        wobble(draw, bedL * 0.44),
      )
        .applyMatrix4(cartPose)
        .toArray();
      paint.part("fixture/straw-sheaf", i % 6, strawSheaf, {
        bag: "leaves",
        p,
        turn: draw() * TAU,
        size: 0.34 * scale,
        full: lerp(1, 0.5, age / 2),
        row: i % 2 === 0 ? R.gold : R.straw,
        tone: 0.04,
      });
    }
  }
  // Loose scattered straw blades around the foot.
  for (let i = 0; i < 16; i++) {
    paint.bags.leaves.add({
      p: [wobble(draw, 2.2 * scale), 0.03, wobble(draw, 1.8 * scale)],
      n: UP,
      dir: [Math.cos(draw() * TAU), 0.05, Math.sin(draw() * TAU)],
      w: lerp(0.12, 0.24, draw()),
      h: 0.022,
      mark: MARK.streak,
      row: age >= 4 ? R.earth : R.straw,
      tone: wobble(draw, 0.1),
      face: 0,
      seed: draw(),
    });
  }
  return {
    at: [at[0], 0.45 * scale, at[2]],
    half: [0.55 * scale, 0.45 * scale, 0.78 * scale],
    turn: -0.55,
  };
}

/** Builds a tall golden thatched haystack beside a spoked wooden handcart. */
export function haystack(asked: HaystackAsked, parts: Parts): Form {
  const { weight, age, rand } = asked;
  const seed = Math.floor(rand.fork("haystack").next() * 1e6);
  const draw = drawsFrom(seed * 163 + 47);
  const paint = new Paint(parts);
  const decay = DECAY[age];
  const scale = WEIGHT_SCALE[weight];
  const rickR = 1.05 * scale;
  const rickH = 2.45 * scale;
  const rickSolid = buildHayrick(
    paint,
    draw,
    [-0.46 * scale, 0, -0.22 * scale],
    rickR,
    rickH,
    age,
    decay,
  );
  const cartSolid = buildHandcart(
    paint,
    draw,
    [1.05 * scale, 0, 0.42 * scale],
    scale,
    age,
  );
  dressFoot(paint, draw, 1.65 * scale, age, 6 + weight * 2, R.poppy);
  return finishFixture(paint, weight, [rickSolid, cartSolid], {
    sink: 0.05,
    drape: 0.45,
    frontPad: 1.3,
  });
}
