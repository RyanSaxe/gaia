// Visual variants for working-yard garden props: hives, bench, woodpile, barrow.
// Default "classic" continues using work.ts byte-identically; these painters
// provide two distinct handcrafted styles per prop.

import { TAU, type Vec3, drawsFrom, lerp, oneOf } from "@gaia/numbers";
import { wobble } from "../beds/chance.ts";
import {
  boxOf,
  coneOf,
  cylinderOf,
  sphereOf,
  torusOf,
  turnedOf,
} from "../bodies.ts";
import { R } from "../paint/light.ts";
import { Matrix4 } from "../three.ts";
import {
  DECAY,
  flowerTuft,
  leafSpray,
  mossCushion,
  roughBlock,
} from "../wayfinding/shared.ts";
import { MIDDLE, type Yard, standIn, turf, wildAt } from "./yard.ts";

/** Top plate beams and three sloped rafters supporting a lean-to shed roof. */
function buildLeanToFrame(
  paint: Yard["firm"]["paint"],
  w: number,
  backZ: number,
  frontZ: number,
  backY: number,
  frontY: number,
): void {
  paint.built.bar(
    [-w * 0.52, backY, backZ],
    [w * 0.52, backY, backZ],
    [0.075, 0.075],
    R.timber,
    -0.04,
  );
  paint.built.bar(
    [-w * 0.52, frontY, frontZ],
    [w * 0.52, frontY, frontZ],
    [0.075, 0.075],
    R.timber,
    -0.04,
  );
  for (const rx of [-w * 0.48, 0, w * 0.48]) {
    paint.built.bar(
      [rx, backY + 0.04, backZ - 0.08],
      [rx, frontY - 0.02, frontZ + 0.1],
      [0.065, 0.075],
      R.timber,
      -0.03,
    );
  }
}

/** Hives variant "roofed": timber lean-to bee shelter with shingled roof & painted boxes. */
export function hivesRoofed(yard: Yard, seed: number): void {
  const { age } = yard;
  const draw = drawsFrom(seed + 101);
  const decay = DECAY[age];
  standIn(yard, MIDDLE, (site) => {
    const { paint } = site;
    const w = 1.95;
    for (const sx of [-w * 0.48, w * 0.48]) {
      paint.built.bar(
        [sx, -0.15, -0.38],
        [sx, 1.56, -0.38],
        [0.09, 0.09],
        R.timber,
        -0.05,
      );
      paint.built.bar(
        [sx, -0.15, 0.36],
        [sx, 1.32, 0.36],
        [0.09, 0.09],
        R.timber,
        -0.05,
      );
    }
    // Shared bench shelf holding 3 painted hives.
    paint.built.box([0, 0.42, 0], [w, 0.07, 0.68], R.timber, 0.02);
    const colors = [R.sky, R.ochre, R.rosy] as const;
    for (let i = 0; i < 3; i++) {
      if (age >= 4 && i === 2) continue;
      const hx = (i - 1) * 0.58;
      const tilt = decay * wobble(draw, 0.16);
      const row = age >= 4 ? R.bone : (colors[i] as number);
      paint.built.box([hx, 0.68, 0], [0.42, 0.44, 0.42], row, -0.02, {
        roll: tilt,
      });
      paint.built.box([hx, 0.93, 0], [0.48, 0.06, 0.48], R.slate, 0.04, {
        roll: tilt,
      });
      paint.built.box([hx, 0.52, 0.23], [0.22, 0.04, 0.08], R.timber, 0.05, {
        roll: tilt,
      });
    }
    buildLeanToFrame(paint, w, -0.38, 0.36, 1.54, 1.3);
    // Sloped lean-to shingled roof over the bee bench.
    const cols = 7;
    for (let i = 0; i < cols; i++) {
      if (age >= 4 && draw() < 0.28) continue;
      const x = lerp(-w * 0.52, w * 0.52, (i + 0.5) / cols);
      const pose = new Matrix4()
        .makeTranslation(x, 1.48, 0)
        .multiply(
          new Matrix4().makeRotationX(0.32 + decay * wobble(draw, 0.08)),
        );
      paint.wood.add(
        boxOf(w / cols + 0.02, 0.045, 0.98),
        R.clay,
        -0.02 + wobble(draw, 0.08),
        pose,
      );
    }
    if (age <= 2) {
      paint.part("fixture/flower-tuft", 2, flowerTuft, {
        bag: "bloom",
        p: [0, 0, 0.56],
        turn: draw() * TAU,
        size: 0.55,
        full: lerp(1, 0.5, age / 2),
        row: R.violet,
        tone: 0.04,
      });
    }
  });
  turf(yard, { ...MIDDLE, n: 14, wide: 0.9, wild: wildAt(age) });
}

/** Hives variant "skeps": woven straw skeps on tripod log stools with conical rain hackles. */
export function hivesSkeps(yard: Yard, seed: number): void {
  const { age } = yard;
  const draw = drawsFrom(seed + 109);
  const decay = DECAY[age];
  standIn(yard, MIDDLE, (site) => {
    const { paint } = site;
    const spots: readonly Vec3[] = [
      [-0.56, 0, -0.18],
      [0.12, 0, 0.24],
      [0.64, 0, -0.22],
    ];
    for (const [i, [x, , z]] of spots.entries()) {
      if (age >= 4 && i === 2) continue;
      // Round log stump stool.
      paint.wood.add(
        cylinderOf(0.24, 0.28, 0.42, 10).shifted(x, 0.16, z),
        R.bark,
        -0.06,
      );
      paint.wood.add(
        cylinderOf(0.29, 0.29, 0.04, 12).shifted(x, 0.39, z),
        R.timber,
        0.04,
      );
      const tilt = decay * wobble(draw, 0.22);
      const pose = new Matrix4()
        .makeTranslation(x, 0.41, z)
        .multiply(new Matrix4().makeRotationZ(tilt));
      const skepOutline: readonly (readonly [number, number])[] = [
        [0.24, 0],
        [0.26, 0.14],
        [0.22, 0.32],
        [0.12, 0.44],
        [0.01, 0.48],
      ];
      paint.wood.add(
        turnedOf(skepOutline, 12),
        R.thatch,
        0.02 - decay * 0.08,
        pose,
      );
      // Conical straw rain-hackle bonnet perched over the skep.
      paint.wood.add(
        coneOf(0.36, 0.3, 12).shifted(0, 0.46, 0),
        R.straw,
        0.05 - decay * 0.1,
        pose,
      );
      paint.wood.add(
        boxOf(0.1, 0.05, 0.04).shifted(0, 0.06, 0.24),
        R.dark,
        -0.06,
        pose,
      );
    }
    if (age <= 2) {
      paint.part("fixture/flower-tuft", 3, flowerTuft, {
        bag: "bloom",
        p: [-0.2, 0, 0.52],
        turn: draw() * TAU,
        size: 0.48,
        full: 0.9,
        row: R.gold,
        tone: 0.06,
      });
    }
  });
  turf(yard, { ...MIDDLE, n: 14, wide: 0.85, wild: wildAt(age) });
}

/** Bench variant "stone": carved honey-stone slab seat on scrolled stone consoles. */
export function benchStone(yard: Yard, seed: number): void {
  const { age } = yard;
  const draw = drawsFrom(seed + 127);
  const decay = DECAY[age];
  standIn(yard, MIDDLE, (site) => {
    const { paint } = site;
    const tilt = decay * wobble(draw, 0.12);
    const slabPose = new Matrix4()
      .makeTranslation(0, 0.46, 0)
      .multiply(new Matrix4().makeRotationZ(tilt));
    roughBlock(
      paint,
      draw,
      slabPose,
      [1.46, 0.11, 0.48],
      R.ochre,
      0.05,
      0.025,
      0.08,
    );
    for (const side of [-1, 1]) {
      const legPose = new Matrix4().makeTranslation(side * 0.5, 0.2, 0);
      roughBlock(
        paint,
        draw,
        legPose,
        [0.18, 0.42, 0.42],
        R.stone,
        -0.04,
        0.03,
        0.06,
      );
      roughBlock(
        paint,
        draw,
        new Matrix4().makeTranslation(side * 0.5, 0.04, 0),
        [0.28, 0.1, 0.52],
        R.stone,
        -0.08,
        0.03,
        0.1,
      );
    }
    if (age >= 2) {
      paint.part("fixture/moss-cushion", 1, mossCushion, {
        bag: "leaves",
        p: [0.35, 0.52, 0.02],
        turn: draw() * TAU,
        size: lerp(0.18, 0.3, decay),
        full: lerp(0.5, 1, decay),
        row: R.moss,
        tone: -0.06,
      });
    }
  });
  turf(yard, { ...MIDDLE, n: 12, wide: 0.65, wild: wildAt(age) });
}

/** Drapes airy overlapping climbing rose foliage and blossoms over a bench arbor. */
function dressArborVines(
  paint: Yard["firm"]["paint"],
  draw: () => number,
  halfX: number,
  age: Yard["age"],
  decay: number,
): void {
  const sprays = age >= 4 ? 4 : 8;
  for (let i = 0; i < sprays; i++) {
    const a = lerp(0.1, Math.PI - 0.1, i / Math.max(1, sprays - 1));
    const px = Math.cos(a) * (halfX + 0.04);
    const py = 1.6 + Math.sin(a) * 0.58;
    paint.part("fixture/leaf-spray", i % 6, leafSpray, {
      bag: "leaves",
      p: [px, py, wobble(draw, 0.28)],
      turn: draw() * TAU,
      size: 0.34,
      full: lerp(1, 0.45, decay),
      row: age >= 4 ? R.rust : R.leaf,
      tone: -0.02,
    });
    if (age <= 2 && i % 2 === 0) {
      paint.part("fixture/flower-tuft", i % 6, flowerTuft, {
        bag: "bloom",
        p: [px, py + 0.06, 0.14],
        turn: draw() * TAU,
        size: 0.34,
        full: lerp(1, 0.5, age / 2),
        row: R.rose,
        tone: 0.06,
      });
    }
  }
}

/** Bench variant "arbor": wooden garden bench framed by a timber rose-arbor arch. */
export function benchArbor(yard: Yard, seed: number): void {
  const { age } = yard;
  const draw = drawsFrom(seed + 131);
  const decay = DECAY[age];
  standIn(yard, MIDDLE, (site) => {
    const { paint } = site;
    const halfX = 0.72;
    for (const side of [-1, 1]) {
      const x = side * halfX;
      for (const sz of [-0.26, 0.26]) {
        paint.built.bar(
          [x, -0.15, sz],
          [x, 1.62, sz],
          [0.075, 0.075],
          R.timber,
          -0.05,
        );
      }
      for (const y of [0.78, 1.15, 1.48]) {
        paint.built.bar(
          [x, y, -0.26],
          [x, y, 0.26],
          [0.035, 0.035],
          R.timber,
          -0.02,
        );
      }
    }
    for (let i = 0; i < 8; i++) {
      const a0 = (i / 8) * Math.PI;
      const a1 = ((i + 1) / 8) * Math.PI;
      for (const sz of [-0.26, 0.26]) {
        paint.built.bar(
          [Math.cos(a0) * halfX, 1.62 + Math.sin(a0) * 0.55, sz],
          [Math.cos(a1) * halfX, 1.62 + Math.sin(a1) * 0.55, sz],
          [0.06, 0.06],
          R.timber,
          -0.02,
        );
      }
    }
    paint.built.box([0, 0.44, 0.04], [halfX * 1.9, 0.06, 0.38], R.timber, 0.04);
    if (age < 4) {
      paint.built.box(
        [0, 0.76, -0.18],
        [halfX * 1.88, 0.28, 0.04],
        R.timber,
        0.02,
      );
    }
    dressArborVines(paint, draw, halfX, age, decay);
  });
  turf(yard, { ...MIDDLE, n: 12, wide: 0.7, wild: wildAt(age) });
}

/** Woodpile variant "roofed": timber firewood shed with sloped shingle roof. */
export function woodpileRoofed(yard: Yard, seed: number): void {
  const { age } = yard;
  const draw = drawsFrom(seed + 137);
  const decay = DECAY[age];
  standIn(yard, MIDDLE, (site) => {
    const { paint } = site;
    const w = 1.65;
    for (const sx of [-w * 0.48, w * 0.48]) {
      paint.built.bar(
        [sx, -0.15, -0.34],
        [sx, 1.6, -0.34],
        [0.09, 0.09],
        R.timber,
        -0.05,
      );
      paint.built.bar(
        [sx, -0.15, 0.34],
        [sx, 1.36, 0.34],
        [0.09, 0.09],
        R.timber,
        -0.05,
      );
      for (const y of [0.42, 0.84, 1.2]) {
        paint.built.bar(
          [sx, y, -0.34],
          [sx, y, 0.34],
          [0.04, 0.06],
          R.timber,
          -0.03,
        );
      }
    }
    // Neatly stacked cords of firewood inside the shed.
    const layers = Math.max(2, 6 - age);
    for (let j = 0; j < layers; j++) {
      for (let i = 0; i < 8; i++) {
        if (age >= 3 && draw() < 0.25) continue;
        const x = lerp(-w * 0.4, w * 0.4, (i + 0.5) / 8);
        const y = 0.1 + j * 0.15;
        const log = cylinderOf(0.068, 0.072, 0.56, 7)
          .turnedX(Math.PI / 2)
          .shifted(x, y, 0);
        paint.wood.add(log, R.bark, -0.06 + wobble(draw, 0.08));
        paint.wood.add(
          cylinderOf(0.064, 0.064, 0.015, 7)
            .turnedX(Math.PI / 2)
            .shifted(x, y, 0.285),
          R.thatch,
          0.04,
        );
      }
    }
    buildLeanToFrame(paint, w, -0.34, 0.34, 1.58, 1.34);
    // Sloped shed roof boards pitching toward the front with generous eaves overhang.
    for (let i = 0; i < 6; i++) {
      if (age >= 4 && draw() < 0.28) continue;
      const x = lerp(-w * 0.54, w * 0.54, (i + 0.5) / 6);
      const pose = new Matrix4()
        .makeTranslation(x, 1.5, 0.02)
        .multiply(
          new Matrix4().makeRotationX(0.33 + decay * wobble(draw, 0.08)),
        );
      paint.wood.add(
        boxOf(w / 6 + 0.03, 0.045, 1.04),
        R.clay,
        -0.04 + wobble(draw, 0.08),
        pose,
      );
    }
  });
  turf(yard, { ...MIDDLE, n: 14, wide: 0.85, wild: wildAt(age) });
}

/** Woodpile variant "roundstack": traditional Holzhausen circular beehive log tower. */
export function woodpileRoundstack(yard: Yard, seed: number): void {
  const { age } = yard;
  const draw = drawsFrom(seed + 149);
  const decay = DECAY[age];
  standIn(yard, MIDDLE, (site) => {
    const { paint } = site;
    const layers = Math.max(3, 7 - age);
    const baseR = 0.72;
    for (let l = 0; l < layers; l++) {
      const y = 0.08 + l * 0.145;
      const r = baseR * lerp(1, 0.88, l / Math.max(1, layers - 1));
      const count = 12;
      for (let i = 0; i < count; i++) {
        if (age >= 4 && draw() < 0.25) continue;
        const a = ((i + (l % 2) * 0.5) / count) * TAU;
        const pose = new Matrix4()
          .makeTranslation(Math.cos(a) * r * 0.65, y, Math.sin(a) * r * 0.65)
          .multiply(new Matrix4().makeRotationY(-a))
          .multiply(new Matrix4().makeRotationZ(Math.PI / 2 + 0.14));
        paint.wood.add(
          cylinderOf(0.065, 0.072, 0.52, 7),
          R.bark,
          -0.06 + wobble(draw, 0.08),
          pose,
        );
        paint.wood.add(
          cylinderOf(0.062, 0.062, 0.014, 7).shifted(0, 0.265, 0),
          R.thatch,
          0.05,
          pose,
        );
      }
    }
    // Conical bark-shingle rain cap crowning the beehive stack.
    paint.wood.add(
      coneOf(baseR * 1.04, 0.42, 12).shifted(0, layers * 0.145 + 0.22, 0),
      R.timber,
      -0.05 - decay * 0.06,
    );
  });
  turf(yard, { ...MIDDLE, n: 14, wide: 0.85, wild: wildAt(age) });
}

/** Shared wooden barrow chassis used by barrow variants. */
function buildBarrowChassis(
  yard: Yard,
  seed: number,
): { readonly paint: Yard["firm"]["paint"]; readonly draw: () => number } {
  const { paint } = yard.firm;
  const draw = drawsFrom(seed);
  for (const e of [-1, 1]) {
    paint.built.bar(
      [e * 0.16, 0.26, 0.64],
      [e * 0.3, 0.46, -0.82],
      [0.05, 0.05],
      R.timber,
      0.02,
    );
    paint.built.bar(
      [e * 0.24, 0.4, -0.3],
      [e * 0.26, -0.02, -0.34],
      [0.045, 0.045],
      R.timber,
      -0.05,
    );
  }
  // Recessed wooden barrow bed: floor plank + four enclosing side walls.
  paint.built.box([0, 0.32, 0.06], [0.54, 0.04, 0.84], R.timber, -0.05);
  for (const side of [-1, 1]) {
    paint.built.box(
      [side * 0.26, 0.44, 0.06],
      [0.04, 0.22, 0.86],
      R.timber,
      -0.02,
    );
  }
  paint.built.box([0, 0.44, 0.47], [0.56, 0.22, 0.04], R.timber, -0.01);
  paint.built.box([0, 0.44, -0.35], [0.56, 0.22, 0.04], R.timber, -0.03);
  paint.wood.add(
    torusOf(0.19, 0.03, 6, 14)
      .turnedY(Math.PI / 2)
      .shifted(0, 0.2, 0.72),
    R.timber,
    -0.08,
  );
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI;
    paint.built.bar(
      [0, 0.2 - Math.cos(a) * 0.18, 0.72 - Math.sin(a) * 0.18],
      [0, 0.2 + Math.cos(a) * 0.18, 0.72 + Math.sin(a) * 0.18],
      [0.024, 0.024],
      R.timber,
      0,
    );
  }
  return { paint, draw };
}

/** Barrow variant "harvest": wooden wheelbarrow piled with golden pumpkins & red apples. */
export function barrowHarvest(yard: Yard, seed: number): void {
  const { age } = yard;
  const { paint, draw } = buildBarrowChassis(yard, seed + 157);
  if (age <= 3) {
    // Plump ribbed harvest pumpkins & bright red apples mounded inside the recessed bed.
    const pumpkins: readonly Vec3[] = [
      [-0.1, 0.48, 0.14],
      [0.12, 0.46, -0.08],
      [-0.04, 0.52, -0.16],
    ];
    for (const [i, [x, y, z]] of pumpkins.entries()) {
      if (age === 3 && i === 2) continue;
      const r = lerp(0.13, 0.16, draw());
      const row = i % 2 === 0 ? R.coral : R.gold;
      paint.wood.add(
        sphereOf(r, 10, 7).scaled(1.1, 0.76, 1.1).shifted(x, y, z),
        row,
        0.02,
      );
      paint.wood.add(
        cylinderOf(0.015, 0.022, 0.07, 5).shifted(x, y + r * 0.78, z),
        R.bark,
        -0.06,
      );
    }
    for (let i = 0; i < 6; i++) {
      paint.wood.add(
        sphereOf(0.048, 7, 5).shifted(
          wobble(draw, 0.34),
          0.42 + draw() * 0.14,
          0.06 + wobble(draw, 0.52),
        ),
        oneOf([R.poppy, R.coral, R.gold], draw),
        0.04,
      );
    }
  }
  turf(yard, { ...MIDDLE, n: 10, wide: 0.45, wild: wildAt(age) });
}

/** Barrow variant "planter": terracotta pots with blooms and a wooden spade leaning on the handle. */
export function barrowPlanter(yard: Yard, seed: number): void {
  const { age } = yard;
  const { paint, draw } = buildBarrowChassis(yard, seed + 167);
  // Three clay terracotta pots standing on the recessed barrow floor.
  const pots: readonly Vec3[] = [
    [-0.1, 0.43, 0.2],
    [0.1, 0.43, 0.1],
    [0, 0.43, -0.14],
  ];
  const potColors = [R.coral, R.rose, R.gold] as const;
  for (const [i, [x, y, z]] of pots.entries()) {
    paint.wood.add(
      cylinderOf(0.11, 0.075, 0.18, 9).shifted(x, y, z),
      R.clay,
      0.02,
    );
    paint.wood.add(
      cylinderOf(0.12, 0.115, 0.032, 9).shifted(x, y + 0.085, z),
      R.clay,
      0.06,
    );
    if (age <= 2) {
      paint.part("fixture/flower-tuft", i % 6, flowerTuft, {
        bag: "bloom",
        p: [x, y + 0.08, z],
        turn: draw() * TAU,
        size: 0.34,
        full: lerp(1, 0.5, age / 2),
        row: potColors[i] as number,
        tone: 0.04,
      });
    }
  }
  // Long-handled wooden garden spade leaning across the back rail.
  paint.built.bar(
    [0.36, 0.02, -0.44],
    [0.16, 1.12, -0.68],
    [0.032, 0.032],
    R.timber,
    0.04,
  );
  paint.wood.add(
    boxOf(0.18, 0.22, 0.025).shifted(0.37, 0.1, -0.42),
    R.lead,
    0.04,
  );
  turf(yard, { ...MIDDLE, n: 10, wide: 0.45, wild: wildAt(age) });
}
