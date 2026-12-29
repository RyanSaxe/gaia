// Brick oven and barrels: domed clay-and-brick masonry baking oven with
// firewood storage arch, brick chimney flue, warm glowing hearth embers at
// age 0..1 (extinguished at age 4), and stacked coopered oak barrels beside it.

import { type Stream, TAU, type Vec3, drawsFrom, lerp } from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { boxOf, cylinderOf, torusOf, turnedOf } from "../bodies.ts";
import type { Age, Block, Form, Lamp, Post, Weight } from "../form.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import { Matrix4, Vector3 } from "../three.ts";
import {
  DECAY,
  WEIGHT_SCALE,
  dressFoot,
  finishFixture,
  layCobblePad,
  mossCushion,
  roughBlock,
} from "../wayfinding/shared.ts";

export interface BrickOvenAsked {
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
}

/** Stone hearth pedestal with arched lower firewood storage alcove and stacked split logs. */
function buildHearthBase(
  paint: Paint,
  draw: Draw,
  scale: number,
  age: Age,
): void {
  const hearthH = 0.82 * scale;
  const w = 1.24 * scale;
  const d = 1.28 * scale;
  // Left, right, and back masonry piers creating an open front firewood alcove.
  paint.built.box(
    [-w * 0.34, hearthH * 0.5 - 0.06, 0],
    [w * 0.32, hearthH + 0.12, d],
    R.stone,
    -0.06,
  );
  paint.built.box(
    [w * 0.34, hearthH * 0.5 - 0.06, 0],
    [w * 0.32, hearthH + 0.12, d],
    R.stone,
    -0.05,
  );
  paint.built.box(
    [0, hearthH * 0.5 - 0.06, -d * 0.22],
    [w * 0.42, hearthH + 0.12, d * 0.55],
    R.stone,
    -0.1,
  );
  // Overhanging dressed hearth slab.
  roughBlock(
    paint,
    draw,
    new Matrix4().makeTranslation(0, hearthH + 0.06, 0.06 * scale),
    [w * 1.14, 0.13, d * 1.18],
    R.ochre,
    0.02,
    0.025,
    0.07,
  );
  // Stacked split firewood logs tucked inside the lower alcove.
  const rows = age >= 4 ? 1 : 3;
  for (let r = 0; r < rows; r++) {
    for (let i = 0; i < 4; i++) {
      if (age >= 3 && draw() < 0.35) continue;
      const lx = lerp(-w * 0.15, w * 0.15, i / 3);
      const ly = 0.1 + r * 0.12;
      const log = cylinderOf(0.05, 0.055, d * 0.45, 7)
        .turnedX(Math.PI / 2)
        .shifted(lx, ly, d * 0.24 + wobble(draw, 0.04));
      paint.wood.add(log, R.bark, -0.04 + wobble(draw, 0.08));
      paint.wood.add(
        cylinderOf(0.046, 0.046, 0.014, 7)
          .turnedX(Math.PI / 2)
          .shifted(lx, ly, d * 0.47),
        R.thatch,
        0.04,
      );
    }
  }
}

/** Recessed glowing ember bed, clustered coals, and hearth firelight inside the oven firebox. */
function buildEmberBed(
  paint: Paint,
  draw: Draw,
  hearthY: number,
  emberZ: number,
  mouthZ: number,
  scale: number,
  age: Age,
  lamps: Lamp[],
): void {
  const isLit = age <= 2;
  const row = isLit ? R.lamp : R.dark;
  const bedTone = isLit ? lerp(0.28, 0.06, age / 2) : -0.16;
  paint.wood.add(
    cylinderOf(0.14 * scale, 0.16 * scale, 0.05 * scale, 10).shifted(
      0,
      hearthY + 0.06 * scale,
      emberZ,
    ),
    row,
    bedTone,
  );
  const coalTone = isLit ? lerp(0.32, 0.08, age / 2) : -0.18;
  for (let c = 0; c < 5; c++) {
    paint.wood.add(
      boxOf(0.06 * scale, 0.045 * scale, 0.06 * scale)
        .turnedY(draw() * TAU)
        .shifted(
          wobble(draw, 0.18 * scale),
          hearthY + 0.085 * scale + draw() * 0.02 * scale,
          emberZ + wobble(draw, 0.14 * scale),
        ),
      row,
      coalTone + wobble(draw, 0.08),
    );
  }
  if (!isLit) return;
  lamps.push({
    at: [0, hearthY + 0.2 * scale, mouthZ + 0.22 * scale],
    reach: lerp(3.4, 1.8, age / 2),
  });
  for (let i = 0; i < 6; i++) {
    paint.bags.bloom.add({
      p: [
        wobble(draw, 0.16 * scale),
        hearthY + (0.14 + draw() * 0.14) * scale,
        emberZ + wobble(draw, 0.12 * scale),
      ],
      n: UP,
      dir: [wobble(draw, 0.2), 1, wobble(draw, 0.2)],
      w: lerp(0.05, 0.09, draw()) * scale,
      h: lerp(0.04, 0.07, draw()) * scale,
      mark: MARK.puff,
      row: R.lamp,
      tone: lerp(0.04, 0.32, draw()),
      face: 1,
      seed: draw(),
    });
  }
}

/** Recessed brick arch tunnel, open firebox cavity, and glowing ember bed (cold ash at age 3..4). */
function buildFireboxArch(
  paint: Paint,
  draw: Draw,
  hearthY: number,
  mouthZ: number,
  scale: number,
  age: Age,
  lamps: Lamp[],
): void {
  const tunnelD = 0.42 * scale;
  const tunnelZ = mouthZ - 0.04 * scale;
  // Left & right brick jamb cheek walls framing a true open firebox cavity.
  for (const side of [-1, 1]) {
    paint.built.box(
      [side * 0.23 * scale, hearthY + 0.14 * scale, tunnelZ],
      [0.13 * scale, 0.28 * scale, tunnelD],
      R.clay,
      -0.06,
    );
  }
  // Recessed soot-blackened firebox back wall and hearth floor inside the tunnel.
  paint.built.box(
    [0, hearthY + 0.19 * scale, tunnelZ - tunnelD * 0.42],
    [0.36 * scale, 0.36 * scale, 0.06 * scale],
    R.dark,
    -0.2,
  );
  paint.built.box(
    [0, hearthY + 0.025 * scale, tunnelZ],
    [0.34 * scale, 0.05 * scale, tunnelD * 0.88],
    R.dark,
    -0.16,
  );
  // Radial brick barrel vault voussoirs arching cleanly over the open mouth.
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * Math.PI;
    const vx = Math.cos(a) * 0.22 * scale;
    const vy = hearthY + 0.2 * scale + Math.sin(a) * 0.21 * scale;
    const pose = new Matrix4()
      .makeTranslation(vx, vy, tunnelZ + 0.02 * scale)
      .multiply(new Matrix4().makeRotationZ(a - Math.PI / 2));
    paint.wood.add(
      boxOf(0.095 * scale, 0.11 * scale, tunnelD * 1.04),
      i % 2 === 0 ? R.rosy : R.clay,
      -0.04 + wobble(draw, 0.08),
      pose,
    );
  }
  buildEmberBed(
    paint,
    draw,
    hearthY,
    tunnelZ - 0.04 * scale,
    mouthZ,
    scale,
    age,
    lamps,
  );
}

/** Domed terracotta/plaster oven vault, recessed arched brick throat, chimney flue, and glowing hearth. */
function buildOvenDome(
  paint: Paint,
  draw: Draw,
  scale: number,
  age: Age,
  decay: number,
  lamps: Lamp[],
): Vec3 {
  const hearthY = 0.88 * scale;
  const domeR = 0.58 * scale;
  const outline: readonly (readonly [number, number])[] = [
    [domeR * 1.04, 0],
    [domeR, 0.18 * scale],
    [domeR * 0.9, 0.42 * scale],
    [domeR * 0.68, 0.64 * scale],
    [domeR * 0.36, 0.78 * scale],
    [0.02, 0.84 * scale],
  ];
  const domeRow = age >= 4 ? R.earth : R.clay;
  paint.wood.add(
    turnedOf(outline, 14).shifted(0, hearthY, -0.05 * scale),
    domeRow,
    -0.02 - decay * 0.08,
  );
  const mouthZ = domeR * 0.92;
  buildFireboxArch(paint, draw, hearthY, mouthZ, scale, age, lamps);
  // Tapered brick flue chimney rising from the front throat.
  const flueH = 1.05 * scale * (age >= 4 ? 0.65 : 1);
  const flueZ = mouthZ * 0.68;
  const flueTilt = new Matrix4()
    .makeTranslation(0, hearthY + 0.42 * scale, flueZ)
    .multiply(new Matrix4().makeRotationZ(decay * wobble(draw, 0.14)));
  paint.wood.add(
    cylinderOf(0.11 * scale, 0.16 * scale, flueH, 8).shifted(0, flueH * 0.5, 0),
    R.clay,
    -0.04,
    flueTilt,
  );
  if (age < 4) {
    paint.wood.add(
      cylinderOf(0.12 * scale, 0.095 * scale, 0.18 * scale, 8).shifted(
        0,
        flueH + 0.08 * scale,
        0,
      ),
      R.ochre,
      0.04,
      flueTilt,
    );
  }
  const flueMouth = new Vector3(0, flueH + (age < 4 ? 0.17 * scale : 0), 0)
    .applyMatrix4(flueTilt)
    .toArray();
  // Painterly plaster/soot brushwork over the dome.
  for (let i = 0; i < 18; i++) {
    const a = draw() * TAU;
    const h = draw() * 0.72 * scale;
    const r =
      domeR * Math.sqrt(Math.max(0.05, 1 - (h / (0.84 * scale)) ** 2)) + 0.02;
    paint.bags.solids.add({
      p: [Math.sin(a) * r, hearthY + h, -0.05 * scale + Math.cos(a) * r],
      n: [Math.sin(a), 0.45, Math.cos(a)],
      dir: [Math.cos(a), 0, -Math.sin(a)],
      w: 0.16 * scale,
      h: 0.07 * scale,
      mark: MARK.blot,
      row: draw() < 0.6 ? R.rosy : R.ochre,
      tone: -0.06 + wobble(draw, 0.1),
      face: 0,
      lift: 0.01,
      seed: draw(),
    });
  }
  return flueMouth;
}

/** One coopered oak barrel with curved stave profile and forged-iron hoops. */
function addBarrel(
  paint: Paint,
  draw: Draw,
  at: Vec3,
  radius: number,
  height: number,
  isLying: boolean,
  decay: number,
): void {
  const outline: readonly (readonly [number, number])[] = [
    [radius * 0.82, 0],
    [radius * 0.96, height * 0.24],
    [radius, height * 0.5],
    [radius * 0.96, height * 0.76],
    [radius * 0.82, height],
    [0, height],
  ];
  const pose = new Matrix4()
    .makeTranslation(...at)
    .multiply(new Matrix4().makeRotationY(draw() * TAU))
    .multiply(
      new Matrix4().makeRotationZ(
        isLying ? Math.PI / 2 : decay * wobble(draw, 0.18),
      ),
    );
  paint.wood.add(turnedOf(outline, 12), R.timber, -0.04 - decay * 0.06, pose);
  for (const frac of [0.16, 0.36, 0.64, 0.84]) {
    const r = radius * lerp(0.84, 1.01, Math.sin(frac * Math.PI));
    const hoop = torusOf(r, 0.014, 5, 12)
      .turnedX(Math.PI / 2)
      .shifted(0, height * frac, 0);
    paint.wood.add(hoop, R.dark, 0.08, pose);
  }
}

/** Builds a domed brick baking oven with chimney and stacked oak barrels. */
export function brickOven(asked: BrickOvenAsked, parts: Parts): Form {
  const { weight, age, rand } = asked;
  const seed = Math.floor(rand.fork("brick-oven").next() * 1e6);
  const draw = drawsFrom(seed * 157 + 37);
  const paint = new Paint(parts);
  const decay = DECAY[age];
  const scale = WEIGHT_SCALE[weight];
  const lamps: Lamp[] = [];
  layCobblePad(paint, draw, 1.48 * scale, decay);
  buildHearthBase(paint, draw, scale, age);
  const flueMouth = buildOvenDome(paint, draw, scale, age, decay, lamps);
  // Cluster of 2..4 coopered oak barrels flanking the oven.
  const bR = 0.25 * scale;
  const bH = 0.68 * scale;
  const spots: readonly { readonly p: Vec3; readonly lying: boolean }[] = [
    { p: [0.98 * scale, 0, 0.22 * scale], lying: false },
    { p: [1.14 * scale, 0, -0.34 * scale], lying: false },
    { p: [-0.96 * scale, bR, 0.18 * scale], lying: true },
    { p: [1.06 * scale, bH, -0.06 * scale], lying: false },
  ];
  const barrelCount = Math.min(spots.length, 2 + Math.floor(weight / 2));
  const solids: (Post | Block)[] = [
    {
      at: [0, 0.9 * scale, 0],
      half: [0.72 * scale, 0.9 * scale, 0.78 * scale],
      turn: 0,
    },
  ];
  for (let i = 0; i < barrelCount; i++) {
    const spot = spots[i] as (typeof spots)[number];
    if (age >= 4 && i === barrelCount - 1) continue;
    addBarrel(paint, draw, spot.p, bR, bH, spot.lying, decay);
    solids.push({
      at: [spot.p[0], 0, spot.p[2]],
      radius: bR + 0.06,
      height: bH,
    });
  }
  if (age >= 2) {
    for (let i = 0; i < (age >= 4 ? 6 : 2); i++) {
      paint.part("fixture/moss-cushion", i % 6, mossCushion, {
        bag: "leaves",
        p: [wobble(draw, 1.1 * scale), 0.92 * scale, wobble(draw, 0.9 * scale)],
        turn: draw() * TAU,
        size: lerp(0.18, 0.32, decay),
        full: lerp(0.45, 1, decay),
        row: R.moss,
        tone: -0.08,
      });
    }
  }
  dressFoot(paint, draw, 1.52 * scale, age, 6 + weight * 2, R.gold);
  return {
    ...finishFixture(paint, weight, solids, {
      sink: 0.05,
      drape: 0.4,
      lamps,
      frontPad: 1.3,
    }),
    ...(age <= 2 ? { chimneys: [flueMouth] } : {}),
  };
}
