// Visual variants for yard & planting garden props: well, washing, vegetables,
// and apple tree. Default "classic" keeps existing painters byte-identical.

import {
  TAU,
  type Vec3,
  add,
  along,
  clamp,
  drawsFrom,
  fbm,
  lerp,
  oneOf,
} from "@gaia/numbers";
import { UP, wobble } from "../beds/chance.ts";
import { boxOf, coneOf, cylinderOf, sphereOf, turnedOf } from "../bodies.ts";
import { type Line, curve, pointOn } from "../lines.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { normalized } from "../paint/turns.ts";
import { polar } from "../shrub/growing.ts";
import { Surface, gridOf } from "../surface.ts";
import { thread } from "../tree/twigs.ts";
import { tubeOf } from "../tube.ts";
import { Matrix4, Vector3 } from "../three.ts";
import {
  DECAY,
  flowerTuft,
  layCobblePad,
  leafSpray,
  mossCushion,
  roughBlock,
} from "../wayfinding/shared.ts";
import { appleTree } from "./apple.ts";
import { faceOf } from "./stone.ts";
import { flipped } from "./surfaces.ts";
import { MIDDLE, type Yard, standIn, turf, wildAt } from "./yard.ts";

const WELL_STONE_ROWS = [R.stone, R.stone, R.bone, R.ochre, R.lichen] as const;

/** Ground-seated hollow octagonal stone curb ring around a visible water pool. */
function buildWellShaftAndWater(
  paint: Yard["firm"]["paint"],
  draw: () => number,
): void {
  // Sub-grade foundation plinth terminating well below the water pool (top y = 0.08).
  paint.wood.add(
    cylinderOf(0.75, 0.81, 0.36, 8).shifted(0, -0.1, 0),
    R.stone,
    -0.18,
  );
  // True hollow octagonal curb wall (outer r ~0.65, inner r = 0.50) so the water pool at y = 0.56 is open to the sky.
  const curbOutline: readonly (readonly [number, number])[] = [
    [0.67, -0.3],
    [0.64, 0.72],
    [0.5, 0.72],
    [0.5, 0.42],
  ];
  const curbRing = gridOf(
    (u, v) => {
      const a = -u * TAU;
      const [r, y] = curbOutline[Math.round(v * 3)] as readonly [
        number,
        number,
      ];
      return polar(a, r, y);
    },
    8,
    3,
  );
  paint.wood.add(curbRing, R.stone, -0.25);
  // Dark recessed well basin floor + shimmering water surface clearly visible inside the curb.
  paint.wood.add(
    cylinderOf(0.5, 0.5, 0.04, 16).shifted(0, 0.52, 0),
    R.dark,
    -0.06,
  );
  paint.wood.add(
    cylinderOf(0.49, 0.49, 0.02, 16).shifted(0, 0.56, 0),
    R.water,
    -0.16,
  );
  for (let i = 0; i < 7; i++) {
    paint.bags.solids.add({
      p: [wobble(draw, 0.42), 0.575, wobble(draw, 0.42)],
      n: UP,
      dir: [1, 0, 0.25],
      w: lerp(0.06, 0.16, draw()),
      h: lerp(0.012, 0.028, draw()),
      mark: MARK.streak,
      row: R.blue,
      tone: -0.18 + wobble(draw, 0.08),
      face: 0,
      lift: 0.008,
      seed: draw(),
    });
  }
}

/** Recessed hollow stone trough with four enclosing walls and an open interior basin. */
function buildHollowStoneTrough(
  paint: Yard["firm"]["paint"],
  draw: () => number,
  [cx, cy, cz]: Vec3,
  [w, h, d]: Vec3,
  wallT: number,
  fillRow: number,
  fillTone: number,
): void {
  const baseY = cy - h * 0.5;
  const topY = cy + h * 0.5;
  const floorH = Math.max(0.08, h * 0.42);
  const wallH = h - floorH;
  const wallMidY = baseY + floorH + wallH * 0.5;
  // Solid bottom stone slab.
  roughBlock(
    paint,
    draw,
    new Matrix4().makeTranslation(cx, baseY + floorH * 0.5, cz),
    [w, floorH, d],
    R.stone,
    -0.06,
    0.025,
    0.04,
  );
  // Four enclosing stone walls forming a true recessed cavity.
  for (const sz of [-1, 1]) {
    roughBlock(
      paint,
      draw,
      new Matrix4().makeTranslation(
        cx,
        wallMidY,
        cz + sz * (d * 0.5 - wallT * 0.5),
      ),
      [w, wallH, wallT],
      R.stone,
      -0.03 + wobble(draw, 0.03),
      0.02,
      0.06,
    );
  }
  const innerD = Math.max(0.12, d - wallT * 2);
  for (const sx of [-1, 1]) {
    roughBlock(
      paint,
      draw,
      new Matrix4().makeTranslation(
        cx + sx * (w * 0.5 - wallT * 0.5),
        wallMidY,
        cz,
      ),
      [wallT, wallH, innerD + 0.02],
      R.stone,
      -0.04 + wobble(draw, 0.03),
      0.02,
      0.06,
    );
  }
  const innerW = Math.max(0.12, w - wallT * 2);
  // Water or earth fill recessed ~6 cm below the stone rim.
  paint.built.box(
    [cx, topY - 0.06, cz],
    [innerW, 0.03, innerD],
    fillRow,
    fillTone,
  );
}

/** One course of staggered octagonal ashlar blocks and painterly stone face marks. */
function buildWellCourse(
  paint: Yard["firm"]["paint"],
  draw: () => number,
  seed: number,
  course: number,
  courseH: number,
): void {
  const cy = 0.08 + course * courseH;
  const r = lerp(0.675, 0.645, course / 3);
  const baseDim = course === 0 ? -0.07 : 0;
  const split = course % 2 === 0 ? 0.58 : 0.42;
  const faceW = 2 * r * Math.tan(Math.PI / 8);
  const blocks: readonly (readonly [off: number, w: number])[] = [
    [-faceW * 0.5 + faceW * split * 0.5, faceW * split - 0.018],
    [faceW * 0.5 - faceW * (1 - split) * 0.5, faceW * (1 - split) - 0.018],
  ];
  for (let side = 0; side < 8; side++) {
    const a0 = ((side + 0.5) / 8) * TAU;
    const [sin, cos] = [Math.sin(a0), Math.cos(a0)];
    const n = normalized([sin, 0.08, cos]);
    for (const [alongOff, bw] of blocks) {
      const bx = sin * r + cos * alongOff;
      const bz = cos * r - sin * alongOff;
      const tone =
        baseDim +
        0.12 * (fbm(bx * 2.2 + seed, cy * 3.1 + bz * 2.2, 2) - 0.5) +
        wobble(draw, 0.055);
      const pose = new Matrix4()
        .makeTranslation(bx, cy, bz)
        .multiply(new Matrix4().makeRotationY(a0));
      roughBlock(
        paint,
        draw,
        pose,
        [bw, courseH - 0.016, 0.16],
        oneOf(WELL_STONE_ROWS, draw),
        tone,
        0.03,
        0.04,
      );
      const dir: Vec3 = [cos, wobble(draw, 0.04), -sin];
      for (const mark of faceOf(draw, {
        at: (u, v) => [
          bx + cos * u + sin * 0.085,
          cy + v,
          bz - sin * u + cos * 0.085,
        ],
        n,
        dir,
        l: bw * 0.46,
        tone: tone - 0.04,
      })) {
        paint.bags.solids.add(mark);
      }
    }
  }
}

/** Overhanging beveled 8-segment stone coping kerb and damp mossy base cushions. */
function buildWellCopingAndMoss(
  paint: Yard["firm"]["paint"],
  draw: () => number,
  age: Yard["age"],
  decay: number,
): void {
  const copingR = 0.65;
  const copingW = 2 * (copingR + 0.09) * Math.tan(Math.PI / 8);
  for (let side = 0; side < 8; side++) {
    if (age >= 4 && side === 2) continue;
    const a0 = ((side + 0.5) / 8) * TAU;
    const [sin, cos] = [Math.sin(a0), Math.cos(a0)];
    const tilt = age >= 4 ? wobble(draw, 0.12) : wobble(draw, 0.02);
    const pose = new Matrix4()
      .makeTranslation(sin * copingR, 0.745, cos * copingR)
      .multiply(new Matrix4().makeRotationY(a0))
      .multiply(new Matrix4().makeRotationX(tilt));
    roughBlock(
      paint,
      draw,
      pose,
      [copingW - 0.014, 0.11, 0.25],
      side % 3 === 0 ? R.bone : R.stone,
      0.04 + wobble(draw, 0.06),
      0.025,
      0.1,
    );
  }
  const mossCount = 4 + age * 2;
  for (let i = 0; i < mossCount; i++) {
    const a = ((i + draw() * 0.7) / mossCount) * TAU;
    const onRim = i % 3 === 2 && age >= 2;
    paint.part("fixture/moss-cushion", i % 6, mossCushion, {
      bag: "leaves",
      p: polar(a, onRim ? 0.69 : 0.78, onRim ? 0.78 : 0.04),
      turn: draw() * TAU,
      size: lerp(0.14, 0.26, 0.35 + 0.65 * decay),
      full: lerp(0.45, 0.95, 0.3 + 0.7 * decay),
      row: R.moss,
      tone: -0.07,
    });
  }
}

/** Side windlass support rails and perimeter eaves tie beams connecting the four well corner posts. */
function buildWellFrameRails(paint: Yard["firm"]["paint"]): void {
  for (const sx of [-0.52, 0.52]) {
    paint.built.bar(
      [sx, 1.32, -0.52],
      [sx, 1.32, 0.52],
      [0.085, 0.085],
      R.timber,
      -0.04,
    );
    paint.built.bar(
      [sx, 1.85, -0.54],
      [sx, 1.85, 0.54],
      [0.085, 0.085],
      R.timber,
      -0.05,
    );
  }
  for (const sz of [-0.52, 0.52]) {
    paint.built.bar(
      [-0.54, 1.85, sz],
      [0.54, 1.85, sz],
      [0.085, 0.085],
      R.timber,
      -0.05,
    );
  }
}

/** Four corner pillars, hipped clay-tile roof, windlass crank, rope coil & hooped bucket. */
function buildWellSuperstructure(
  paint: Yard["firm"]["paint"],
  draw: () => number,
  age: Yard["age"],
  decay: number,
): void {
  for (const sx of [-0.52, 0.52]) {
    for (const sz of [-0.52, 0.52]) {
      const topY = age >= 4 && sx > 0 && sz > 0 ? 1.24 : 1.88;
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
  if (age >= 4) {
    paint.built.bar(
      [-0.78, 0.06, 0.74],
      [0.42, 0.08, 0.96],
      [0.09, 0.09],
      R.timber,
      -0.1,
    );
    return;
  }
  buildWellFrameRails(paint);
  paint.wood.add(
    coneOf(1.12, 0.78, 4)
      .turnedY(Math.PI / 4)
      .shifted(0, 2.24, 0),
    R.clay,
    -0.02 - decay * 0.08,
  );
  paint.wood.add(
    cylinderOf(0.06, 0.06, 1.12, 8)
      .turnedZ(Math.PI / 2)
      .shifted(0, 1.32, 0),
    R.bark,
    0.02,
  );
  paint.wood.add(
    cylinderOf(0.075, 0.075, 0.32, 10)
      .turnedZ(Math.PI / 2)
      .shifted(0.02, 1.32, 0),
    R.straw,
    -0.04,
  );
  paint.wood.bar(
    [0.56, 1.32, 0],
    [0.74, 1.32, 0],
    [0.022, 0.022],
    R.dark,
    0.08,
  );
  paint.wood.bar(
    [0.74, 1.32, 0],
    [0.74, 1.1, 0.04],
    [0.022, 0.022],
    R.dark,
    0.08,
  );
  paint.wood.bar(
    [0.74, 1.1, 0.04],
    [0.88, 1.1, 0.04],
    [0.024, 0.024],
    R.timber,
    0.04,
  );
  paint.wood.bar(
    [0.04, 1.3, 0],
    [0.04, 1.06, 0],
    [0.014, 0.014],
    R.straw,
    -0.02,
  );
  paint.wood.add(
    cylinderOf(0.135, 0.1, 0.22, 10).shifted(0.04, 0.96, 0),
    R.timber,
    0.03,
  );
  paint.wood.add(
    cylinderOf(0.138, 0.134, 0.024, 10).shifted(0.04, 1.02, 0),
    R.dark,
    0.08,
  );
  paint.wood.add(
    cylinderOf(0.114, 0.11, 0.024, 10).shifted(0.04, 0.9, 0),
    R.dark,
    0.08,
  );
}

/** Well variant "hipped": coursed ashlar octagonal stone wellhead with beveled coping, deep water & hipped clay-tile roof. */
export function wellHipped(yard: Yard, seed: number): void {
  const { age } = yard;
  const draw = drawsFrom(seed + 211);
  const decay = DECAY[age];
  standIn(yard, MIDDLE, (site) => {
    const { paint } = site;
    layCobblePad(paint, draw, 1.05, decay);
    buildWellShaftAndWater(paint, draw);
    for (let c = 0; c < 4; c++) buildWellCourse(paint, draw, seed, c, 0.175);
    buildWellCopingAndMoss(paint, draw, age, decay);
    buildWellSuperstructure(paint, draw, age, decay);
    buildHollowStoneTrough(
      paint,
      draw,
      [0.95, 0.2, 0.18],
      [0.48, 0.38, 0.74],
      0.08,
      age >= 4 ? R.earth : R.water,
      -0.08,
    );
  });
  turf(yard, { ...MIDDLE, n: 16, wide: 0.95, wild: wildAt(age) });
}

/** Animated pouring water stream and trough splash plume from the pitcher pump spout. */
function buildPumpStream(
  paint: Yard["firm"]["paint"],
  draw: () => number,
  tilt: Matrix4,
): void {
  const spoutTip = new Vector3(0, 0.88, 0.42).applyMatrix4(tilt);
  const waterY = 0.4;
  const splashZ = 0.46;
  for (let i = 0; i < 14; i++) {
    const t = (i + 0.5) / 14;
    const isFoam = i % 2 === 0;
    paint.bags.bloom.add({
      p: [
        spoutTip.x + wobble(draw, 0.012),
        lerp(spoutTip.y, waterY, t),
        lerp(spoutTip.z, splashZ, t * t) + wobble(draw, 0.01),
      ],
      n: [0, 0.2, 0.98],
      dir: normalized([wobble(draw, 0.06), -1, 0.12]),
      w: lerp(0.036, 0.056, draw()),
      h: lerp(0.012, 0.022, draw()),
      mark: isFoam ? MARK.streak : MARK.dab,
      row: isFoam ? R.foam : R.water,
      tone: (isFoam ? 0.1 : -0.02) + wobble(draw, 0.06),
      face: 0.72,
      lift: 0.008,
      flex: 0.012,
      seed: draw(),
    });
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + wobble(draw, 0.35);
    const r = lerp(0.02, 0.09, draw());
    paint.bags.bloom.add({
      p: [
        spoutTip.x + Math.cos(a) * r,
        waterY + lerp(0.01, 0.05, draw()),
        splashZ + Math.sin(a) * r,
      ],
      n: UP,
      dir: normalized([Math.cos(a) * 0.6, 0.8, Math.sin(a) * 0.6]),
      w: lerp(0.024, 0.044, draw()),
      h: lerp(0.018, 0.032, draw()),
      mark: i % 3 === 0 ? MARK.dab : MARK.streak,
      row: i % 3 === 0 ? R.water : R.foam,
      tone: 0.08 + wobble(draw, 0.06),
      face: 0.8,
      lift: 0.01,
      flex: 0.01,
      seed: draw(),
    });
  }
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
    buildHollowStoneTrough(
      paint,
      draw,
      [0, 0.24, 0.48],
      [0.78, 0.44, 0.58],
      0.09,
      age >= 4 ? R.moss : R.water,
      -0.04,
    );
    if (age <= 2) buildPumpStream(paint, draw, tilt);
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
            const patch = boxOf(0.33, 0.24, 0.025)
              .shifted(qx, qy, qz)
              .withFlex(([, py]) => clamp((1.44 - py) / 0.95) ** 1.4 * 0.45);
            paint.built.add(patch, row, 0.03 - decay * 0.08);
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

const SHEET_ACROSS = 10;
const SHEET_DOWN = 8;

/** Builds the back face of a billowing cloth sheet, sewn to its front along the hem. */
function sheetBack({
  positions,
  normals,
  index,
  tone,
  flex,
}: Surface): Surface {
  const places = Float32Array.from(positions);
  const away = normals.map((v) => -v);
  for (let j = 0; j < positions.length / 3; j++) {
    const row = Math.floor(j / (SHEET_ACROSS + 1));
    const isSide = (j % (SHEET_ACROSS + 1)) % SHEET_ACROSS === 0;
    const isHem = isSide || row === 0 || row === SHEET_DOWN;
    for (let i = j * 3; i < j * 3 + 3; i++) {
      const by = (isHem ? 0 : 0.004) * (away[i] as number);
      places[i] = (positions[i] as number) + by;
    }
  }
  return new Surface(places, away, flipped(index), tone, flex);
}

/** Washing variant "sheets": twin laundry lines braced by a center prop pole + grounded wash tub. */
export function washingSheets(yard: Yard, seed: number): void {
  const { age } = yard;
  const draw = drawsFrom(seed + 239);
  const decay = DECAY[age];
  standIn(yard, MIDDLE, (site) => {
    const { paint } = site;
    const half = 1.6;
    const lineY = 1.86;
    const sagAt = (x: number): number => lineY - 0.1 * (1 - (x / half) ** 2);
    for (const side of [-1, 1]) {
      paint.built.bar(
        [side * half, -0.8, 0],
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
      for (let i = 0; i < 8; i++) {
        const x0 = lerp(-half, half, i / 8);
        const x1 = lerp(-half, half, (i + 1) / 8);
        paint.wood.bar(
          [x0, sagAt(x0), z],
          [x1, sagAt(x1), z],
          [0.014, 0.014],
          R.white,
          -0.04,
        );
      }
    }
    // Center wooden prop pole sunk deep for slopes, propping up the front line.
    paint.built.bar(
      [0.14, -0.8, 0.51],
      [0.06, sagAt(0.06) + 0.06, 0.26],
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
        const phase = draw() * TAU;
        const blow = lerp(0.05, 0.11, draw());
        const front = gridOf(
          (a, b) => {
            const x = s.x + (a - 0.5) * s.w * (1 - 0.05 * b);
            const y = sagAt(x) - 0.01 - b * s.h;
            const billow =
              blow * b ** 1.35 * (0.78 + 0.28 * Math.sin(a * 5 + phase)) +
              0.028 * Math.sin(a * 11 + phase) * b;
            return [x, y, s.z + billow];
          },
          SHEET_ACROSS,
          SHEET_DOWN,
        ).withFlex((_, j) => {
          const row = Math.floor(j / (SHEET_ACROSS + 1));
          return row === 0 ? 0 : (row / SHEET_DOWN) ** 1.35;
        });
        const tone = Array.from({ length: front.count }, (_, j) => {
          const a = (j % (SHEET_ACROSS + 1)) / SHEET_ACROSS;
          const down = Math.floor(j / (SHEET_ACROSS + 1));
          return (
            0.02 -
            decay * 0.1 +
            (0.055 * Math.sin(a * 11 + phase) * down) / SHEET_DOWN
          );
        });
        const look = { tone, row: s.row, patch: 0.65, rough: 0.08 };
        paint.washes.push(
          { mesh: front, ...look },
          { mesh: sheetBack(front), ...look },
        );
      }
    }
    // Round wooden wash tub grounded by a stone/timber skirt extending to -0.6m for slopes.
    const tubX = -half + 0.36;
    const tubZ = 0.34;
    paint.wood.add(
      cylinderOf(0.32, 0.36, 0.64, 10).shifted(tubX, -0.28, tubZ),
      R.stone,
      -0.1,
    );
    paint.wood.add(
      cylinderOf(0.28, 0.24, 0.32, 12).shifted(tubX, 0.18, tubZ),
      R.timber,
      -0.04,
    );
    paint.wood.add(
      cylinderOf(0.25, 0.25, 0.02, 12).shifted(tubX, 0.31, tubZ),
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

/** Finds the point along `stem` closest to height `targetY`. */
function trunkAtY(stem: Line, targetY: number): Vec3 {
  let best = pointOn(stem, 0.85);
  let bestDiff = Math.abs(best[1] - targetY);
  for (let i = 0; i <= 40; i++) {
    const p = pointOn(stem, i / 40);
    const diff = Math.abs(p[1] - targetY);
    if (diff < bestDiff) {
      best = p;
      bestDiff = diff;
    }
  }
  return best;
}

/** Apple variant "blossom": spring blossom apple tree with a hanging wooden rope swing & fallen petals. */
export function appleBlossom(yard: Yard, seed: number): void {
  const { stem, k } = appleTree(yard, seed + 31);
  const { age } = yard;
  const draw = drawsFrom(seed + 277);
  const decay = DECAY[age];
  standIn(yard, MIDDLE, (site) => {
    const { paint } = site;
    // Anchor the swing bough directly into the actual leaning trunk centerline at y ≈ 1.48.
    const root = trunkAtY(stem, 1.48 * k);
    // Extend away from trunk lean so the bough & swing stay strictly inside the 1.7m apple footprint.
    const leanR = Math.hypot(root[0], root[2]);
    const dirX = leanR > 0.08 ? -root[0] / leanR : 1;
    const dirZ = leanR > 0.08 ? -root[2] / leanR : 0.14;
    const dirLen = Math.hypot(dirX, dirZ);
    const ux = dirX / dirLen;
    const uz = dirZ / dirLen;
    const yaw = Math.atan2(-uz, ux);
    // Keep the outer tip strictly within 1.42m of the tree origin.
    const reachAt = (d: number, dy: number): Vec3 => {
      const px = root[0] + ux * d;
      const pz = root[2] + uz * d;
      const r = Math.hypot(px, pz);
      const scaleR = r > 1.42 ? 1.42 / r : 1;
      return [px * scaleR, root[1] + dy, pz * scaleR];
    };
    const bough = curve(
      [root, reachAt(0.45, 0.17), reachAt(0.95, 0.24), reachAt(1.26, 0.34)],
      10,
    );
    paint.wood.add(
      tubeOf(bough, (t) => lerp(0.082, 0.012, t ** 0.85), {
        sides: 7,
        uneven: 0.14,
        seed: 42,
      }),
      R.bark,
      -0.07,
    );
    // Slender forked twigs and blossom/leaf spray terminating the bough naturally.
    const tip = pointOn(bough, 0.96);
    for (let s = 0; s < 3; s++) {
      const start = pointOn(bough, lerp(0.66, 0.96, s / 2));
      const ang = yaw + (s - 1) * 0.55;
      const len = lerp(0.18, 0.26, draw());
      const end: Vec3 = [
        start[0] + Math.cos(ang) * len,
        start[1] + lerp(0.1, 0.2, draw()),
        start[2] - Math.sin(ang) * len,
      ];
      const mid: Vec3 = [
        (start[0] + end[0]) * 0.5,
        (start[1] + end[1]) * 0.5 + 0.04,
        (start[2] + end[2]) * 0.5,
      ];
      thread(paint.bags.leaves, curve([start, mid, end], 4), {
        half: (u) => 0.008 * (1 - 0.65 * u),
        row: R.bark,
        tone: -0.11,
        seed: draw(),
      });
    }
    paint.part("fixture/leaf-spray", 2, leafSpray, {
      bag: "leaves",
      p: add(tip, [0, 0.08, 0]),
      turn: draw() * TAU,
      size: 0.36,
      full: lerp(0.95, 0.35, decay),
      row: R.leaf,
      tone: -0.02,
    });
    // Rope swing suspended directly from exact points along the grown bough.
    const leftTop = pointOn(bough, 0.42);
    const rightTop = pointOn(bough, 0.76);
    const seatY = 0.54;
    const seatCenter: Vec3 = [
      (leftTop[0] + rightTop[0]) * 0.5,
      seatY,
      (leftTop[2] + rightTop[2]) * 0.5,
    ];
    const ropeSpan = Math.hypot(
      rightTop[0] - leftTop[0],
      rightTop[2] - leftTop[2],
    );
    paint.wood.bar(
      leftTop,
      [leftTop[0], seatY, leftTop[2]],
      [0.015, 0.015],
      R.straw,
      -0.02,
    );
    const seatPose = new Matrix4()
      .makeTranslation(seatCenter[0], seatY, seatCenter[2])
      .multiply(new Matrix4().makeRotationY(yaw));
    if (age < 4) {
      paint.wood.bar(
        rightTop,
        [rightTop[0], seatY, rightTop[2]],
        [0.015, 0.015],
        R.straw,
        -0.02,
      );
      paint.built.box(
        [0, 0, 0],
        [ropeSpan + 0.12, 0.042, 0.22],
        R.timber,
        0.04,
        { pose: seatPose },
      );
    } else {
      const brokenPose = new Matrix4()
        .makeTranslation(leftTop[0], 0.42, leftTop[2])
        .multiply(new Matrix4().makeRotationY(yaw))
        .multiply(new Matrix4().makeRotationZ(0.72));
      paint.built.box(
        [0, 0, 0],
        [ropeSpan + 0.12, 0.042, 0.22],
        R.timber,
        -0.06,
        { pose: brokenPose },
      );
    }
    // Spring blossom clouds crowning the boughs & pink petals drifted across the grass below.
    if (age <= 2) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        paint.part("fixture/flower-tuft", i % 6, flowerTuft, {
          bag: "bloom",
          p: [
            root[0] + Math.cos(a) * 0.85,
            lerp(1.9, 2.75, draw()),
            root[2] + Math.sin(a) * 0.85,
          ],
          turn: draw() * TAU,
          size: 0.72,
          full: lerp(1, 0.45, decay),
          row: i % 2 === 0 ? R.blossom : R.rose,
          tone: 0.06,
        });
      }
      paint.part("fixture/flower-tuft", 1, flowerTuft, {
        bag: "bloom",
        p: along(tip, [0, 1, 0], 0.1),
        turn: draw() * TAU,
        size: 0.42,
        full: lerp(0.95, 0.4, decay),
        row: R.blossom,
        tone: 0.06,
      });
      for (let i = 0; i < 24; i++) {
        const a = draw() * TAU;
        const d = Math.sqrt(draw()) * 1.55;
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
