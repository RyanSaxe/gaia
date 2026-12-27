// Orchard trellis row: braced timber post-and-wire espalier frames with pruned
// fruit trees trained flat along horizontal tiers, dressed in airy overlapping
// leaves (zero dark cores), blossoms, and ripe painted apples.

import {
  type Stream,
  TAU,
  type Vec3,
  drawsFrom,
  lerp,
  oneOf,
} from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import type { Age, Block, Form, Weight } from "../form.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import { Paint, type Parts, TINT } from "../paint/paint.ts";
import { tubeOf } from "../tube.ts";
import {
  DECAY,
  WEIGHT_SCALE,
  dressFoot,
  finishFixture,
  leafSpray,
} from "../wayfinding/shared.ts";

export interface TrellisRowAsked {
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
}

/** Shared blossom cluster part for orchard espalier tiers (16 marks <= 64). */
function orchardBlossom(marks: Marks, draw: Draw): void {
  for (let i = 0; i < 16; i++) {
    const a = draw() * TAU;
    const r = Math.sqrt(draw()) * 0.34;
    const s = lerp(0.055, 0.09, draw());
    marks.add({
      p: [Math.cos(a) * r, wobble(draw, 0.24), Math.sin(a) * r * 0.55],
      n: SUNUP,
      dir: [Math.cos(a), Math.sin(a), 0],
      w: s,
      h: s * 0.92,
      mark: oneOf([MARK.petal, MARK.dab], draw),
      row: TINT,
      tone: 0.04 + wobble(draw, 0.08),
      face: 0.85,
      lift: 0.015,
      flex: 0.01,
      seed: draw(),
    });
  }
}

/** Timber end/mid posts, angled end-struts, horizontal wires, and mulched soil bed. */
function buildTrellisFrame(
  paint: Paint,
  draw: Draw,
  halfW: number,
  height: number,
  bays: number,
  age: Age,
  decay: number,
): void {
  // Low timber-edged mulched soil strip grounding the orchard row.
  paint.built.box([0, 0.02, 0], [halfW * 2 + 0.38, 0.14, 0.56], R.soil, -0.14);
  for (const sz of [-1, 1]) {
    paint.built.bar(
      [-halfW - 0.18, 0.06, sz * 0.28],
      [halfW + 0.18, 0.06, sz * 0.28],
      [0.06, 0.1],
      R.timber,
      -0.06,
    );
  }
  for (let i = 0; i <= bays; i++) {
    const x = lerp(-halfW, halfW, i / bays);
    const lean = decay * wobble(draw, 0.12);
    paint.built.bar(
      [x, -0.25, 0],
      [x + lean, height, 0],
      [0.1, 0.1],
      R.timber,
      -0.05,
    );
  }
  // Angled end-struts bracing outer posts.
  for (const side of [-1, 1]) {
    const x = side * halfW;
    paint.built.bar(
      [x, height - 0.42, 0],
      [x - side * 0.48, 0.02, 0],
      [0.075, 0.075],
      R.timber,
      -0.04,
    );
  }
  // Three tiers of taut horizontal training wires.
  for (let tier = 0; tier < 3; tier++) {
    if (age >= 4 && tier === 2) continue;
    const y = lerp(0.58, height - 0.22, tier / 2);
    paint.wood.bar([-halfW, y, 0], [halfW, y, 0], [0.018, 0.018], R.dark, 0.06);
  }
}

/** Paints one ripe apple dab-cluster (highlight + body) on an espalier branch. */
function addFruit(paint: Paint, p: Vec3, row: number, draw: Draw): void {
  paint.bags.bloom.add({
    p,
    n: SUNUP,
    dir: [1, 0, 0],
    w: 0.046,
    h: 0.058,
    mark: MARK.dab,
    row,
    tone: -0.04 + wobble(draw, 0.08),
    face: 0.9,
    lift: 0.016,
    seed: draw(),
  });
  paint.bags.bloom.add({
    p: [p[0], p[1] + 0.016, p[2] + 0.01],
    n: SUNUP,
    dir: [1, 0, 0],
    w: 0.02,
    h: 0.02,
    mark: MARK.dab,
    row,
    tone: 0.22,
    face: 0.9,
    lift: 0.024,
    seed: draw(),
  });
}

/** One horizontal espalier arm with overlapping leaves, fruit, and blossoms. */
function buildEspalierArm(
  paint: Paint,
  draw: Draw,
  cx: number,
  y: number,
  side: -1 | 1,
  armSpan: number,
  age: Age,
  decay: number,
  leafRow: number,
  fruitRow: number,
  seedId: number,
): void {
  const sag = decay * lerp(0.06, 0.2, draw());
  const armPts: Vec3[] = [
    [cx, y, 0],
    [
      cx + side * armSpan * 0.5,
      y - sag * 0.4 + wobble(draw, 0.03),
      wobble(draw, 0.04),
    ],
    [cx + side * armSpan, y - sag + wobble(draw, 0.04), wobble(draw, 0.05)],
  ];
  paint.wood.add(
    tubeOf(armPts, (t) => lerp(0.028, 0.012, t), {
      sides: 5,
      uneven: 0.18,
      seed: seedId,
    }),
    R.bark,
    -0.06,
  );
  const sprays = age >= 4 ? 2 : 4;
  for (let s = 0; s < sprays; s++) {
    const u = lerp(0.2, 0.96, (s + 0.3) / sprays);
    const px = cx + side * armSpan * u;
    const py = y - sag * u + wobble(draw, 0.05);
    paint.part("fixture/leaf-spray", (s + seedId) % 6, leafSpray, {
      bag: "leaves",
      p: [px, py, wobble(draw, 0.08)],
      turn: draw() * TAU,
      size: lerp(0.32, 0.46, draw()),
      full: lerp(1, 0.4, decay),
      row: draw() < 0.3 ? R.moss : leafRow,
      tone: wobble(draw, 0.06),
    });
    if (age <= 2) {
      addFruit(
        paint,
        [px, py - 0.05, 0.11 * (draw() < 0.5 ? -1 : 1)],
        fruitRow,
        draw,
      );
    }
  }
  if (age <= 1) {
    paint.part("fixture/orchard-blossom", seedId % 6, orchardBlossom, {
      bag: "bloom",
      p: [cx + side * armSpan * 0.58, y + 0.06, 0.08],
      turn: wobble(draw, 0.2),
      size: 0.52,
      full: lerp(1, 0.55, age),
      row: R.blossom,
      tone: 0.04,
    });
  }
}

/** One pruned espalier fruit tree trained flat along the 3 wire tiers. */
function buildEspalierTree(
  paint: Paint,
  draw: Draw,
  cx: number,
  armSpan: number,
  height: number,
  age: Age,
  decay: number,
  treeIdx: number,
): void {
  const trunkPts: Vec3[] = [
    [cx, -0.08, 0],
    [cx + wobble(draw, 0.04), height * 0.45, wobble(draw, 0.03)],
    [cx + wobble(draw, 0.05), height - 0.18, wobble(draw, 0.03)],
  ];
  paint.wood.add(
    tubeOf(trunkPts, (t) => lerp(0.055, 0.022, t), {
      sides: 7,
      uneven: 0.16,
      seed: treeIdx + 3,
    }),
    R.bark,
    -0.08,
  );
  const leafRow = age >= 4 ? R.rust : R.leaf;
  const fruitRow = treeIdx % 2 === 0 ? R.coral : R.poppy;
  for (let tier = 0; tier < 3; tier++) {
    const y = lerp(0.58, height - 0.22, tier / 2);
    for (const side of [-1, 1] as const) {
      buildEspalierArm(
        paint,
        draw,
        cx,
        y,
        side,
        armSpan,
        age,
        decay,
        leafRow,
        fruitRow,
        tier * 7 + treeIdx,
      );
    }
  }
  if (age >= 3) {
    for (let i = 0; i < 4; i++) {
      addFruit(
        paint,
        [cx + wobble(draw, armSpan * 1.4), 0.09, wobble(draw, 0.45)],
        R.rust,
        draw,
      );
    }
  }
}

/** Builds an orchard espalier trellis row with trained fruit trees and apples. */
export function trellisRow(asked: TrellisRowAsked, parts: Parts): Form {
  const { weight, age, rand } = asked;
  const seed = Math.floor(rand.fork("trellis-row").next() * 1e6);
  const draw = drawsFrom(seed * 179 + 59);
  const paint = new Paint(parts);
  const decay = DECAY[age];
  const scale = WEIGHT_SCALE[weight];
  const bays = Math.max(1, Math.min(3, Math.floor(weight / 2) + 1));
  const bayW = 1.42 * lerp(0.88, 1.08, weight / 4);
  const halfW = bays * bayW * 0.5;
  const height = 1.92 * lerp(0.9, 1.1, weight / 4);
  buildTrellisFrame(paint, draw, halfW, height, bays, age, decay);
  for (let b = 0; b < bays; b++) {
    const cx = lerp(
      -halfW + bayW * 0.5,
      halfW - bayW * 0.5,
      bays === 1 ? 0.5 : b / (bays - 1),
    );
    buildEspalierTree(paint, draw, cx, bayW * 0.44, height, age, decay, b);
  }
  // Scattered dry ground grass along the mulched border.
  dressFoot(paint, draw, halfW + 0.25, age, 6 + weight * 2, R.daisy);
  const solids: Block[] = [
    {
      at: [0, height * 0.5, 0],
      half: [halfW + 0.14, height * 0.5, 0.28],
      turn: 0,
    },
  ];
  return finishFixture(paint, weight, solids, {
    sink: 0.05,
    drape: 0.55,
    frontPad: 1.2 * scale,
  });
}
