// Sunflower patch and scarecrow: tall radiant yellow sunflower heads, tidy
// purple lavender rows, and a straw-hat burlap wooden scarecrow.

import { type Stream, TAU, type Vec3, drawsFrom, lerp } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { boxOf, cylinderOf, sphereOf, turnedOf } from "../bodies.ts";
import type { Age, Form, Post, Weight } from "../form.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import { Paint, type Parts, TINT } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { tubeOf } from "../tube.ts";
import { Matrix4 } from "../three.ts";
import {
  DECAY,
  WEIGHT_SCALE,
  dressFoot,
  finishFixture,
  mossCushion,
  roughBlock,
} from "../wayfinding/shared.ts";

export interface SunflowerScarecrowAsked {
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
}

/** Shared purple lavender tuft part (28 marks <= 64). */
function lavenderBush(marks: Marks, draw: Draw): void {
  for (let i = 0; i < 12; i++) {
    const a = draw() * TAU;
    const d = Math.sqrt(draw()) * 0.36;
    marks.add({
      p: [Math.cos(a) * d, 0.14 + draw() * 0.12, Math.sin(a) * d],
      n: normalized([Math.cos(a) * 0.4, 0.88, Math.sin(a) * 0.4]),
      dir: [Math.cos(a) * 0.45, 1, Math.sin(a) * 0.45],
      w: 0.22,
      h: 0.042,
      mark: MARK.blade,
      row: R.blue,
      tone: -0.06 + wobble(draw, 0.08),
      face: 0.55,
      flex: 0.01,
      seed: draw(),
    });
  }
  for (let i = 0; i < 16; i++) {
    const a = draw() * TAU;
    const d = Math.sqrt(draw()) * 0.32;
    const h = lerp(0.32, 0.52, draw());
    marks.add({
      p: [Math.cos(a) * d, h, Math.sin(a) * d],
      n: SUNUP,
      dir: [Math.cos(a) * 0.22, 1, Math.sin(a) * 0.22],
      w: lerp(0.12, 0.19, draw()),
      h: lerp(0.036, 0.056, draw()),
      mark: MARK.dots,
      row: TINT,
      tone: 0.04 + wobble(draw, 0.09),
      face: 0.78,
      lift: 0.012,
      flex: 0.016,
      seed: draw(),
    });
  }
}

/** Wooden cross-post scarecrow with patched tunic coat, straw cuffs, and wide straw hat. */
function buildScarecrow(
  paint: Paint,
  draw: Draw,
  scale: number,
  age: Age,
  decay: number,
): Post {
  const h = 1.92 * scale;
  const pose = new Matrix4()
    .makeTranslation(0, 0, -0.1 * scale)
    .multiply(new Matrix4().makeRotationZ(decay * 0.34 + wobble(draw, 0.06)))
    .multiply(new Matrix4().makeRotationX(decay * 0.14));
  // Central stake and outstretched crossbar arms.
  paint.built.bar(
    [0, -0.22, 0],
    [0, h, 0],
    [0.09, 0.09],
    R.timber,
    -0.06,
    pose,
  );
  const armY = h * 0.72;
  paint.built.bar(
    [-0.68 * scale, armY, 0],
    [0.68 * scale, armY, 0],
    [0.075, 0.075],
    R.timber,
    -0.04,
    pose,
  );
  // Stuffed blue/ochre linen tunic coat with rope waist tie & rustic patch pocket.
  const coatRow = age >= 4 ? R.earth : R.sky;
  paint.wood.add(
    cylinderOf(0.22 * scale, 0.28 * scale, 0.68 * scale, 10).shifted(
      0,
      armY - 0.32 * scale,
      0,
    ),
    coatRow,
    -0.02 - decay * 0.08,
    pose,
  );
  paint.wood.add(
    cylinderOf(0.265 * scale, 0.265 * scale, 0.055 * scale, 10).shifted(
      0,
      armY - 0.48 * scale,
      0,
    ),
    R.straw,
    0.02,
    pose,
  );
  paint.wood.add(
    boxOf(0.16 * scale, 0.16 * scale, 0.04).shifted(
      0.09 * scale,
      armY - 0.36 * scale,
      0.24 * scale,
    ),
    R.coral,
    0.02,
    pose,
  );
  // Rustic red bandana collar around the neck.
  paint.wood.add(
    cylinderOf(0.16 * scale, 0.23 * scale, 0.09 * scale, 10).shifted(
      0,
      armY + 0.05 * scale,
      0,
    ),
    age >= 4 ? R.earth : R.poppy,
    0.02,
    pose,
  );
  // Outstretched tunic sleeves + bursting straw tufts at wrists.
  for (const side of [-1, 1]) {
    paint.wood.add(
      cylinderOf(0.08 * scale, 0.095 * scale, 0.44 * scale, 8)
        .turnedZ(Math.PI / 2)
        .shifted(side * 0.4 * scale, armY - 0.02, 0),
      coatRow,
      -0.04,
      pose,
    );
    paint.wood.add(
      cylinderOf(0.04 * scale, 0.08 * scale, 0.16 * scale, 6)
        .turnedZ((-side * Math.PI) / 2)
        .shifted(side * 0.66 * scale, armY - 0.02, 0),
      R.straw,
      0.06,
      pose,
    );
  }
  // Burlap sack head + wide-brimmed woven straw hat (hat fallen beside post at age 4).
  paint.wood.add(
    sphereOf(0.18 * scale, 10, 8).shifted(0, h - 0.1 * scale, 0),
    R.cream,
    -0.04,
    pose,
  );
  const hatOutline: readonly (readonly [number, number])[] = [
    [0.44 * scale, 0],
    [0.24 * scale, 0.06 * scale],
    [0.2 * scale, 0.24 * scale],
    [0.14 * scale, 0.28 * scale],
    [0.01, 0.3 * scale],
  ];
  const hatPose =
    age >= 4
      ? new Matrix4()
          .makeTranslation(0.54 * scale, 0.04, 0.38 * scale)
          .multiply(new Matrix4().makeRotationZ(0.32))
      : pose
          .clone()
          .multiply(new Matrix4().makeTranslation(0, h + 0.02 * scale, 0))
          .multiply(new Matrix4().makeRotationZ(wobble(draw, 0.18)));
  paint.wood.add(
    turnedOf(hatOutline, 14),
    R.thatch,
    0.05 - decay * 0.08,
    hatPose,
  );
  paint.wood.add(
    cylinderOf(0.21 * scale, 0.22 * scale, 0.055 * scale, 12).shifted(
      0,
      0.08 * scale,
      0,
    ),
    R.coral,
    0.04,
    hatPose,
  );
  return { at: [0, 0, -0.1 * scale], radius: 0.28 * scale, height: h };
}

/** One tall arching sunflower stalk with broad heart leaves and golden radiating flower head. */
function buildSunflower(
  paint: Paint,
  draw: Draw,
  x: number,
  z: number,
  h: number,
  age: Age,
  decay: number,
  idx: number,
): void {
  const leanX = wobble(draw, 0.18) + decay * 0.16;
  const leanZ = 0.14 + wobble(draw, 0.14);
  const pts: Vec3[] = [
    [x, -0.05, z],
    [x + leanX * 0.4, h * 0.55, z + leanZ * 0.4],
    [x + leanX, h - decay * 0.28, z + leanZ],
  ];
  const stalkRow = age >= 4 ? R.straw : R.lawn;
  paint.wood.add(
    tubeOf(pts, (t) => lerp(0.032, 0.018, t), {
      sides: 6,
      uneven: 0.1,
      seed: idx + 5,
    }),
    stalkRow,
    -0.06,
  );
  // Broad heart-shaped leaves along the stalk.
  for (let l = 0; l < 3; l++) {
    const t = lerp(0.3, 0.72, l / 2);
    const a = l * 2.3 + idx;
    paint.bags.leaves.add({
      p: [
        x + leanX * t + Math.cos(a) * 0.12,
        h * t,
        z + leanZ * t + Math.sin(a) * 0.12,
      ],
      n: normalized([Math.cos(a) * 0.5, 0.8, Math.sin(a) * 0.5]),
      dir: [Math.cos(a), -0.3, Math.sin(a)],
      w: 0.17,
      h: 0.15,
      mark: MARK.lobed,
      row: age >= 4 ? R.rust : R.leaf,
      tone: -0.04 + wobble(draw, 0.08),
      face: 0.45,
      flex: 0.015,
      seed: draw(),
    });
  }
  // Radiant sunflower head: dark seed disc + radiating ring of golden yellow petals.
  const head = pts[2] as Vec3;
  const droop = age >= 3 ? 0.85 : 0.25;
  const discR = lerp(0.11, 0.15, draw());
  const headPose = new Matrix4()
    .makeTranslation(...head)
    .multiply(new Matrix4().makeRotationX(droop))
    .multiply(new Matrix4().makeRotationY(wobble(draw, 0.4)));
  paint.wood.add(
    cylinderOf(discR, discR * 0.82, 0.045, 10).turnedX(Math.PI / 2),
    R.dark,
    -0.06,
    headPose,
  );
  const petals = age >= 4 ? 5 : 14;
  for (let p = 0; p < petals; p++) {
    const a = (p / petals) * TAU + wobble(draw, 0.12);
    const px = head[0] + Math.cos(a) * (discR * 1.38);
    const py = head[1] + Math.sin(a) * (discR * 1.38) * Math.cos(droop);
    const pz = head[2] + 0.04 - Math.sin(a) * (discR * 1.38) * Math.sin(droop);
    const petalRow = p % 2 === 0 ? R.sun : R.gold;
    paint.bags.bloom.add({
      p: [px, py, pz],
      n: SUNUP,
      dir: [Math.cos(a), Math.sin(a) * Math.cos(droop), 0.2],
      w: lerp(0.1, 0.14, draw()),
      h: lerp(0.042, 0.058, draw()),
      mark: MARK.petal,
      row: age >= 4 ? R.rust : petalRow,
      tone: 0.06 + wobble(draw, 0.08),
      face: 0.72,
      lift: 0.015,
      flex: 0.018,
      seed: draw(),
    });
  }
}

/** One dressed fieldstone course wrapping all four retaining faces of a terraced bed. */
function buildTerraceCourse(
  paint: Paint,
  draw: Draw,
  outerW: number,
  outerD: number,
  courseY: number,
): void {
  const stepX = Math.max(3, Math.round(outerW / 0.56));
  const stepZ = Math.max(2, Math.round(outerD / 0.56));
  const segW = outerW / stepX;
  const segD = outerD / stepZ;
  for (const sz of [-1, 1]) {
    for (let i = 0; i < stepX; i++) {
      const bx = -outerW * 0.5 + (i + 0.5) * segW;
      const pose = new Matrix4().makeTranslation(
        bx,
        courseY,
        sz * (outerD * 0.5 - 0.04),
      );
      roughBlock(
        paint,
        draw,
        pose,
        [segW * 0.96, 0.28, 0.22],
        draw() < 0.72 ? R.stone : R.earth,
        -0.06 + wobble(draw, 0.08),
        0.035,
        0.06,
      );
    }
  }
  for (const sx of [-1, 1]) {
    for (let i = 0; i < stepZ; i++) {
      const bz = -outerD * 0.5 + (i + 0.5) * segD;
      const pose = new Matrix4().makeTranslation(
        sx * (outerW * 0.5 - 0.04),
        courseY,
        bz,
      );
      roughBlock(
        paint,
        draw,
        pose,
        [0.22, 0.28, segD * 0.96],
        draw() < 0.72 ? R.stone : R.earth,
        -0.06 + wobble(draw, 0.08),
        0.035,
        0.06,
      );
    }
  }
}

/** Coursed dry-stone retaining terrace plinth extending to `y = -1.15` with beveled coping and cut front steps so sloped beds never hover. */
function buildTerracePlinth(
  paint: Paint,
  draw: Draw,
  bedW: number,
  bedD: number,
  age: Age,
  decay: number,
): void {
  const outerW = bedW + 0.16;
  const outerD = bedD + 0.16;
  // Solid sub-grade retaining masonry core down to y = -1.15 m.
  paint.built.box([0, -0.53, 0], [outerW, 1.24, outerD], R.stone, -0.18);
  for (const courseY of [-0.48, -0.18]) {
    buildTerraceCourse(paint, draw, outerW, outerD, courseY);
  }
  // Cut-stone entry steps on the +Z front edge descending cleanly into the slope.
  const frontSteps: readonly (readonly [number, number, number, number])[] = [
    [-0.04, outerD * 0.5 + 0.2, bedW * 0.44, 0.24],
    [-0.24, outerD * 0.5 + 0.46, bedW * 0.48, 0.34],
  ];
  for (const [stepIdx, [sy, sz, sw, sh]] of frontSteps.entries()) {
    const pose = new Matrix4().makeTranslation(wobble(draw, 0.03), sy, sz);
    roughBlock(
      paint,
      draw,
      pose,
      [sw, sh, 0.34],
      stepIdx === 0 ? R.bone : R.stone,
      0.02 - decay * 0.05,
      0.03,
      0.08,
    );
  }
  // Moss cushions nestled along the stone terrace joints.
  const mossCount = 3 + age * 2;
  for (let i = 0; i < mossCount; i++) {
    const a = draw() * TAU;
    const mx = Math.cos(a) * (outerW * 0.48);
    const mz = Math.sin(a) * (outerD * 0.48);
    paint.part("fixture/moss-cushion", i % 6, mossCushion, {
      bag: "leaves",
      p: [mx, 0.02 + wobble(draw, 0.08), mz],
      turn: draw() * TAU,
      size: lerp(0.16, 0.28, draw()),
      full: lerp(0.55, 1, decay),
      row: R.moss,
      tone: -0.06,
    });
  }
}

/** Builds a sunflower patch with purple lavender rows and a straw-hat scarecrow on a level stone-terraced bed. */
export function sunflowerScarecrow(
  asked: SunflowerScarecrowAsked,
  parts: Parts,
): Form {
  const { weight, age, rand } = asked;
  const seed = Math.floor(rand.fork("sunflower-scarecrow").next() * 1e6);
  const draw = drawsFrom(seed * 233 + 73);
  const paint = new Paint(parts);
  const decay = DECAY[age];
  const scale = WEIGHT_SCALE[weight];
  const bedW = 2.35 * scale;
  const bedD = 1.75 * scale;
  buildTerracePlinth(paint, draw, bedW, bedD, age, decay);
  // Rustic timber-framed earth bed seated level atop the stone retaining terrace.
  paint.built.box([0, 0.05, 0], [bedW, 0.14, bedD], R.soil, -0.14);
  for (const sz of [-1, 1]) {
    paint.built.bar(
      [-bedW * 0.51, 0.1, sz * bedD * 0.5],
      [bedW * 0.51, 0.1, sz * bedD * 0.5],
      [0.075, 0.11],
      R.timber,
      -0.05,
    );
  }
  for (const sx of [-1, 1]) {
    paint.built.bar(
      [sx * bedW * 0.5, 0.1, -bedD * 0.5],
      [sx * bedW * 0.5, 0.1, bedD * 0.5],
      [0.075, 0.11],
      R.timber,
      -0.05,
    );
  }
  const scareSolid = buildScarecrow(paint, draw, scale, age, decay);
  // Tall golden sunflowers clustered behind and flanking the scarecrow.
  const flowerCount = 5 + weight * 2;
  for (let i = 0; i < flowerCount; i++) {
    const fx =
      lerp(-bedW * 0.44, bedW * 0.44, (i + 0.5) / flowerCount) +
      wobble(draw, 0.18);
    const fz = lerp(-bedD * 0.42, 0.08, draw());
    if (Math.hypot(fx, fz + 0.1 * scale) < 0.34) continue;
    buildSunflower(
      paint,
      draw,
      fx,
      fz,
      lerp(1.35, 2.05, draw()) * scale,
      age,
      decay,
      i,
    );
  }
  // Tidy parallel rows of fragrant purple lavender framing the front edge.
  const lavCount = 4 + weight * 2;
  for (let i = 0; i < lavCount; i++) {
    const lx = lerp(-bedW * 0.42, bedW * 0.42, i / Math.max(1, lavCount - 1));
    const lz = bedD * 0.32 + wobble(draw, 0.12);
    paint.part("fixture/lavender-bush", i % 6, lavenderBush, {
      bag: "bloom",
      p: [lx, 0.04, lz],
      turn: draw() * TAU,
      size: lerp(0.55, 0.78, draw()) * scale,
      full: lerp(1, 0.45, decay),
      row: age >= 4 ? R.earth : R.violet,
      tone: wobble(draw, 0.06),
    });
  }
  dressFoot(paint, draw, Math.max(bedW, bedD) * 0.58, age, 6 + weight * 2);
  return finishFixture(paint, weight, [scareSolid], {
    sink: 1.15,
    frontPad: 1.2,
  });
}
