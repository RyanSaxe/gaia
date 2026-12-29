// Curated organic Ghibli garden border ensembles: replaces cookie-cutter
// floating wooden boxes and identical scarecrows with 5 deeply grounded,
// seed-driven cottage garden borders (curved dry-stone kerbs, woven willow
// wattle hurdles, orchard bench & birch woodpile nook, stepped stone herb
// terrace, and varied country sunflower patches).

import {
  type Stream,
  TAU,
  type Vec3,
  clamp,
  drawsFrom,
  lerp,
  oneOf,
} from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { cylinderOf, sphereOf, turnedOf } from "../bodies.ts";
import type { Age, Form, Post, Weight } from "../form.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import { Paint, type Parts, TINT } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { Matrix4, Vector3 } from "../three.ts";
import { tubeOf } from "../tube.ts";
import {
  DECAY,
  WEIGHT_SCALE,
  dressFoot,
  finishFixture,
  flowerTuft,
  leafSpray,
  mossCushion,
  roughBlock,
} from "../wayfinding/shared.ts";

export interface SunflowerScarecrowAsked {
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
}

type BorderArchetype =
  | "stone-hollyhock"
  | "wattle-herb"
  | "bench-woodpile"
  | "stepped-terrace"
  | "country-scarecrow";

const ARCHETYPES: readonly BorderArchetype[] = [
  "stone-hollyhock",
  "wattle-herb",
  "bench-woodpile",
  "stepped-terrace",
  "country-scarecrow",
];

interface PatchCtx {
  readonly paint: Paint;
  readonly draw: Draw;
  readonly weight: Weight;
  readonly age: Age;
  readonly decay: number;
  readonly scale: number;
  readonly solids: Post[];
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

/** Shared tall cottage hollyhock/foxglove spire tuft (24 marks <= 64). */
function hollyhockSpire(marks: Marks, draw: Draw): void {
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + wobble(draw, 0.3);
    marks.add({
      p: [Math.cos(a) * 0.18, 0.18 + draw() * 0.2, Math.sin(a) * 0.18],
      n: normalized([Math.cos(a) * 0.5, 0.85, Math.sin(a) * 0.5]),
      dir: [Math.cos(a), 0.3, Math.sin(a)],
      w: 0.18,
      h: 0.14,
      mark: MARK.lobed,
      row: R.leaf,
      tone: -0.06 + wobble(draw, 0.08),
      face: 0.5,
      flex: 0.012,
      seed: draw(),
    });
  }
  for (let i = 0; i < 16; i++) {
    const f = i / 15;
    const a = i * 2.1 + wobble(draw, 0.3);
    const r = lerp(0.11, 0.04, f);
    marks.add({
      p: [Math.cos(a) * r, 0.35 + f * 0.95, Math.sin(a) * r],
      n: SUNUP,
      dir: [Math.cos(a) * 0.5, 0.8, Math.sin(a) * 0.5],
      w: lerp(0.12, 0.07, f),
      h: lerp(0.1, 0.06, f),
      mark: MARK.petal,
      row: TINT,
      tone: lerp(-0.04, 0.1, f) + wobble(draw, 0.06),
      face: 0.82,
      lift: 0.014,
      flex: 0.018 * f,
      seed: draw(),
    });
  }
}

/** Sub-grade coursed dry-stone retaining skirt extending to `y = -1.2 m` with cut-stone front steps so sloped borders never hover. */
function addRetainingTerraceSkirt(
  ctx: PatchCtx,
  rx: number,
  rz: number,
  stoneRow: number,
  options: { readonly withFrontSteps?: boolean } = {},
): void {
  const { paint, draw, age, decay } = ctx;
  // Solid sub-grade retaining masonry core extending down to y = -1.22 m.
  paint.wood.add(
    cylinderOf(rx * 0.99, rx * 1.06, 1.24, 14)
      .scaled(1, 1, rz / rx)
      .shifted(0, -0.6, 0),
    R.stone,
    -0.18,
  );
  // Lower dressed fieldstone retaining course exposed cleanly on downhill slopes.
  const stones = Math.max(10, Math.round((rx + rz) * 5.2));
  for (let i = 0; i < stones; i++) {
    const a = ((i + 0.5) / stones) * TAU + wobble(draw, 0.06);
    const pose = new Matrix4()
      .makeTranslation(
        Math.cos(a) * rx * 1.01,
        -0.46 + wobble(draw, 0.02),
        Math.sin(a) * rz * 1.01,
      )
      .multiply(new Matrix4().makeRotationY(-a + wobble(draw, 0.12)));
    roughBlock(
      paint,
      draw,
      pose,
      [lerp(0.22, 0.28, draw()), 0.36, lerp(0.36, 0.52, draw())],
      draw() < 0.72 ? stoneRow : R.earth,
      -0.08 + wobble(draw, 0.08),
      0.035,
      0.06,
    );
  }
  if (options.withFrontSteps) {
    const frontSteps: readonly (readonly [number, number, number, number])[] = [
      [-0.06, rz + 0.16, rx * 0.62, 0.26],
      [-0.28, rz + 0.42, rx * 0.68, 0.38],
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
  }
  // Moss cushions nestled along the curved stone terrace joints.
  const mossCount = 2 + age;
  for (let i = 0; i < mossCount; i++) {
    const a = draw() * TAU;
    paint.part("fixture/moss-cushion", i % 6, mossCushion, {
      bag: "leaves",
      p: [
        Math.cos(a) * rx * 0.98,
        0.02 + wobble(draw, 0.06),
        Math.sin(a) * rz * 0.98,
      ],
      turn: draw() * TAU,
      size: lerp(0.16, 0.28, draw()),
      full: lerp(0.55, 1, decay),
      row: R.moss,
      tone: -0.06,
    });
  }
}

/** Recessed curved fieldstone retaining wall & soil mound grounded on a deep dry-stone terrace plinth (`y = -1.2 m`). */
function buildCurvedStoneBorder(
  ctx: PatchCtx,
  rx: number,
  rz: number,
  height: number,
  stoneRow: number,
): void {
  const { paint, draw, decay } = ctx;
  addRetainingTerraceSkirt(ctx, rx, rz, stoneRow, {
    withFrontSteps: height < 0.28,
  });
  // Recessed earth mound seated cleanly atop the retaining terrace core.
  paint.wood.add(
    cylinderOf(rx * 0.94, rx * 0.99, 0.28 + height, 14)
      .scaled(1, 1, rz / rx)
      .shifted(0, (height - 0.16) * 0.5, 0),
    R.soil,
    -0.16,
  );
  const stones = Math.max(12, Math.round((rx + rz) * 7));
  const courses = height > 0.24 ? 2 : 1;
  for (let c = 0; c < courses; c++) {
    const cy = -0.18 + c * 0.18 + height * 0.45;
    for (let i = 0; i < stones; i++) {
      if (decay > 0.7 && c === courses - 1 && draw() < 0.24) continue;
      const a = ((i + (c % 2) * 0.5) / stones) * TAU + wobble(draw, 0.08);
      const sx = Math.cos(a) * rx;
      const sz = Math.sin(a) * rz;
      const pose = new Matrix4()
        .makeTranslation(sx, cy + wobble(draw, 0.02), sz)
        .multiply(new Matrix4().makeRotationY(-a + wobble(draw, 0.15)))
        .multiply(new Matrix4().makeRotationZ(decay * wobble(draw, 0.12)));
      roughBlock(
        paint,
        draw,
        pose,
        [
          lerp(0.22, 0.3, draw()),
          c === 0 ? 0.56 : 0.2,
          lerp(0.32, 0.48, draw()),
        ],
        draw() < 0.75 ? stoneRow : R.stone,
        -0.04 + wobble(draw, 0.09),
        0.04,
        0.1,
      );
    }
  }
}

/** Curved woven willow/hazel wattle hurdle edging seated on a deep dry-stone retaining skirt (`y = -1.2 m`). */
function buildWattleBorder(ctx: PatchCtx, rx: number, rz: number): void {
  const { paint, draw, decay } = ctx;
  addRetainingTerraceSkirt(ctx, rx, rz, R.stone);
  paint.wood.add(
    cylinderOf(rx * 0.95, rx * 1.0, 0.32, 14)
      .scaled(1, 1, rz / rx)
      .shifted(0, -0.02, 0),
    R.soil,
    -0.16,
  );
  const stakes = 14;
  for (let i = 0; i < stakes; i++) {
    const a = (i / stakes) * TAU;
    const x = Math.cos(a) * rx;
    const z = Math.sin(a) * rz;
    const topY = lerp(0.34, 0.48, draw()) * (1 - decay * 0.25);
    paint.wood.add(
      cylinderOf(0.026, 0.034, topY + 0.48, 6)
        .turnedZ(decay * wobble(draw, 0.22))
        .shifted(x, (topY - 0.48) * 0.5, z),
      R.bark,
      -0.06 + wobble(draw, 0.08),
    );
  }
  const courses = decay > 0.7 ? 3 : 5;
  for (let c = 0; c < courses; c++) {
    const y = 0.04 + c * 0.068;
    const pts: Vec3[] = [];
    for (let i = 0; i <= stakes; i++) {
      const a = (i / stakes) * TAU;
      const weave = (i + c) % 2 === 0 ? 0.032 : -0.024;
      pts.push([
        Math.cos(a) * (rx + weave),
        y + wobble(draw, 0.015),
        Math.sin(a) * (rz + weave),
      ]);
    }
    paint.wood.add(
      tubeOf(pts, () => 0.024, { sides: 5, uneven: 0.14, seed: c * 11 + 3 }),
      c % 2 === 0 ? R.timber : R.bark,
      -0.04 + wobble(draw, 0.08),
    );
  }
}

/** One tall arching sunflower stalk with broad leaves and golden head. */
function addSunflower(
  ctx: PatchCtx,
  x: number,
  z: number,
  h: number,
  idx: number,
): void {
  const { paint, draw, age, decay } = ctx;
  const leanX = wobble(draw, 0.22) + decay * 0.16;
  const leanZ = 0.12 + wobble(draw, 0.16);
  const pts: Vec3[] = [
    [x, -0.08, z],
    [x + leanX * 0.45, h * 0.55, z + leanZ * 0.45],
    [x + leanX, h - decay * 0.28, z + leanZ],
  ];
  const stalkFlex = ([, py]: Vec3): number =>
    py <= 0 ? 0 : clamp(py / Math.max(0.2, h)) ** 1.5 * 0.12;
  paint.wood.add(
    tubeOf(pts, (t) => lerp(0.03, 0.016, t), {
      sides: 6,
      uneven: 0.1,
      seed: idx + 5,
    }).withFlex(stalkFlex),
    age >= 4 ? R.straw : R.lawn,
    -0.06,
  );
  for (let l = 0; l < 3; l++) {
    const t = lerp(0.28, 0.72, l / 2);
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
  const head = pts[2] as Vec3;
  const droop = age >= 3 ? 0.85 : 0.26;
  const discR = lerp(0.1, 0.14, draw());
  const headPose = new Matrix4()
    .makeTranslation(...head)
    .multiply(new Matrix4().makeRotationY(wobble(draw, 0.5)))
    .multiply(new Matrix4().makeRotationX(droop));
  paint.wood.add(
    cylinderOf(discR, discR * 0.82, 0.042, 10)
      .turnedX(Math.PI / 2)
      .withFlex(() => clamp(head[1] / Math.max(0.2, h)) ** 1.5 * 0.12),
    R.dark,
    -0.06,
    headPose,
  );
  const petals = age >= 4 ? 5 : 14;
  for (let p = 0; p < petals; p++) {
    const a = (p / petals) * TAU + wobble(draw, 0.12);
    const livePetal = p % 2 === 0 ? R.sun : R.gold;
    const petalPos = new Vector3(
      Math.cos(a) * (discR * 1.32),
      Math.sin(a) * (discR * 1.32),
      0.024,
    ).applyMatrix4(headPose);
    const petalDir = new Vector3(Math.cos(a), Math.sin(a), 0.18)
      .transformDirection(headPose)
      .normalize();
    paint.bags.bloom.add({
      p: petalPos.toArray(),
      n: SUNUP,
      dir: petalDir.toArray(),
      w: lerp(0.095, 0.135, draw()),
      h: lerp(0.04, 0.056, draw()),
      mark: MARK.petal,
      row: age >= 4 ? R.rust : livePetal,
      tone: 0.06 + wobble(draw, 0.08),
      face: 0.72,
      lift: 0.015,
      flex: 0.018,
      seed: draw(),
    });
  }
}

/** Places a clustered terracotta flower pot tucked beside a border stone. */
function addTerracottaPot(
  ctx: PatchCtx,
  x: number,
  y: number,
  z: number,
  row: number,
): void {
  const { paint, draw, age, decay } = ctx;
  const r = lerp(0.14, 0.2, draw());
  paint.wood.add(
    cylinderOf(r, r * 0.72, 0.28, 10).shifted(x, y + 0.14, z),
    R.clay,
    0.02 + wobble(draw, 0.06),
  );
  paint.wood.add(
    cylinderOf(r * 1.08, r * 1.04, 0.045, 10).shifted(x, y + 0.27, z),
    R.clay,
    0.05,
  );
  if (age <= 2) {
    paint.part("fixture/flower-tuft", Math.floor(draw() * 6), flowerTuft, {
      bag: "bloom",
      p: [x, y + 0.24, z],
      turn: draw() * TAU,
      size: lerp(0.36, 0.5, draw()),
      full: lerp(1, 0.5, decay),
      row,
      tone: 0.04,
    });
  }
}

/** Archetype 0: Curved fieldstone cottage border with sunflowers, hollyhocks, lavender & clay pots. */
function buildStoneHollyhockBorder(ctx: PatchCtx): void {
  const { paint, draw, weight, age, decay, scale } = ctx;
  const rx = 1.38 * scale;
  const rz = 1.02 * scale;
  const stoneRow = oneOf([R.ochre, R.stone, R.bone], draw);
  buildCurvedStoneBorder(ctx, rx, rz, 0.2, stoneRow);
  const spireRow = oneOf([R.rose, R.coral, R.blossom, R.violet], draw);
  const spires = 4 + weight;
  for (let i = 0; i < spires; i++) {
    const a = lerp(
      -Math.PI * 0.85,
      -Math.PI * 0.15,
      i / Math.max(1, spires - 1),
    );
    const sx = Math.cos(a) * rx * 0.62 + wobble(draw, 0.16);
    const sz = Math.sin(a) * rz * 0.56 + wobble(draw, 0.12);
    if (i % 2 === 0) {
      addSunflower(ctx, sx, sz, lerp(1.15, 1.75, draw()) * scale, i);
    } else {
      paint.part("fixture/hollyhock", i % 6, hollyhockSpire, {
        bag: "bloom",
        p: [sx, 0.12, sz],
        turn: draw() * TAU,
        size: lerp(0.75, 1.08, draw()) * scale,
        full: lerp(1, 0.4, decay),
        row: age >= 4 ? R.earth : spireRow,
        tone: wobble(draw, 0.06),
      });
    }
  }
  const frontDrifts = 5 + weight * 2;
  for (let i = 0; i < frontDrifts; i++) {
    const a = lerp(0.1, Math.PI - 0.1, i / Math.max(1, frontDrifts - 1));
    const fx = Math.cos(a) * rx * 0.68;
    const fz = Math.sin(a) * rz * 0.55;
    const isLav = i % 2 === 0;
    const liveRow = isLav ? R.violet : oneOf([R.daisy, R.coral, R.sky], draw);
    paint.part(
      isLav ? "fixture/lavender-bush" : "fixture/flower-tuft",
      i % 6,
      isLav ? lavenderBush : flowerTuft,
      {
        bag: "bloom",
        p: [fx, 0.14, fz],
        turn: draw() * TAU,
        size: lerp(0.54, 0.78, draw()) * scale,
        full: lerp(1, 0.42, decay),
        row: age >= 4 ? R.earth : liveRow,
        tone: wobble(draw, 0.06),
      },
    );
  }
  addTerracottaPot(ctx, rx * 0.72, 0.02, rz * 0.72, R.coral);
  addTerracottaPot(ctx, rx * 0.94, 0.0, rz * 0.48, R.gold);
  ctx.solids.push({ at: [0, 0, -rz * 0.2], radius: 0.4 * scale, height: 1.1 });
}

/** Archetype 1: Curved woven willow-wattle cottage herb bed with stone birdbath & stepping stones. */
function buildWattleHerbBorder(ctx: PatchCtx): void {
  const { paint, draw, weight, age, decay, scale, solids } = ctx;
  const rx = 1.28 * scale;
  const rz = 1.06 * scale;
  buildWattleBorder(ctx, rx, rz);
  // Hand-carved mossy stone birdbath standing off-center inside the herb circle.
  const bx = wobble(draw, 0.26) * scale;
  const bz = -0.14 * scale;
  const bathOutline: readonly (readonly [number, number])[] = [
    [0.24, -0.35],
    [0.22, 0.08],
    [0.12, 0.24],
    [0.09, 0.62],
    [0.14, 0.72],
    [0.34, 0.79],
    [0.36, 0.86],
    [0.28, 0.87],
  ];
  const bathTilt = decay * wobble(draw, 0.2);
  paint.wood.add(
    turnedOf(bathOutline, 10).turnedZ(bathTilt).shifted(bx, 0, bz),
    R.stone,
    0.02 - decay * 0.08,
  );
  if (age <= 2) {
    paint.wood.add(
      cylinderOf(0.28, 0.28, 0.02, 10)
        .shifted(0, 0.84, 0)
        .turnedZ(bathTilt)
        .shifted(bx, 0, bz),
      R.water,
      0.06,
    );
  }
  solids.push({ at: [bx, 0, bz], radius: 0.34, height: 0.9 });
  // Billowing herb & cottage flower cushions filling the wattle ring.
  const palette = [R.violet, R.sky, R.rose, R.gold, R.daisy] as const;
  const tufts = 7 + weight * 2;
  for (let i = 0; i < tufts; i++) {
    const a = (i / tufts) * TAU + wobble(draw, 0.2);
    const d = lerp(0.36, 0.74, draw());
    const useLeaf = i % 3 === 0;
    const liveRow = useLeaf ? R.leaf : oneOf(palette, draw);
    paint.part(
      useLeaf ? "fixture/leaf-spray" : "fixture/flower-tuft",
      i % 6,
      useLeaf ? leafSpray : flowerTuft,
      {
        bag: useLeaf ? "leaves" : "bloom",
        p: [Math.cos(a) * rx * d, 0.14, Math.sin(a) * rz * d],
        turn: draw() * TAU,
        size: lerp(0.46, 0.72, draw()) * scale,
        full: lerp(1, 0.45, decay),
        row: age >= 4 ? R.earth : liveRow,
        tone: wobble(draw, 0.07),
      },
    );
  }
  // Two mossy stepping stones tucked in front of the wattle curve.
  for (let s = 0; s < 2; s++) {
    roughBlock(
      paint,
      draw,
      new Matrix4()
        .makeTranslation(lerp(-0.42, 0.44, s), -0.02, rz + 0.28 + s * 0.16)
        .multiply(new Matrix4().makeRotationY(wobble(draw, 0.6))),
      [0.44, 0.18, 0.34],
      R.stone,
      -0.03,
      0.04,
      0.12,
    );
  }
}

function addNookWall(ctx: PatchCtx, span: number): void {
  const { paint, draw, age } = ctx;
  const stoneRow = oneOf([R.ochre, R.stone], draw);
  for (let i = 0; i < 8; i++) {
    const a = lerp(Math.PI * 1.15, Math.PI * 1.85, i / 7);
    const wx = Math.cos(a) * span;
    const wz = Math.sin(a) * span * 0.68 - 0.12;
    const courses = age >= 4 && draw() < 0.25 ? 2 : 3;
    for (let c = 0; c < courses; c++) {
      roughBlock(
        paint,
        draw,
        new Matrix4()
          .makeTranslation(wx, -0.18 + c * 0.26, wz)
          .multiply(new Matrix4().makeRotationY(-a + Math.PI / 2)),
        [0.44, c === 0 ? 0.56 : 0.24, 0.34],
        c % 2 === 0 ? stoneRow : R.stone,
        -0.04 + wobble(draw, 0.08),
        0.04,
        0.08,
      );
    }
  }
}

function addNookBench(ctx: PatchCtx, bx: number, bz: number): void {
  const { paint, draw, age, decay, scale } = ctx;
  const seatW = 1.15 * scale;
  const tilt = decay * wobble(draw, 0.1);
  paint.built.box([bx, 0.44, bz], [seatW, 0.065, 0.36], R.timber, 0.03, {
    roll: tilt,
  });
  if (age < 4) {
    paint.built.box(
      [bx, 0.78, bz - 0.16],
      [seatW, 0.24, 0.045],
      R.timber,
      0.01,
      { roll: tilt },
    );
  }
  for (const s of [-1, 1]) {
    paint.built.bar(
      [bx + s * seatW * 0.4, -0.45, bz - 0.14],
      [bx + s * seatW * 0.4, age < 4 ? 0.88 : 0.44, bz - 0.16],
      [0.07, 0.07],
      R.timber,
      -0.05,
    );
    paint.built.bar(
      [bx + s * seatW * 0.4, -0.45, bz + 0.14],
      [bx + s * seatW * 0.4, 0.44, bz + 0.14],
      [0.07, 0.07],
      R.timber,
      -0.05,
    );
  }
}

function addNookWoodpile(ctx: PatchCtx, px: number, pz: number): void {
  const { paint, draw, age } = ctx;
  const layers = Math.max(2, 5 - age);
  for (let r = 0; r < layers; r++) {
    const cols = 4 - (r % 2);
    for (let c = 0; c < cols; c++) {
      const lx = px + (c - (cols - 1) * 0.5) * 0.16;
      const ly = 0.08 + r * 0.135;
      paint.wood.add(
        cylinderOf(0.066, 0.07, 0.52, 7)
          .turnedX(Math.PI / 2)
          .shifted(lx, ly, pz + wobble(draw, 0.03)),
        r % 2 === 0 ? R.bark : R.timber,
        -0.05 + wobble(draw, 0.07),
      );
      paint.wood.add(
        cylinderOf(0.06, 0.06, 0.014, 7)
          .turnedX(Math.PI / 2)
          .shifted(lx, ly, pz + 0.265),
        R.thatch,
        0.04,
      );
    }
  }
}

/** Archetype 2: Low curved stone garden wall, weathered timber bench, stacked birch woodpile & flowers on a retaining stone terrace. */
function buildBenchWoodpileNook(ctx: PatchCtx): void {
  const { paint, draw, weight, age, decay, scale, solids } = ctx;
  const span = 1.55 * scale;
  addRetainingTerraceSkirt(ctx, span * 0.96, span * 0.74, R.stone, {
    withFrontSteps: true,
  });
  addNookWall(ctx, span);
  const bx = -0.34 * scale;
  const bz = 0.06;
  addNookBench(ctx, bx, bz);
  const px = 0.72 * scale;
  const pz = 0.02;
  addNookWoodpile(ctx, px, pz);
  const bloomRow = oneOf([R.coral, R.rose, R.sky, R.gold], draw);
  for (let i = 0; i < 6 + weight; i++) {
    const a = lerp(0, Math.PI, i / (5 + weight));
    const isFront = i % 2 === 0;
    const liveRow = i % 3 === 0 ? R.daisy : bloomRow;
    paint.part(
      isFront ? "fixture/flower-tuft" : "fixture/hollyhock",
      i % 6,
      isFront ? flowerTuft : hollyhockSpire,
      {
        bag: "bloom",
        p: [
          Math.cos(a) * span * 0.85,
          isFront ? 0.04 : 0.15,
          isFront ? 0.58 * scale : -0.68 * scale,
        ],
        turn: draw() * TAU,
        size: lerp(0.48, 0.74, draw()) * scale,
        full: lerp(1, 0.45, decay),
        row: age >= 4 ? R.earth : liveRow,
        tone: wobble(draw, 0.06),
      },
    );
  }
  solids.push({ at: [bx, 0, bz], radius: 0.55 * scale, height: 0.9 });
  solids.push({ at: [px, 0, pz], radius: 0.45 * scale, height: 0.7 });
}

/** Archetype 3: Stepped two-tier dry-stone garden terrace with cut stone steps & lush flowerbeds. */
function buildSteppedTerraceBorder(ctx: PatchCtx): void {
  const { paint, draw, weight, age, decay, scale, solids } = ctx;
  const rx = 1.44 * scale;
  const rz = 1.08 * scale;
  const stoneRow = oneOf([R.ochre, R.stone, R.rosy], draw);
  buildCurvedStoneBorder(ctx, rx, rz, 0.34, stoneRow);
  // Two cut flagstone steps embedded into the front curve of the terrace.
  for (let s = 0; s < 2; s++) {
    roughBlock(
      paint,
      draw,
      new Matrix4().makeTranslation(0, 0.04 + s * 0.16, rz * 0.82 - s * 0.34),
      [0.78 * scale, 0.38, 0.38],
      R.bone,
      -0.02 + wobble(draw, 0.05),
      0.03,
      0.1,
    );
  }
  // Upper rear tier flowering shrubs & arching flowers.
  const flowers = [R.rose, R.violet, R.sky, R.coral, R.sun] as const;
  const count = 8 + weight * 2;
  for (let i = 0; i < count; i++) {
    const a = lerp(-Math.PI * 0.92, Math.PI * 0.92, i / (count - 1));
    if (Math.abs(a - Math.PI * 0.5) < 0.42) continue;
    const d = lerp(0.32, 0.74, draw());
    const px = Math.cos(a) * rx * d;
    const pz = Math.sin(a) * rz * d;
    const tall = pz < 0;
    paint.part(
      tall ? "fixture/hollyhock" : "fixture/lavender-bush",
      i % 6,
      tall ? hollyhockSpire : lavenderBush,
      {
        bag: "bloom",
        p: [px, 0.26, pz],
        turn: draw() * TAU,
        size: lerp(0.55, 0.88, draw()) * scale,
        full: lerp(1, 0.45, decay),
        row: age >= 4 ? R.earth : oneOf(flowers, draw),
        tone: wobble(draw, 0.06),
      },
    );
  }
  // Moss cushions spilling softly over the stone kerb edge.
  for (let i = 0; i < 4; i++) {
    const a = lerp(-0.5, Math.PI + 0.5, i / 3);
    paint.part("fixture/moss-cushion", i % 6, mossCushion, {
      bag: "leaves",
      p: [Math.cos(a) * rx * 0.96, 0.28, Math.sin(a) * rz * 0.96],
      turn: draw() * TAU,
      size: lerp(0.24, 0.4, draw()) * scale,
      full: lerp(0.7, 1, decay),
      row: R.moss,
      tone: -0.07,
    });
  }
  solids.push({ at: [0, 0, -rz * 0.3], radius: 0.42 * scale, height: 0.8 });
}

/** Rustic scarecrow with seed-varied coat palette, hat style, offset & lean. */
function buildVariedScarecrow(ctx: PatchCtx, ox: number, oz: number): Post {
  const { paint, draw, scale, age, decay } = ctx;
  const h = lerp(1.68, 1.98, draw()) * scale;
  const yaw = wobble(draw, 0.7);
  const pose = new Matrix4()
    .makeTranslation(ox, 0, oz)
    .multiply(new Matrix4().makeRotationY(yaw))
    .multiply(new Matrix4().makeRotationZ(decay * 0.32 + wobble(draw, 0.1)))
    .multiply(new Matrix4().makeRotationX(decay * 0.14));
  paint.built.bar(
    [0, -0.5, 0],
    [0, h, 0],
    [0.085, 0.085],
    R.timber,
    -0.06,
    pose,
  );
  const armY = h * 0.72;
  paint.built.bar(
    [-0.64 * scale, armY, 0],
    [0.64 * scale, armY, 0],
    [0.07, 0.07],
    R.timber,
    -0.04,
    pose,
  );
  const coatRow =
    age >= 4 ? R.earth : oneOf([R.canna, R.ochre, R.sky, R.rosy], draw);
  const scarfRow = age >= 4 ? R.earth : oneOf([R.coral, R.gold, R.blue], draw);
  paint.wood.add(
    cylinderOf(0.21 * scale, 0.27 * scale, 0.66 * scale, 10)
      .shifted(0, armY - 0.31 * scale, 0)
      .withFlex(([, py]) => {
        const down = clamp((armY + 0.02 * scale - py) / (0.66 * scale));
        return down < 0.05 ? 0 : down ** 1.6 * 0.55;
      }),
    coatRow,
    -0.03 - decay * 0.08,
    pose,
  );
  paint.wood.add(
    cylinderOf(0.15 * scale, 0.22 * scale, 0.09 * scale, 10)
      .shifted(0, armY + 0.05 * scale, 0)
      .withFlex(([, py]) => {
        const down = clamp((armY + 0.095 * scale - py) / (0.09 * scale));
        return down < 0.1 ? 0 : down * 0.12;
      }),
    scarfRow,
    0.02,
    pose,
  );
  for (const side of [-1, 1]) {
    paint.wood.add(
      cylinderOf(0.078 * scale, 0.092 * scale, 0.42 * scale, 8)
        .turnedZ(Math.PI / 2)
        .shifted(side * 0.38 * scale, armY - 0.02, 0)
        .withFlex(([px, py]) => {
          const under = clamp((armY - 0.01 - py) / (0.1 * scale));
          const outer = clamp((Math.abs(px) - 0.17 * scale) / (0.42 * scale));
          return under * (0.1 + 0.15 * outer);
        }),
      coatRow,
      -0.04,
      pose,
    );
    paint.wood.add(
      cylinderOf(0.04 * scale, 0.078 * scale, 0.15 * scale, 6)
        .turnedZ((-side * Math.PI) / 2)
        .shifted(side * 0.63 * scale, armY - 0.02, 0),
      R.straw,
      0.06,
      pose,
    );
  }
  paint.wood.add(
    sphereOf(0.17 * scale, 10, 8).shifted(0, h - 0.1 * scale, 0),
    R.cream,
    -0.04,
    pose,
  );
  const brim = lerp(0.36, 0.46, draw()) * scale;
  const hatOutline: readonly (readonly [number, number])[] = [
    [brim, 0],
    [0.22 * scale, 0.06 * scale],
    [0.16 * scale, 0.26 * scale],
    [0.01, 0.32 * scale],
  ];
  const hatPose =
    age >= 4
      ? new Matrix4()
          .makeTranslation(ox + 0.52 * scale, 0.08, oz + 0.36 * scale)
          .multiply(new Matrix4().makeRotationZ(0.32))
      : pose
          .clone()
          .multiply(new Matrix4().makeTranslation(0, h + 0.02 * scale, 0))
          .multiply(new Matrix4().makeRotationZ(wobble(draw, 0.22)));
  paint.wood.add(
    turnedOf(hatOutline, 14),
    oneOf([R.thatch, R.straw, R.bark], draw),
    0.04 - decay * 0.08,
    hatPose,
  );
  return { at: [ox, 0, oz], radius: 0.28 * scale, height: h };
}

/** Archetype 4: Organic curved sunflower & pumpkin patch with a varied country scarecrow (~20% of seeds). */
function buildCountryScarecrowPatch(ctx: PatchCtx): void {
  const { paint, draw, weight, age, decay, scale, solids } = ctx;
  const rx = 1.36 * scale;
  const rz = 1.04 * scale;
  if (draw() < 0.5) buildWattleBorder(ctx, rx, rz);
  else buildCurvedStoneBorder(ctx, rx, rz, 0.18, R.ochre);
  const ox = wobble(draw, 0.45) * scale;
  const oz = -0.18 * scale + wobble(draw, 0.16);
  solids.push(buildVariedScarecrow(ctx, ox, oz));
  const flowers = 5 + weight * 2;
  for (let i = 0; i < flowers; i++) {
    const fx =
      lerp(-rx * 0.72, rx * 0.72, (i + 0.5) / flowers) + wobble(draw, 0.16);
    const fz = lerp(-rz * 0.65, 0.12, draw());
    if (Math.hypot(fx - ox, fz - oz) < 0.36) continue;
    addSunflower(ctx, fx, fz, lerp(1.3, 1.98, draw()) * scale, i);
  }
  // Golden pumpkins & lavender nestled along the curved border edge.
  const pumpkins = age >= 4 ? 1 : 3;
  for (let i = 0; i < pumpkins; i++) {
    const px =
      lerp(-rx * 0.5, rx * 0.5, i / Math.max(1, pumpkins - 1)) +
      wobble(draw, 0.14);
    const pz = rz * 0.42 + wobble(draw, 0.14);
    const r = lerp(0.14, 0.21, draw()) * scale;
    paint.wood.add(
      sphereOf(r, 10, 7)
        .scaled(1.12, 0.74, 1.12)
        .shifted(px, 0.14 + r * 0.5, pz),
      i % 2 === 0 ? R.coral : R.gold,
      0.02 - decay * 0.12,
    );
  }
  for (let i = 0; i < 4 + weight; i++) {
    const a = lerp(0.15, Math.PI - 0.15, i / (3 + weight));
    paint.part("fixture/lavender-bush", i % 6, lavenderBush, {
      bag: "bloom",
      p: [Math.cos(a) * rx * 0.74, 0.12, Math.sin(a) * rz * 0.64],
      turn: draw() * TAU,
      size: lerp(0.52, 0.74, draw()) * scale,
      full: lerp(1, 0.45, decay),
      row: age >= 4 ? R.earth : R.violet,
      tone: wobble(draw, 0.06),
    });
  }
}

/**
 * Builds a curated organic Ghibli garden border ensemble selected from 5
 * distinct archetypes by seed, seated level on a deep coursed dry-stone
 * retaining terrace plinth (`sink: 1.15`) with zero hovering edges on slopes.
 */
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
  const solids: Post[] = [];
  const ctx: PatchCtx = { paint, draw, weight, age, decay, scale, solids };

  const archetype = ARCHETYPES[seed % ARCHETYPES.length] ?? "stone-hollyhock";
  if (archetype === "stone-hollyhock") buildStoneHollyhockBorder(ctx);
  else if (archetype === "wattle-herb") buildWattleHerbBorder(ctx);
  else if (archetype === "bench-woodpile") buildBenchWoodpileNook(ctx);
  else if (archetype === "stepped-terrace") buildSteppedTerraceBorder(ctx);
  else buildCountryScarecrowPatch(ctx);

  dressFoot(paint, draw, 1.48 * scale, age, 8 + weight * 2, R.daisy);
  return finishFixture(paint, weight, solids, {
    sink: 1.15,
    frontPad: 1.2,
  });
}
