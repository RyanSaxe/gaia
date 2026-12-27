// Roofed timber-framed Covered Bridge resting on dressed-stone bank abutments
// (sink: 1.2 m), with open diamond lattice truss side walls, pitched clay-tile
// roof with deep eaves, hand-sawn plank deck, and warm entry portal lantern
// posts at both ends. At age 4: missing roof tiles exposing rafters, broken
// deck planks, mossy abutments, and dark extinguished portal lanterns.

import { TAU, type Vec3, fbm, lerp, noise } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { boxOf } from "../bodies.ts";
import type { Age, Block, Form, Lamp, Post } from "../form.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import { type StonePalette, mountPart } from "../parts/budget.ts";
import { lanternPost } from "../parts/lantern-post.ts";
import { Surface, gridOf } from "../surface.ts";
import { Matrix4 } from "../three.ts";
import {
  CIVIC_DECAY,
  CIVIC_SINK,
  type CivicBaseAsked,
  byWeight,
  civicIvy,
  civicMoss,
  civicStream,
  civicWeeds,
  dressedBlock,
  finalizeCivic,
  resolveStone,
} from "./shared.ts";

export interface CoveredBridgeAsked extends CivicBaseAsked {
  readonly roof?: "tile" | "slate";
}

interface BridgeSpec {
  readonly paint: Paint;
  readonly draw: Draw;
  readonly span: number;
  readonly width: number;
  readonly deckY: number;
  readonly eaveY: number;
  readonly roofRise: number;
  readonly roofRow: number;
  readonly palette: StonePalette;
  readonly decay: number;
  readonly age: Age;
  readonly roofSeed: number;
  readonly solids: (Post | Block)[];
  readonly lamps: Lamp[];
}

/** Dressed-stone bank abutments sunk to -1.2 m with battered wing cheeks and stone steps. */
function buildAbutments(spec: BridgeSpec): void {
  const { paint, draw, span, width, deckY, palette, decay, solids } = spec;
  const abutW = 1.15;
  const abutD = width + 0.72;
  const totalH = deckY + CIVIC_SINK;
  for (const end of [-1, 1]) {
    const cx = end * (span * 0.5 + abutW * 0.35);
    // Solid dressed-stone abutment core reaching -1.2 m.
    paint.wood.add(
      boxOf(abutW, totalH, abutD).shifted(cx, deckY - totalH * 0.5, 0),
      palette.main,
      palette.tone - 0.12,
    );
    // Individual coursed ashlar face stones on both exposed sides.
    const courses = Math.max(3, Math.round((deckY + 0.5) / 0.32));
    const ch = (deckY + 0.5) / courses;
    for (let c = 0; c < courses; c++) {
      const y = -0.5 + (c + 0.5) * ch;
      for (const side of [-1, 1]) {
        const pose = new Matrix4().makeTranslation(
          cx,
          y,
          side * (abutD * 0.5 - 0.12),
        );
        dressedBlock(
          paint,
          draw,
          pose,
          [abutW * 0.98, ch - 0.015, 0.28],
          c % 2 === 0 ? palette.main : palette.alt,
          palette.tone - 0.04 + wobble(draw, 0.08),
          0.025 + decay * 0.02,
          0.04,
        );
      }
    }
    // Overhanging beveled stone bearing cap & approach ramp slabs.
    const capPose = new Matrix4().makeTranslation(cx, deckY - 0.04, 0);
    dressedBlock(
      paint,
      draw,
      capPose,
      [abutW + 0.16, 0.16, abutD + 0.18],
      palette.trim,
      palette.tone + 0.03,
      0.02,
      0.1,
    );
    for (let s = 0; s < 2; s++) {
      const sx = end * (span * 0.5 + abutW + 0.18 + s * 0.42);
      const sy = deckY * (0.68 - s * 0.32);
      const stepPose = new Matrix4().makeTranslation(sx, sy * 0.5 - 0.1, 0);
      dressedBlock(
        paint,
        draw,
        stepPose,
        [0.46, sy + 0.2, width * 0.92],
        palette.trim,
        palette.tone - 0.02,
        0.03,
        0.08,
      );
    }
    // Side wing parapets block walking off the abutment edges while leaving the bridge road clear.
    for (const side of [-1, 1]) {
      solids.push({
        at: [cx, deckY * 0.5, side * (width * 0.5 + 0.18)],
        half: [abutW * 0.55, deckY * 0.5 + 0.4, 0.22],
        turn: 0,
      });
    }
  }
}

/** One transverse deck plank with optional wear breakage and tilt. */
function addDeckPlank(spec: BridgeSpec, x: number, pitch: number): void {
  const { paint, draw, width, deckY, decay, age } = spec;
  const broken = age >= 4 && draw() < 0.34;
  const plankW = broken ? width * lerp(0.55, 0.85, draw()) : width + 0.08;
  const side = draw() < 0.5 ? -1 : 1;
  const zOff = broken ? side * (width - plankW) * 0.4 : 0;
  const tilt = broken ? wobble(draw, 0.2) : wobble(draw, 0.015);
  const pose = new Matrix4()
    .makeTranslation(x, deckY + 0.02 + wobble(draw, 0.008), zOff)
    .multiply(new Matrix4().makeRotationX(tilt));
  paint.built.box(
    [0, 0, 0],
    [pitch - 0.02, 0.055, plankW],
    R.timber,
    0.02 - decay * 0.08 + wobble(draw, 0.07),
    { pose },
  );
}

/** Longitudinal floor stringers and hand-sawn transverse plank deck (broken planks at age 4). */
function buildDeck(spec: BridgeSpec): void {
  const { paint, draw, span, width, deckY, age } = spec;
  const fullL = span + 1.1;
  for (const sz of [-0.42, 0, 0.42]) {
    paint.built.bar(
      [-fullL * 0.5, deckY - 0.14, sz * width],
      [fullL * 0.5, deckY - 0.14, sz * width],
      [0.16, 0.2],
      R.timber,
      -0.08,
    );
  }
  for (const end of [-1, 1]) {
    for (const sz of [-0.42, 0.42]) {
      paint.built.bar(
        [end * (span * 0.48), deckY - 0.95, sz * width],
        [end * (span * 0.26), deckY - 0.16, sz * width],
        [0.14, 0.14],
        R.timber,
        -0.1,
      );
    }
  }
  const pitch = 0.24;
  const count = Math.max(12, Math.round(fullL / pitch));
  for (let i = 0; i < count; i++) {
    const isInterior = i > 2 && i < count - 3;
    if (age >= 4 && isInterior && draw() < 0.24) continue;
    addDeckPlank(
      spec,
      lerp(-fullL * 0.48, fullL * 0.48, i / (count - 1)),
      pitch,
    );
  }
}

/** Timber wall posts, waist-high dado boarding, open Town lattice truss bays, and overhead tie beams. */
function buildTimberTrusses(spec: BridgeSpec): void {
  const { paint, draw, span, width, deckY, eaveY, decay, age, solids } = spec;
  const halfW = width * 0.48;
  const halfL = span * 0.52;
  const bays = Math.max(4, Math.round(span / 1.45));
  const dadoH = 0.86;
  const wallH = eaveY - deckY;
  for (const side of [-1, 1]) {
    const z = side * halfW;
    // Top wall plate, waist sill rail, and bottom chord beam.
    paint.built.bar(
      [-halfL, eaveY, z],
      [halfL, eaveY, z],
      [0.14, 0.14],
      R.timber,
      -0.04,
    );
    paint.built.bar(
      [-halfL, deckY + dadoH, z],
      [halfL, deckY + dadoH, z],
      [0.1, 0.1],
      R.timber,
      -0.02,
    );
    paint.built.bar(
      [-halfL, deckY + 0.06, z],
      [halfL, deckY + 0.06, z],
      [0.14, 0.12],
      R.timber,
      -0.08,
    );
    // Vertical posts & open diamond lattice truss panels per bay.
    for (let b = 0; b <= bays; b++) {
      const x = lerp(-halfL, halfL, b / bays);
      paint.built.bar(
        [x, deckY, z],
        [x, eaveY, z],
        [0.13, 0.13],
        R.timber,
        -0.05,
      );
      if (b === bays) continue;
      const nx = lerp(-halfL, halfL, (b + 1) / bays);
      buildTrussBay(spec, x, nx, z, dadoH);
    }
    solids.push({
      at: [0, deckY + wallH * 0.5, z],
      half: [halfL, wallH * 0.5, 0.16],
      turn: 0,
    });
  }
  // Overhead transverse tie-beams & portal corner knee braces.
  for (let b = 0; b <= bays; b++) {
    const x = lerp(-halfL, halfL, b / bays);
    paint.built.bar(
      [x, eaveY, -halfW],
      [x, eaveY, halfW],
      [0.12, 0.12],
      R.timber,
      -0.06,
    );
    for (const side of [-1, 1]) {
      if (age >= 4 && draw() < 0.25) continue;
      paint.built.bar(
        [x, eaveY - 0.48, side * halfW],
        [x, eaveY - 0.04, side * (halfW - 0.45)],
        [0.075, 0.075],
        R.timber,
        -0.05 - decay * 0.06,
      );
    }
  }
}

/** One side bay: lower plank dado + open criss-cross diamond lattice truss. */
function buildTrussBay(
  spec: BridgeSpec,
  x0: number,
  x1: number,
  z: number,
  dadoH: number,
): void {
  const { paint, draw, deckY, eaveY, decay, age } = spec;
  // Lower plank dado siding (gaps at age 4).
  for (let row = 0; row < 3; row++) {
    if (age >= 4 && draw() < 0.3) continue;
    const py = deckY + 0.16 + row * ((dadoH - 0.18) / 3);
    paint.built.box(
      [(x0 + x1) * 0.5, py, z],
      [x1 - x0 - 0.06, 0.21, 0.045],
      R.timber,
      -0.02 - decay * 0.08 + wobble(draw, 0.06),
    );
  }
  // Open diamond lattice struts above the dado rail so daylight filters cleanly through.
  const yLo = deckY + dadoH + 0.04;
  const yHi = eaveY - 0.05;
  const xm = (x0 + x1) * 0.5;
  const struts: readonly (readonly [Vec3, Vec3])[] = [
    [
      [x0 + 0.06, yLo, z],
      [x1 - 0.06, yHi, z],
    ],
    [
      [x1 - 0.06, yLo, z],
      [x0 + 0.06, yHi, z],
    ],
    [
      [xm, yLo, z],
      [x1 - 0.06, (yLo + yHi) * 0.5, z],
    ],
    [
      [xm, yLo, z],
      [x0 + 0.06, (yLo + yHi) * 0.5, z],
    ],
    [
      [xm, yHi, z],
      [x1 - 0.06, (yLo + yHi) * 0.5, z],
    ],
    [
      [xm, yHi, z],
      [x0 + 0.06, (yLo + yHi) * 0.5, z],
    ],
  ];
  for (const [a, b] of struts) {
    if (age >= 4 && draw() < 0.35) continue;
    paint.built.bar(a, b, [0.06, 0.045], R.timber, 0.02 - decay * 0.08);
  }
}

/** Recessed gable triangle boarding and ridge cap blocks along the roof crest. */
function buildGablesAndRidge(
  spec: BridgeSpec,
  overL: number,
  ridgeY: number,
): void {
  const { paint, draw, span, width, eaveY, roofRise, roofRow, decay, age } =
    spec;
  for (const end of [-1, 1]) {
    const gx = end * (span * 0.52);
    for (let r = 0; r < 4; r++) {
      const f = (r + 0.5) / 4;
      const bw = width * (1 - f) * 0.96;
      if (bw < 0.25) continue;
      paint.built.box(
        [gx, eaveY + roofRise * f, 0],
        [0.06, roofRise * 0.24, bw],
        R.timber,
        -0.06 - decay * 0.06,
      );
    }
  }
  const capCount = Math.max(8, Math.round((overL * 2) / 0.42));
  const capRow = roofRow === R.clay ? R.rosy : R.lead;
  for (let i = 0; i < capCount; i++) {
    if (age >= 4 && draw() < 0.32) continue;
    const x = lerp(-overL + 0.18, overL - 0.18, i / (capCount - 1));
    paint.wood.add(
      boxOf((overL * 2) / capCount, 0.13, 0.2).shifted(x, ridgeY + 0.05, 0),
      capRow,
      0.04 - decay * 0.08 + wobble(draw, 0.06),
    );
  }
}

/** Pitched clay-tile gable roof with deep eaves, exposed timber rafters, and decay holes. */
function buildRoof(spec: BridgeSpec): void {
  const { paint, span, width, eaveY, roofRise } = spec;
  const overL = span * 0.52 + 0.58;
  const halfSpanZ = width * 0.5 + 0.52;
  const ridgeY = eaveY + roofRise;
  paint.built.bar(
    [-overL, ridgeY - 0.06, 0],
    [overL, ridgeY - 0.06, 0],
    [0.14, 0.16],
    R.timber,
    -0.06,
  );
  const rafters = Math.max(7, Math.round((overL * 2) / 0.85));
  for (let i = 0; i < rafters; i++) {
    const x = lerp(-overL + 0.08, overL - 0.08, i / (rafters - 1));
    for (const side of [-1, 1]) {
      paint.built.bar(
        [x, eaveY - 0.14, side * halfSpanZ],
        [x, ridgeY - 0.06, 0],
        [0.08, 0.1],
        R.timber,
        -0.06,
      );
    }
  }
  for (const side of [-1, 1]) {
    buildRoofSlope(spec, side, overL, halfSpanZ, ridgeY);
  }
  buildGablesAndRidge(spec, overL, ridgeY);
}

/** Builds one pitched roof slope with torn tile cutouts at age 3..4 and painterly tile courses. */
function buildRoofSlope(
  spec: BridgeSpec,
  side: number,
  overL: number,
  halfSpanZ: number,
  ridgeY: number,
): void {
  const { paint, eaveY, roofRow, decay, age, roofSeed } = spec;
  const ptAt = (u: number, v: number): Vec3 => {
    const x = lerp(-overL, overL, u);
    const y = lerp(eaveY - 0.1, ridgeY + 0.04, v);
    const z = side * lerp(halfSpanZ, 0, v);
    return [x, y, z];
  };
  // Orient gridOf winding so face normals point UP and OUTWARD for both +Z and -Z slopes.
  const mesh = gridOf(
    (u, v) => (side > 0 ? ptAt(u, v) : ptAt(1 - u, v)),
    12,
    6,
  );
  const holeCut = lerp(0.94, 0.54, decay);
  const holeAt = (u: number, v: number): number =>
    fbm(u * 5.2 + roofSeed + side * 7, v * 3.4 + roofSeed, 2);
  const keepVertex = (vi: number): boolean => {
    if (decay < 0.35) return true;
    const col = vi % 13;
    const row = Math.floor(vi / 13);
    const u = side > 0 ? col / 12 : 1 - col / 12;
    const v = row / 6;
    return holeAt(u, v) < holeCut;
  };
  const keepIdx: number[] = [];
  for (let k = 0; k < mesh.index.length; k += 3) {
    const a = mesh.index[k] as number;
    const b = mesh.index[k + 1] as number;
    const c = mesh.index[k + 2] as number;
    if (keepVertex(a) && keepVertex(b) && keepVertex(c)) keepIdx.push(a, b, c);
  }
  if (keepIdx.length === 0) return;
  const tones = Float32Array.from({ length: mesh.count }, (_, idx) => {
    const v = Math.floor(idx / 13) / 6;
    return (
      lerp(-0.07, 0.06, v) -
      decay * 0.06 +
      (noise(idx * 0.4, side + 3) - 0.5) * 0.06
    );
  });
  paint.washes.push({
    mesh: new Surface(mesh.positions, mesh.normals, keepIdx, tones),
    row: roofRow,
    second: {
      row: R.moss,
      mix: Array.from({ length: mesh.count }, (_, idx) =>
        Math.min(0.42, decay * 0.3 + (idx % 7 === 0 ? 0.08 : 0)),
      ),
    },
    patch: 1.0,
    rough: 0.08,
  });
  paintSlopeTiles(spec, side, ptAt, holeAt, holeCut, age);
}

/** Paints cohesive overlapping horizontal clay tile courses across a covered bridge roof slope. */
function paintSlopeTiles(
  spec: BridgeSpec,
  side: number,
  ptAt: (u: number, v: number) => Vec3,
  holeAt: (u: number, v: number) => number,
  holeCut: number,
  age: Age,
): void {
  const { paint, draw, roofRow, decay } = spec;
  const cols = Math.max(18, Math.round(spec.span * 3.4));
  const ageDim = age >= 4 ? 0.05 : 0;
  for (let r = 0; r < 9; r++) {
    const v = (r + 0.45) / 9;
    const baseTone = lerp(-0.05, 0.045, v) - ageDim;
    for (let c = 0; c < cols; c++) {
      const u = (c + (r % 2) * 0.5 + 0.25) / cols;
      if (u <= 0.02 || u >= 0.98) continue;
      if (decay >= 0.35 && holeAt(u, v) >= holeCut - 0.03) continue;
      const p = ptAt(u, v);
      const n: Vec3 = [0, 0.72, side * 0.69];
      paint.bags.solids.add({
        p: [p[0], p[1] + 0.018, p[2] + side * 0.018],
        n,
        dir: [1, 0, 0],
        w: lerp(0.18, 0.24, draw()),
        h: lerp(0.072, 0.092, draw()),
        mark: MARK.flat,
        row: roofRow,
        tone: baseTone + wobble(draw, 0.045),
        face: 0,
        lift: 0.012,
        seed: draw(),
      });
      if (draw() < 0.62) {
        paint.bags.solids.add({
          p: [p[0], p[1] - 0.045, p[2] + side * 0.055],
          n,
          dir: [1, 0, 0],
          w: lerp(0.22, 0.34, draw()),
          h: 0.014,
          mark: MARK.streak,
          row: roofRow,
          tone: baseTone - 0.085 - 0.03 * draw(),
          face: 0,
          lift: 0.02,
          seed: draw(),
        });
      }
    }
  }
}

/** Creeping ivy climbing the covered bridge side walls at age 2..4. */
function buildBridgeIvy(spec: BridgeSpec): void {
  const { paint, draw, span, width, deckY, eaveY, decay, age } = spec;
  const vines = age >= 4 ? 10 : 4;
  for (let i = 0; i < vines; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    paint.part("civic/ivy", i % 6, civicIvy, {
      bag: "leaves",
      p: [
        wobble(draw, span * 0.85),
        lerp(deckY + 0.5, eaveY, draw()),
        side * (width * 0.5 + 0.06),
      ],
      turn: side > 0 ? 0 : Math.PI,
      size: lerp(0.32, 0.56, decay),
      full: lerp(0.5, 1, decay),
      row: draw() < 0.7 ? R.ivy : R.moss,
      tone: -0.08 + wobble(draw, 0.08),
    });
  }
}

/** Moss & creeping ivy clinging to the damp stone abutments and weathered roof eaves. */
function buildWeathering(spec: BridgeSpec): void {
  const { paint, draw, span, width, deckY, decay, age } = spec;
  const mossCount = Math.round(lerp(5, 18, decay));
  for (let i = 0; i < mossCount; i++) {
    const end = i % 2 === 0 ? -1 : 1;
    const side = i % 4 < 2 ? -1 : 1;
    const x = end * (span * 0.5 + lerp(-0.2, 0.8, draw()));
    const y = lerp(0.05, deckY + 0.25, draw());
    const z = side * (width * 0.5 + 0.28);
    const useWeeds = age >= 3 && i % 3 === 0;
    paint.part(
      useWeeds ? "civic/weeds" : "civic/moss",
      i % 6,
      useWeeds ? civicWeeds : civicMoss,
      {
        bag: "leaves",
        p: [x, y, z],
        turn: draw() * TAU,
        size: lerp(0.24, 0.48, decay),
        full: lerp(0.4, 1, decay),
        row: draw() < 0.7 ? R.moss : R.lichen,
        tone: -0.09 + wobble(draw, 0.08),
      },
    );
  }
  if (age >= 2) buildBridgeIvy(spec);
}

/** Builds a timber-framed Covered Bridge on stone abutments with entry portal lantern posts. */
export function coveredBridge(asked: CoveredBridgeAsked, parts: Parts): Form {
  const { weight, age, rand } = asked;
  const { seed, draw } = civicStream(rand, "covered-bridge");
  const { palette } = resolveStone(asked.stone, draw);
  const roofChoice = asked.roof ?? (draw() < 0.78 ? "tile" : "slate");
  const span = byWeight([5.2, 6.1, 7.1, 8.1, 9.2], weight);
  const width = byWeight([2.45, 2.65, 2.85, 3.1, 3.35], weight);
  const deckY = byWeight([0.92, 1.0, 1.08, 1.16, 1.24], weight);
  const eaveY = deckY + byWeight([2.1, 2.2, 2.32, 2.44, 2.55], weight);
  const roofRise = byWeight([1.35, 1.48, 1.62, 1.78, 1.94], weight);
  const paint = new Paint(parts);
  const solids: (Post | Block)[] = [];
  const lamps: Lamp[] = [];
  const spec: BridgeSpec = {
    paint,
    draw,
    span,
    width,
    deckY,
    eaveY,
    roofRise,
    roofRow: roofChoice === "tile" ? R.clay : R.lead,
    palette,
    decay: CIVIC_DECAY[age],
    age,
    roofSeed: draw() * 40 + seed * 0.4,
    solids,
    lamps,
  };
  buildAbutments(spec);
  buildDeck(spec);
  buildTimberTrusses(spec);
  buildRoof(spec);
  // Warm entry portal lantern-post lamps flanking both ends on the front-facing bank side.
  for (const [idx, end] of ([-1, 1] as const).entries()) {
    const post = lanternPost(
      {
        age,
        seed: seed + 41 + idx * 17,
        height: 2.35,
        material: "timber",
        arm: "gallows",
        reach: 6.2 + weight * 0.4,
      },
      parts,
    );
    const px = end * (span * 0.5 + 0.78);
    const pz = width * 0.5 + 0.34;
    const yaw = Math.PI;
    mountPart(
      { paint, parts, solids, lamps },
      post,
      [px, deckY - 0.12, pz],
      yaw,
    );
  }
  buildWeathering(spec);
  return finalizeCivic(paint, solids, lamps, weight, width * 0.5 + 2.4);
}
