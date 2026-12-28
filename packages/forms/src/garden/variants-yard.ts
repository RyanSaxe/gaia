// Visual variants for yard & planting garden props: well, washing, vegetables,
// and apple tree. Default "classic" keeps existing painters byte-identical.

import { TAU, type Vec3, drawsFrom, lerp } from "@gaia/numbers";
import { wobble } from "../beds/chance.ts";
import { boxOf, coneOf, cylinderOf, sphereOf, turnedOf } from "../bodies.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { tubeOf } from "../tube.ts";
import { Matrix4 } from "../three.ts";
import {
  DECAY,
  flowerTuft,
  layCobblePad,
  leafSpray,
  mossCushion,
  roughBlock,
} from "../wayfinding/shared.ts";
import { appleTree } from "./apple.ts";
import { MIDDLE, type Yard, standIn, turf, wildAt } from "./yard.ts";

/** Well variant "hipped": stone-pillar wellhead with hipped clay-tile roof & side water trough. */
export function wellHipped(yard: Yard, seed: number): void {
  const { age } = yard;
  const draw = drawsFrom(seed + 211);
  const decay = DECAY[age];
  standIn(yard, MIDDLE, (site) => {
    const { paint } = site;
    layCobblePad(paint, draw, 1.05, decay);
    // Octagonal dressed-stone well curb & dark water disc.
    paint.wood.add(
      cylinderOf(0.68, 0.72, 0.72, 8).shifted(0, 0.34, 0),
      R.ochre,
      -0.02,
    );
    paint.wood.add(
      cylinderOf(0.74, 0.74, 0.1, 8).shifted(0, 0.74, 0),
      R.stone,
      0.05,
    );
    paint.wood.add(
      cylinderOf(0.52, 0.52, 0.04, 12).shifted(0, 0.64, 0),
      R.water,
      -0.18,
    );
    // Four sturdy stone-and-timber corner pillars carrying a hipped clay-tile pyramid roof.
    for (const sx of [-0.52, 0.52]) {
      for (const sz of [-0.52, 0.52]) {
        const isBroken = age >= 4 && sx > 0 && sz > 0;
        const topY = isBroken ? 1.24 : 1.88;
        const leanX = age >= 4 ? wobble(draw, 0.16) : 0;
        const leanZ = age >= 4 ? wobble(draw, 0.16) : 0;
        paint.built.bar(
          [sx, 0.74, sz],
          [sx + leanX, topY, sz + leanZ],
          [0.1, 0.1],
          R.timber,
          -0.04,
        );
      }
    }
    if (age < 4) {
      paint.wood.add(
        coneOf(1.12, 0.78, 4)
          .turnedY(Math.PI / 4)
          .shifted(0, 2.24, 0),
        R.clay,
        -0.02 - decay * 0.08,
      );
      paint.wood.add(
        cylinderOf(0.05, 0.05, 1.24, 8)
          .turnedZ(Math.PI / 2)
          .shifted(0, 1.32, 0),
        R.dark,
        0.06,
      );
      paint.wood.add(
        cylinderOf(0.13, 0.1, 0.22, 10).shifted(0.04, 0.96, 0),
        R.timber,
        0.04,
      );
    } else {
      // Fallen eaves tie-beam and weathered post stub resting on the cobbles in ruin.
      paint.built.bar(
        [-0.78, 0.06, 0.74],
        [0.42, 0.08, 0.96],
        [0.09, 0.09],
        R.timber,
        -0.1,
      );
    }
    // Hollowed stone side drinking trough.
    roughBlock(
      paint,
      draw,
      new Matrix4().makeTranslation(0.95, 0.2, 0.18),
      [0.46, 0.38, 0.72],
      R.stone,
      -0.04,
      0.03,
      0.06,
    );
    paint.built.box(
      [0.95, 0.36, 0.18],
      [0.32, 0.04, 0.56],
      age >= 4 ? R.earth : R.water,
      -0.08,
    );
  });
  turf(yard, { ...MIDDLE, n: 16, wide: 0.95, wild: wildAt(age) });
}

/** Well variant "pump": cast-iron village pitcher pump on cobbled pad pouring into a stone trough. */
export function wellPump(yard: Yard, seed: number): void {
  const { age } = yard;
  const draw = drawsFrom(seed + 223);
  const decay = DECAY[age];
  standIn(yard, MIDDLE, (site) => {
    const { paint } = site;
    layCobblePad(paint, draw, 0.96, decay);
    const tilt = new Matrix4().makeRotationZ(decay * wobble(draw, 0.18));
    // Fluted cast-iron pump column & domed cap.
    const pumpOutline: readonly (readonly [number, number])[] = [
      [0.2, -0.04],
      [0.16, 0.14],
      [0.11, 0.28],
      [0.11, 0.86],
      [0.14, 0.94],
      [0.12, 1.18],
      [0.16, 1.26],
      [0.08, 1.38],
      [0.01, 1.44],
    ];
    paint.wood.add(
      turnedOf(pumpOutline, 10),
      R.dark,
      0.06 - decay * 0.08,
      tilt,
    );
    // Projecting curved spout + long iron pump handle lever.
    paint.wood.bar(
      [0, 0.98, 0.08],
      [0, 0.9, 0.42],
      [0.06, 0.06],
      R.dark,
      0.08,
      tilt,
    );
    paint.wood.bar(
      [0, 1.1, -0.1],
      [0, 0.68, -0.58],
      [0.042, 0.042],
      R.dark,
      0.08,
      tilt,
    );
    // Hollowed stone basin trough catching the spout stream.
    roughBlock(
      paint,
      draw,
      new Matrix4().makeTranslation(0, 0.24, 0.48),
      [0.76, 0.44, 0.56],
      R.stone,
      -0.03,
      0.035,
      0.08,
    );
    paint.built.box(
      [0, 0.43, 0.48],
      [0.6, 0.04, 0.4],
      age >= 4 ? R.moss : R.water,
      -0.04,
    );
    if (age <= 2) {
      paint.wood.bar(
        [0, 0.88, 0.42],
        [0, 0.46, 0.44],
        [0.022, 0.022],
        R.foam,
        0.14,
        tilt,
      );
    }
    if (age >= 2) {
      paint.part("fixture/moss-cushion", 2, mossCushion, {
        bag: "leaves",
        p: [0.24, 0.46, 0.48],
        turn: draw() * TAU,
        size: lerp(0.16, 0.28, decay),
        full: lerp(0.5, 1, decay),
        row: R.moss,
        tone: -0.08,
      });
    }
  });
  turf(yard, { ...MIDDLE, n: 14, wide: 0.85, wild: wildAt(age) });
}

/** Washing variant "quilt": folding wooden drying horse draped with a colorful patchwork quilt. */
export function washingQuilt(yard: Yard): void {
  const { age } = yard;
  const decay = DECAY[age];
  standIn(yard, MIDDLE, (site) => {
    const { paint } = site;
    const halfW = 1.05;
    for (const side of [-1, 1]) {
      const x = side * halfW;
      paint.built.bar(
        [x, -0.1, -0.44],
        [x, 1.48, 0],
        [0.06, 0.06],
        R.timber,
        -0.04,
      );
      paint.built.bar(
        [x, -0.1, 0.44],
        [x, 1.48, 0],
        [0.06, 0.06],
        R.timber,
        -0.04,
      );
    }
    for (const y of [0.62, 1.08, 1.46]) {
      paint.built.bar(
        [-halfW - 0.1, y, 0],
        [halfW + 0.1, y, 0],
        [0.045, 0.045],
        R.timber,
        0.02,
      );
    }
    // Colorful patchwork quilt draped over the top rail (solid closed panels).
    if (age < 3) {
      const quiltColors = [
        R.coral,
        R.cream,
        R.sky,
        R.gold,
        R.rose,
        R.ochre,
      ] as const;
      for (const side of [-1, 1]) {
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 4; c++) {
            const qx = lerp(-0.66, 0.66, (c + 0.5) / 4);
            const qy = lerp(1.32, 0.62, (r + 0.5) / 3);
            const qz = side * (0.04 + (r + 0.5) * 0.055);
            const row = quiltColors[(r * 4 + c) % quiltColors.length] as number;
            paint.built.box(
              [qx, qy, qz],
              [0.33, 0.24, 0.025],
              row,
              0.03 - decay * 0.08,
            );
          }
        }
      }
    }
    // Woven wicker laundry basket resting below.
    paint.wood.add(
      cylinderOf(0.26, 0.2, 0.28, 10).shifted(-0.56, 0.14, 0.44),
      R.thatch,
      -0.02,
    );
  });
  turf(yard, { ...MIDDLE, n: 10, wide: 0.8, wild: wildAt(age) });
}

/** Washing variant "sheets": twin laundry lines braced by a center prop pole + wash tub. */
export function washingSheets(yard: Yard, seed: number): void {
  const { age } = yard;
  const draw = drawsFrom(seed + 239);
  const decay = DECAY[age];
  standIn(yard, MIDDLE, (site) => {
    const { paint } = site;
    const half = 1.6;
    for (const side of [-1, 1]) {
      paint.built.bar(
        [side * half, -0.15, 0],
        [side * half, 1.94, 0],
        [0.08, 0.08],
        R.timber,
        -0.04,
      );
      paint.built.bar(
        [side * half, 1.88, -0.34],
        [side * half, 1.88, 0.34],
        [0.06, 0.06],
        R.timber,
        0,
      );
    }
    for (const z of [-0.26, 0.26]) {
      paint.wood.bar(
        [-half, 1.86, z],
        [half, 1.86, z],
        [0.016, 0.016],
        R.white,
        -0.04,
      );
    }
    // Center wooden prop pole propping up the front line.
    paint.built.bar(
      [0.12, -0.08, 0.44],
      [0.06, 1.92, 0.26],
      [0.045, 0.045],
      R.timber,
      -0.02,
    );
    if (age < 3) {
      const sheets: readonly {
        readonly x: number;
        readonly z: number;
        readonly w: number;
        readonly h: number;
        readonly row: number;
      }[] = [
        { x: -0.78, z: -0.26, w: 0.92, h: 1.05, row: R.white },
        { x: 0.56, z: -0.26, w: 0.86, h: 0.98, row: R.sky },
        { x: -0.58, z: 0.26, w: 0.72, h: 0.84, row: R.cream },
        { x: 0.68, z: 0.26, w: 0.66, h: 0.76, row: R.rosy },
      ];
      for (const s of sheets) {
        const pose = new Matrix4()
          .makeTranslation(s.x, 1.84 - s.h * 0.5, s.z + 0.08)
          .multiply(new Matrix4().makeRotationX(-0.18 - wobble(draw, 0.06)));
        paint.wood.add(boxOf(s.w, s.h, 0.022), s.row, 0.04 - decay * 0.1, pose);
      }
    }
    // Round wooden wash tub resting by the left post.
    paint.wood.add(
      cylinderOf(0.28, 0.24, 0.32, 12).shifted(-half + 0.36, 0.16, 0.34),
      R.timber,
      -0.04,
    );
    paint.wood.add(
      cylinderOf(0.25, 0.25, 0.02, 12).shifted(-half + 0.36, 0.29, 0.34),
      R.foam,
      0.06,
    );
  });
  turf(yard, { ...MIDDLE, n: 12, wide: 0.9, wild: wildAt(age) });
}

/** Vegetables variant "pumpkin": log-bordered squash patch with sprawling vines & golden pumpkins. */
export function vegetablesPumpkin(yard: Yard, seed: number): void {
  const { age } = yard;
  const draw = drawsFrom(seed + 251);
  const decay = DECAY[age];
  standIn(yard, MIDDLE, (site) => {
    const { paint } = site;
    const w = 2.8;
    const d = 2.0;
    paint.built.box([0, -0.48, 0], [w + 0.1, 1.0, d + 0.1], R.stone, -0.18);
    paint.built.box([0, -0.14, 0], [w, 0.46, d], R.soil, -0.16);
    // Deep-set rustic split-log edging rails around the pumpkin patch.
    for (const sz of [-1, 1]) {
      paint.wood.add(
        cylinderOf(0.11, 0.11, w + 0.18, 7)
          .turnedZ(Math.PI / 2)
          .shifted(0, 0.04, sz * d * 0.5),
        R.bark,
        -0.06,
      );
    }
    for (const sx of [-1, 1]) {
      paint.wood.add(
        cylinderOf(0.11, 0.11, d + 0.18, 7)
          .turnedX(Math.PI / 2)
          .shifted(sx * w * 0.5, 0.04, 0),
        R.bark,
        -0.06,
      );
    }
    // Sprawling vine leaves across the soil (overlapping leaf sprays, no dark cores).
    const sprays = age >= 4 ? 5 : 10;
    for (let i = 0; i < sprays; i++) {
      paint.part("fixture/leaf-spray", i % 6, leafSpray, {
        bag: "leaves",
        p: [wobble(draw, w * 0.8), 0.16, wobble(draw, d * 0.78)],
        turn: draw() * TAU,
        size: lerp(0.36, 0.52, draw()),
        full: lerp(1, 0.45, decay),
        row: age >= 4 ? R.rust : R.leaf,
        tone: -0.04,
      });
    }
    // Plump golden-orange harvest pumpkins nestled among the broad leaves.
    const count = age >= 4 ? 2 : 7;
    for (let i = 0; i < count; i++) {
      const px = wobble(draw, w * 0.72);
      const pz = wobble(draw, d * 0.68);
      const r = lerp(0.16, 0.26, draw());
      const row = i % 3 === 0 ? R.gold : R.coral;
      paint.wood.add(
        sphereOf(r, 12, 8)
          .scaled(1.12, 0.72, 1.12)
          .shifted(px, 0.09 + r * 0.62, pz),
        row,
        0.02 - decay * 0.12,
      );
      paint.wood.add(
        cylinderOf(0.018, 0.028, 0.09, 5).shifted(px, 0.09 + r * 1.28, pz),
        R.bark,
        -0.06,
      );
    }
  });
  turf(yard, { ...MIDDLE, n: 12, wide: 1.1, wild: wildAt(age) });
}

/** Vegetables variant "herb": stone-edged 4-quarter herb garden with a glazed cold-frame box. */
export function vegetablesHerb(yard: Yard, seed: number): void {
  const { age } = yard;
  const draw = drawsFrom(seed + 257);
  const decay = DECAY[age];
  standIn(yard, MIDDLE, (site) => {
    const { paint } = site;
    const w = 2.6;
    const d = 1.9;
    paint.built.box([0, -0.48, 0], [w + 0.1, 1.0, d + 0.1], R.stone, -0.18);
    paint.built.box([0, -0.14, 0], [w, 0.46, d], R.soil, -0.14);
    // Deep recessed dry-stone border kerbs around all four sides of the herb bed.
    for (let i = 0; i < 8; i++) {
      const x = lerp(-w * 0.48, w * 0.48, (i + 0.5) / 8);
      for (const sz of [-1, 1]) {
        roughBlock(
          paint,
          draw,
          new Matrix4().makeTranslation(x, -0.06, sz * d * 0.5),
          [0.34, 0.42, 0.22],
          R.stone,
          -0.02,
          0.04,
          0.1,
        );
      }
    }
    for (let i = 0; i < 5; i++) {
      const z = lerp(-d * 0.42, d * 0.42, (i + 0.5) / 5);
      for (const sx of [-1, 1]) {
        roughBlock(
          paint,
          draw,
          new Matrix4().makeTranslation(sx * w * 0.5, -0.06, z),
          [0.22, 0.42, 0.34],
          R.stone,
          -0.04,
          0.04,
          0.1,
        );
      }
    }
    // Unlit glazed timber cold-frame box at the back half (uses R.sky so it stays cool at night).
    paint.built.box([0, 0.24, -0.42], [1.32, 0.34, 0.72], R.timber, -0.04);
    const lidPose = new Matrix4()
      .makeTranslation(0, 0.44, -0.42)
      .multiply(new Matrix4().makeRotationX(0.18));
    paint.wood.add(
      boxOf(1.36, 0.045, 0.78),
      age >= 4 ? R.slate : R.sky,
      0.06,
      lidPose,
    );
    // Fragrant herb clumps (lavender, rosemary, golden marigold, sage) in the front quarters.
    const herbs: readonly {
      readonly x: number;
      readonly z: number;
      readonly row: number;
    }[] = [
      { x: -0.78, z: 0.42, row: R.violet },
      { x: -0.22, z: 0.46, row: R.gold },
      { x: 0.32, z: 0.42, row: R.sky },
      { x: 0.84, z: 0.46, row: R.coral },
    ];
    for (const [i, h] of herbs.entries()) {
      paint.part("fixture/flower-tuft", i % 6, flowerTuft, {
        bag: "bloom",
        p: [h.x, 0.08, h.z],
        turn: draw() * TAU,
        size: 0.52,
        full: lerp(1, 0.45, decay),
        row: age >= 4 ? R.earth : h.row,
        tone: 0.04,
      });
    }
  });
  turf(yard, { ...MIDDLE, n: 12, wide: 1.0, wild: wildAt(age) });
}

/** Places wicker apple baskets at the foot of a harvest apple tree. */
function addHarvestBaskets(
  paint: Yard["firm"]["paint"],
  draw: () => number,
  age: Yard["age"],
): void {
  const baskets: readonly Vec3[] = [
    [-0.58, 0, 0.62],
    [-0.14, 0, 0.84],
  ];
  for (const [i, [bx, , bz]] of baskets.entries()) {
    paint.wood.add(
      cylinderOf(0.21, 0.16, 0.28, 10).shifted(bx, 0.14, bz),
      R.thatch,
      -0.03,
    );
    if (age >= 4 || (age === 3 && i > 0)) continue;
    for (let a = 0; a < 7; a++) {
      paint.wood.add(
        sphereOf(0.046, 7, 5).shifted(
          bx + wobble(draw, 0.24),
          0.28 + draw() * 0.08,
          bz + wobble(draw, 0.24),
        ),
        a % 3 === 0 ? R.gold : R.poppy,
        0.05,
      );
    }
  }
}

/** Apple variant "harvest": apple tree with rustic wooden orchard ladder and full apple baskets. */
export function appleHarvest(yard: Yard, seed: number): void {
  appleTree(yard, seed + 17);
  const { age } = yard;
  const draw = drawsFrom(seed + 269);
  standIn(yard, MIDDLE, (site) => {
    const { paint } = site;
    const ladderPose = new Matrix4()
      .makeTranslation(0.76, 0, 0.52)
      .multiply(new Matrix4().makeRotationY(-0.65))
      .multiply(new Matrix4().makeRotationZ(0.28));
    for (const side of [-0.19, 0.19]) {
      paint.built.bar(
        [side, -0.05, 0],
        [side, 2.25, 0],
        [0.05, 0.05],
        R.timber,
        0.02,
        ladderPose,
      );
    }
    for (let r = 0; r < 6; r++) {
      if (age >= 4 && r === 3) continue;
      const y = 0.28 + r * 0.32;
      paint.built.bar(
        [-0.19, y, 0],
        [0.19, y, 0],
        [0.032, 0.032],
        R.timber,
        0.04,
        ladderPose,
      );
    }
    addHarvestBaskets(paint, draw, age);
  });
}

/** Apple variant "blossom": spring blossom apple tree with a hanging wooden rope swing & fallen petals. */
export function appleBlossom(yard: Yard, seed: number): void {
  appleTree(yard, seed + 31);
  const { age } = yard;
  const draw = drawsFrom(seed + 277);
  const decay = DECAY[age];
  standIn(yard, MIDDLE, (site) => {
    const { paint } = site;
    // Stout low horizontal bough extending right to carry the garden swing.
    const limbPts: Vec3[] = [
      [0, 1.48, 0],
      [0.65, 1.72, 0.12],
      [1.36, 1.78, 0.18],
    ];
    paint.wood.add(
      tubeOf(limbPts, (t) => lerp(0.095, 0.045, t), {
        sides: 7,
        uneven: 0.18,
        seed: 42,
      }),
      R.bark,
      -0.07,
    );
    // Rope swing suspended from the bough (one rope snapped & seat hanging askew at age 4).
    const sx = 0.96;
    const sz = 0.16;
    paint.wood.bar(
      [sx - 0.22, 1.75, sz],
      [sx - 0.22, 0.56, sz],
      [0.016, 0.016],
      R.straw,
      -0.02,
    );
    if (age < 4) {
      paint.wood.bar(
        [sx + 0.22, 1.76, sz],
        [sx + 0.22, 0.56, sz],
        [0.016, 0.016],
        R.straw,
        -0.02,
      );
      paint.built.box([sx, 0.56, sz], [0.54, 0.045, 0.22], R.timber, 0.04);
    } else {
      paint.built.box(
        [sx - 0.2, 0.42, sz],
        [0.54, 0.045, 0.22],
        R.timber,
        -0.06,
        { roll: 0.72 },
      );
    }
    // Spring blossom clouds crowning the boughs & pink petals drifted across the grass below.
    if (age <= 2) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        paint.part("fixture/flower-tuft", i % 6, flowerTuft, {
          bag: "bloom",
          p: [Math.cos(a) * 0.95, lerp(1.9, 2.75, draw()), Math.sin(a) * 0.95],
          turn: draw() * TAU,
          size: 0.72,
          full: lerp(1, 0.45, decay),
          row: i % 2 === 0 ? R.blossom : R.rose,
          tone: 0.06,
        });
      }
      for (let i = 0; i < 24; i++) {
        const a = draw() * TAU;
        const d = Math.sqrt(draw()) * 1.65;
        paint.bags.bloom.add({
          p: [Math.cos(a) * d, 0.03, Math.sin(a) * d],
          n: [0, 1, 0],
          dir: [Math.cos(draw() * TAU), 0, Math.sin(draw() * TAU)],
          w: lerp(0.035, 0.06, draw()),
          h: lerp(0.024, 0.04, draw()),
          mark: MARK.petal,
          row: draw() < 0.6 ? R.blossom : R.white,
          tone: 0.08,
          face: 0,
          seed: draw(),
        });
      }
    }
  });
}
