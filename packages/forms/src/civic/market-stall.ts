// Village market stall: timber frame topped with a striped scalloped awning,
// wooden plank counter, woven produce baskets brimming with painted apples,
// bread and flowers, and a warm hanging lantern under the eaves. At age 4:
// tattered faded awning, overturned empty crates, broken counter planks, weeds
// around the posts, and a dark extinguished lantern.

import { TAU, type Vec3, lerp, oneOf } from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { boxOf, cylinderOf, sphereOf, torusOf } from "../bodies.ts";
import type { Age, Block, Form, Lamp, Post } from "../form.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import { type AwningStripe, awning } from "../parts/awning.ts";
import { mountPart } from "../parts/budget.ts";
import { gridOf } from "../surface.ts";
import { Matrix4 } from "../three.ts";
import {
  CIVIC_DECAY,
  CIVIC_SINK,
  type CivicBaseAsked,
  byWeight,
  civicFlowers,
  civicMoss,
  civicStream,
  civicWeeds,
  dressedBlock,
  finalizeCivic,
  hangingLantern,
  resolveStone,
} from "./shared.ts";

export interface MarketStallAsked extends CivicBaseAsked {
  readonly stripe?: AwningStripe;
}

const STRIPES: readonly AwningStripe[] = ["coral", "blue", "ochre", "rose"];

interface StallSpec {
  readonly paint: Paint;
  readonly draw: Draw;
  readonly width: number;
  readonly depth: number;
  readonly backH: number;
  readonly frontH: number;
  readonly counterY: number;
  readonly decay: number;
  readonly age: Age;
  readonly weight: MarketStallAsked["weight"];
  readonly solids: (Post | Block)[];
  readonly lamps: Lamp[];
}

/** Cobbled stone pad with a deep foundation skirt grounded to -1.2 m. */
function buildFoundation(spec: StallSpec, stoneRow: number): void {
  const { paint, draw, width, depth, decay } = spec;
  const padW = width + 0.85;
  const padD = depth + 1.05;
  // Sub-grade plinth skirt so the market stall seats cleanly on hillside lanes.
  paint.wood.add(
    boxOf(padW * 0.96, CIVIC_SINK + 0.08, padD * 0.96).shifted(
      0,
      -CIVIC_SINK * 0.5 + 0.02,
      0.08,
    ),
    stoneRow,
    -0.14,
  );
  // Hand-laid cobbled flagstones across the market pitch.
  const cols = Math.max(5, Math.round(padW / 0.54));
  const rows = Math.max(4, Math.round(padD / 0.54));
  const cellW = padW / cols;
  const cellD = padD / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = (c + 0.5 - cols * 0.5) * cellW + wobble(draw, 0.03);
      const z = (r + 0.5 - rows * 0.5) * cellD + 0.08 + wobble(draw, 0.03);
      const pose = new Matrix4()
        .makeTranslation(x, 0.02 + wobble(draw, 0.012), z)
        .multiply(new Matrix4().makeRotationY(wobble(draw, 0.08)))
        .multiply(new Matrix4().makeRotationX(decay * wobble(draw, 0.1)));
      dressedBlock(
        paint,
        draw,
        pose,
        [cellW * 0.9, 0.1, cellD * 0.9],
        draw() < 0.72 ? stoneRow : R.stone,
        -0.06 + wobble(draw, 0.09),
        0.035,
        0.1,
      );
    }
  }
}

/** Grounded deep corner anchors and counter support legs. */
function buildCounterFrame(
  spec: StallSpec,
  cw: number,
  cd: number,
  cz: number,
): void {
  const { paint, width, depth, counterY } = spec;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      paint.built.bar(
        [sx * width * 0.48, -CIVIC_SINK, sz * depth * 0.48],
        [sx * width * 0.48, 0.12, sz * depth * 0.48],
        [0.12, 0.12],
        R.timber,
        -0.12,
      );
    }
  }
  const legXs = cw > 3.5 ? [-cw * 0.46, 0, cw * 0.46] : [-cw * 0.46, cw * 0.46];
  for (const lx of legXs) {
    for (const sz of [-1, 1]) {
      paint.built.bar(
        [lx, 0.04, cz + sz * (cd * 0.42)],
        [lx, counterY - 0.04, cz + sz * (cd * 0.42)],
        [0.095, 0.095],
        R.timber,
        -0.06,
      );
    }
    paint.built.bar(
      [lx, counterY * 0.42, cz - cd * 0.42],
      [lx, counterY * 0.42, cz + cd * 0.42],
      [0.075, 0.075],
      R.timber,
      -0.08,
    );
  }
}

/** Overhanging wooden counter top planks (broken & sagging in ruin). */
function buildCounterTop(
  spec: StallSpec,
  cw: number,
  cd: number,
  cz: number,
): void {
  const { paint, draw, counterY, decay, age } = spec;
  const planks = 4;
  const pd = (cd + 0.18) / planks;
  for (let p = 0; p < planks; p++) {
    if (age >= 4 && p === 1 && draw() < 0.7) continue;
    const pz = cz - (cd + 0.18) * 0.5 + (p + 0.5) * pd;
    const broken = age >= 4 && draw() < 0.55;
    const span = broken ? cw * lerp(0.45, 0.75, draw()) : cw + 0.14;
    const side = draw() < 0.5 ? -1 : 1;
    const xOff = broken ? side * (cw - span) * 0.45 : 0;
    const pose = new Matrix4()
      .makeTranslation(xOff, counterY + wobble(draw, 0.01), pz)
      .multiply(new Matrix4().makeRotationZ(broken ? wobble(draw, 0.16) : 0));
    paint.built.box(
      [0, 0, 0],
      [span, 0.055, pd - 0.015],
      R.timber,
      0.04 - decay * 0.08 + wobble(draw, 0.06),
      { pose },
    );
  }
}

/** Wooden counter, skirt boards, back display shelf and side brackets. */
function buildCounter(spec: StallSpec): void {
  const { paint, draw, width, depth, counterY, decay, age, solids } = spec;
  const cw = width * 0.92;
  const cd = depth * 0.44;
  const cz = depth * 0.16;
  buildCounterFrame(spec, cw, cd, cz);
  const boards = Math.max(8, Math.round(cw / 0.24));
  const bw = cw / boards;
  for (let i = 0; i < boards; i++) {
    if (age >= 4 && draw() < 0.36) continue;
    const bx = (i + 0.5 - boards * 0.5) * bw;
    const pose = new Matrix4()
      .makeTranslation(bx, counterY * 0.48, cz + cd * 0.45)
      .multiply(new Matrix4().makeRotationZ(decay * wobble(draw, 0.18)));
    paint.built.box(
      [0, 0, 0],
      [bw * 0.92, counterY * 0.84, 0.04],
      R.timber,
      -0.04 + wobble(draw, 0.08),
      { pose },
    );
  }
  buildCounterTop(spec, cw, cd, cz);
  const backZ = -depth * 0.44;
  if (age < 4 || draw() > 0.35) {
    paint.built.box(
      [0, counterY + 0.36, backZ + 0.12],
      [cw * 0.92, 0.05, 0.28],
      R.timber,
      0.02 - decay * 0.08,
    );
    paint.built.box(
      [0, spec.backH - 0.34, backZ + 0.06],
      [cw * 0.72, 0.28, 0.04],
      age >= 4 ? R.timber : R.cream,
      age >= 4 ? -0.14 : -0.04,
    );
  }
  solids.push({
    at: [0, counterY * 0.5, cz],
    half: [cw * 0.52, counterY * 0.55, cd * 0.55],
    turn: 0,
  });
}

const PRODUCE_COUNT = [11, 8, 5, 0, 0] as const;

function fillProduce(
  paint: Paint,
  draw: Draw,
  [bx, by, bz]: Vec3,
  radius: number,
  h: number,
  kind: "apples" | "bread" | "greens" | "flowers",
  fillCount: number,
): void {
  if (kind === "apples") {
    for (let i = 0; i < fillCount; i++) {
      const a = draw() * TAU;
      const d = Math.sqrt(draw()) * radius * 0.72;
      const py = by + h * 0.92 + (1 - d / radius) * 0.09 + draw() * 0.03;
      const apple = sphereOf(lerp(0.055, 0.072, draw()), 7, 6).shifted(
        bx + Math.cos(a) * d,
        py,
        bz + Math.sin(a) * d,
      );
      paint.wood.add(
        apple,
        draw() < 0.72 ? R.poppy : R.coral,
        0.04 + wobble(draw, 0.1),
      );
    }
    return;
  }
  if (kind === "bread") {
    for (let i = 0; i < Math.min(5, fillCount); i++) {
      const loaf = sphereOf(radius * 0.44, 8, 6)
        .scaled(1.25, 0.62, 0.85)
        .turnedY(draw() * Math.PI)
        .shifted(
          bx + wobble(draw, radius * 0.85),
          by + h + 0.04 + i * 0.015,
          bz + wobble(draw, radius * 0.65),
        );
      paint.wood.add(
        loaf,
        draw() < 0.6 ? R.ochre : R.gold,
        -0.04 + wobble(draw, 0.08),
      );
    }
    return;
  }
  if (kind === "flowers") {
    const bloomRow = oneOf([R.rose, R.sun, R.violet, R.coral], draw);
    paint.part("civic/flowers", Math.floor(draw() * 6), civicFlowers, {
      bag: "bloom",
      p: [bx, by + h * 0.88, bz],
      turn: draw() * TAU,
      size: radius * 1.9,
      row: bloomRow,
      tone: 0.06,
    });
    return;
  }
  for (let i = 0; i < fillCount * 3; i++) {
    const a = draw() * TAU;
    const d = Math.sqrt(draw()) * radius * 0.78;
    paint.bags.leaves.add({
      p: [
        bx + Math.cos(a) * d,
        by + h + 0.06 + draw() * 0.1,
        bz + Math.sin(a) * d,
      ],
      n: UP,
      dir: [Math.cos(a), 0.4, Math.sin(a)],
      w: lerp(0.08, 0.14, draw()),
      h: lerp(0.06, 0.11, draw()),
      mark: oneOf([MARK.leaves, MARK.ragged, MARK.lobed], draw),
      row: draw() < 0.65 ? R.leaf : R.moss,
      tone: wobble(draw, 0.12),
      face: 0.7,
      seed: draw(),
    });
  }
}

/** Hollow woven straw basket shell with outer tapered wall, rim lip, recessed inner wall, and floor. */
function addHollowBasketShell(
  paint: Paint,
  radius: number,
  h: number,
  tone: number,
  pose: Matrix4,
): void {
  const wallT = Math.min(0.024, radius * 0.14);
  const profile: readonly (readonly [number, number])[] = [
    [radius * 0.72, 0],
    [radius, h],
    [radius - wallT, h],
    [radius * 0.72 - wallT, h * 0.14],
    [0.008, h * 0.14],
  ];
  const shell = gridOf(
    (u, v) => {
      const a = -u * TAU;
      const [r, y] = profile[Math.round(v * 4)] as readonly [number, number];
      return [Math.cos(a) * r, y, Math.sin(a) * r];
    },
    10,
    4,
  );
  paint.wood.add(shell, R.straw, tone, pose);
  const rim = torusOf(radius * 0.98, 0.022, 6, 12)
    .turnedX(Math.PI / 2)
    .shifted(0, h, 0);
  paint.wood.add(rim, R.thatch, tone + 0.06, pose);
}

/** One hollow woven straw basket filled with colorful painted produce (genuinely hollow when empty). */
function buildBasket(
  paint: Paint,
  draw: Draw,
  at: Vec3,
  radius: number,
  kind: "apples" | "bread" | "greens" | "flowers",
  age: Age,
): void {
  const h = radius * 0.78;
  const pose = new Matrix4().makeTranslation(...at);
  addHollowBasketShell(paint, radius, h, -0.04 + wobble(draw, 0.06), pose);
  const fillCount = PRODUCE_COUNT[age];
  if (fillCount > 0) fillProduce(paint, draw, at, radius, h, kind, fillCount);
}

/** Abandoned ruin state: organically scattered overturned crates and a grounded tipped empty hollow basket. */
function buildRuinedWares(spec: StallSpec, cw: number): void {
  const { paint, draw, depth, weight } = spec;
  const slots: readonly (readonly [
    x: number,
    y: number,
    z: number,
    yaw: number,
    roll: number,
  ])[] = [
    [-cw * 0.36, 0.2, depth * 0.58, 0.62, Math.PI * 0.48],
    [cw * 0.14, 0.19, depth * 0.72, -1.15, Math.PI * 0.52],
    [cw * 0.46, 0.22, depth * 0.56, 2.25, Math.PI * 0.44],
    [-cw * 0.12, 0.19, -depth * 0.12, 1.55, Math.PI * 0.5],
  ];
  const count = Math.min(slots.length, 2 + Math.min(2, weight));
  for (let i = 0; i < count; i++) {
    const [sx, sy, sz, yaw, roll] = slots[i] as (typeof slots)[number];
    const pose = new Matrix4()
      .makeTranslation(sx + wobble(draw, 0.16), sy, sz + wobble(draw, 0.14))
      .multiply(new Matrix4().makeRotationY(yaw + wobble(draw, 0.35)))
      .multiply(new Matrix4().makeRotationZ(roll + wobble(draw, 0.18)))
      .multiply(new Matrix4().makeRotationX(wobble(draw, 0.24)));
    buildCrateAtPose(paint, draw, pose, [0.46, 0.34, 0.38]);
  }
  // One tipped hollow empty straw basket grounded squarely on the cobbled front apron.
  const basketR = 0.19;
  const basketH = 0.16;
  const tippedPose = new Matrix4()
    .makeTranslation(-cw * 0.16, basketR * 0.94, depth * 0.56)
    .multiply(new Matrix4().makeRotationY(0.5 + wobble(draw, 0.4)))
    .multiply(new Matrix4().makeRotationZ(Math.PI * 0.48));
  addHollowBasketShell(paint, basketR, basketH, -0.14, tippedPose);
}

/** Hanging dried herb bunches and wooden price placard under the eaves at age 0..2. */
function buildEaveTrim(spec: StallSpec): void {
  const { paint, draw, width, depth, frontH, age } = spec;
  if (age >= 3) return;
  const signX = -width * 0.28;
  const signZ = depth * 0.46;
  const signPart = paint.moving({
    kind: "sway",
    pivot: [signX, frontH, signZ],
    axis: [1, 0, 0],
    amp: 0.08,
    speed: 1.5,
    phase: draw() * TAU,
  });
  signPart.wood.bar(
    [signX - 0.22, frontH, signZ],
    [signX - 0.22, frontH - 0.16, signZ],
    [0.02, 0.02],
    R.dark,
    0.06,
  );
  signPart.wood.bar(
    [signX + 0.22, frontH, signZ],
    [signX + 0.22, frontH - 0.16, signZ],
    [0.02, 0.02],
    R.dark,
    0.06,
  );
  signPart.built.box(
    [signX, frontH - 0.26, signZ],
    [0.62, 0.22, 0.035],
    R.timber,
    -0.06,
  );
  signPart.wood.add(
    boxOf(0.52, 0.15, 0.042).shifted(signX, frontH - 0.26, signZ),
    R.cream,
    0.02,
  );
  // Hanging dried flower / herb bundle near the right post.
  paint.part("civic/flowers", 2, civicFlowers, {
    bag: "bloom",
    p: [width * 0.4, frontH - 0.26, depth * 0.44],
    turn: draw() * TAU,
    size: 0.32,
    row: R.violet,
    tone: 0.02,
  });
}

/** Wooden produce crate at an explicit transform pose. */
function buildCrateAtPose(
  paint: Paint,
  draw: Draw,
  pose: Matrix4,
  [w, h, d]: Vec3,
): void {
  paint.built.box([0, -h * 0.45, 0], [w, 0.035, d], R.timber, -0.06, { pose });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      paint.built.box(
        [sx * (w * 0.46), 0, sz * (d * 0.46)],
        [0.045, h, 0.045],
        R.timber,
        -0.08,
        { pose },
      );
    }
  }
  for (const yFrac of [-0.24, 0.24]) {
    for (const sz of [-1, 1]) {
      paint.built.box(
        [0, yFrac * h, sz * (d * 0.48)],
        [w, h * 0.34, 0.028],
        R.timber,
        0.02 + wobble(draw, 0.07),
        { pose },
      );
    }
    for (const sx of [-1, 1]) {
      paint.built.box(
        [sx * (w * 0.48), yFrac * h, 0],
        [0.028, h * 0.34, d],
        R.timber,
        -0.02 + wobble(draw, 0.07),
        { pose },
      );
    }
  }
}

/** Upright wooden produce crate. */
function buildCrate(paint: Paint, draw: Draw, at: Vec3, size: Vec3): void {
  const pose = new Matrix4()
    .makeTranslation(...at)
    .multiply(new Matrix4().makeRotationY(wobble(draw, 0.25)));
  buildCrateAtPose(paint, draw, pose, size);
}

/** Populates counter & cobbled apron with produce baskets, cloth bolts and crates. */
function buildWares(spec: StallSpec): void {
  const { paint, draw, width, depth, counterY, age, weight } = spec;
  const cw = width * 0.86;
  const cz = depth * 0.16;
  if (age >= 4) {
    buildRuinedWares(spec, cw);
    return;
  }
  const kinds = ["apples", "bread", "greens", "flowers"] as const;
  const basketCount = 3 + Math.min(3, weight);
  for (let i = 0; i < basketCount; i++) {
    const bx = lerp(-cw * 0.42, cw * 0.42, (i + 0.5) / basketCount);
    const bz = cz + wobble(draw, 0.12);
    const r = lerp(0.19, 0.25, draw());
    buildBasket(
      paint,
      draw,
      [bx, counterY + 0.025, bz],
      r,
      kinds[i % 4] as (typeof kinds)[number],
      age,
    );
  }
  const sideCrates = weight >= 2 ? [-1, 1] : [1];
  for (const side of sideCrates) {
    const cx = side * (cw * 0.44);
    const czFront = cz + depth * 0.38;
    buildCrate(paint, draw, [cx, 0.24, czFront], [0.48, 0.38, 0.38]);
    if (age <= 1) {
      buildBasket(
        paint,
        draw,
        [cx, 0.44, czFront],
        0.19,
        side < 0 ? "flowers" : "apples",
        age,
      );
    }
  }
  if (age <= 2) {
    const clothRows = [R.coral, R.sky, R.ochre, R.cream] as const;
    for (let i = 0; i < 3; i++) {
      const rx = lerp(-cw * 0.34, cw * 0.34, (i + 0.5) / 3);
      const roll = cylinderOf(0.085, 0.085, 0.48, 10)
        .turnedZ(Math.PI / 2)
        .shifted(rx, counterY + 0.46, -depth * 0.32);
      paint.wood.add(roll, clothRows[i % 4] as number, 0.04);
    }
  }
  buildEaveTrim(spec);
}

/** Moss & weeds creeping around the posts and cobblestones as the stall decays. */
function buildWeathering(spec: StallSpec): void {
  const { paint, draw, width, depth, decay, age } = spec;
  const weedCount = age === 0 ? 2 : Math.round(lerp(4, 16, decay));
  for (let i = 0; i < weedCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const px =
      i < 4
        ? side * width * 0.48 + wobble(draw, 0.25)
        : wobble(draw, width * 0.95);
    const pz =
      i < 4
        ? (i < 2 ? -1 : 1) * depth * 0.48 + wobble(draw, 0.25)
        : wobble(draw, depth * 0.95);
    const useWeeds = age >= 3;
    paint.part(
      useWeeds ? "civic/weeds" : "civic/moss",
      i % 6,
      useWeeds ? civicWeeds : civicMoss,
      {
        bag: "leaves",
        p: [px, 0.05, pz],
        turn: draw() * TAU,
        size: lerp(0.22, 0.48, decay) * lerp(0.8, 1.2, draw()),
        full: lerp(0.4, 1, decay),
        row: draw() < 0.55 ? R.moss : R.lawn,
        tone: -0.08 + wobble(draw, 0.08),
      },
    );
  }
}

/** Builds a village Market Stall with striped awning, produce wares, and hanging lantern. */
export function marketStall(asked: MarketStallAsked, parts: Parts): Form {
  const { weight, age, rand } = asked;
  const { seed, draw } = civicStream(rand, "market-stall");
  const { palette } = resolveStone(asked.stone, draw);
  const stripe = asked.stripe ?? oneOf(STRIPES, draw);
  const width = byWeight([2.7, 3.1, 3.55, 4.1, 4.65], weight);
  const depth = byWeight([1.95, 2.1, 2.25, 2.45, 2.65], weight);
  const backH = byWeight([2.45, 2.55, 2.68, 2.8, 2.92], weight);
  const frontH = backH - 0.42;
  const paint = new Paint(parts);
  const solids: (Post | Block)[] = [];
  const lamps: Lamp[] = [];
  const spec: StallSpec = {
    paint,
    draw,
    width,
    depth,
    backH,
    frontH,
    counterY: 0.92,
    decay: CIVIC_DECAY[age],
    age,
    weight,
    solids,
    lamps,
  };
  buildFoundation(spec, palette.main);
  const canopy = awning(
    {
      age,
      seed: seed + 17,
      width,
      depth,
      height: backH,
      stripe,
      hasBackPosts: true,
    },
    parts,
  );
  mountPart({ paint, parts, solids, lamps }, canopy, [0, 0.04, 0]);
  buildCounter(spec);
  buildWares(spec);
  // Warm hanging lantern(s) under the front eaves beam.
  const lanternXs =
    weight >= 3 ? [-width * 0.28, width * 0.28] : [width * 0.24];
  for (const lx of lanternXs) {
    hangingLantern(
      paint,
      draw,
      [lx, frontH + 0.02, depth * 0.46],
      0.46,
      age,
      5.8 + weight * 0.45,
      lamps,
    );
  }
  buildWeathering(spec);
  return finalizeCivic(paint, solids, lamps, weight, depth * 0.5 + 1.8);
}
