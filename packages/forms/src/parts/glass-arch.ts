// Curved iron or dark-timber arched glazing bay with painterly glass washes
// (light-over-dark strokes), cracked/missing panes and creeping vines at high age.

import {
  type Vec3,
  clamp,
  drawsFrom,
  lerp,
  oneOf,
  smooth,
} from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { boxOf, planeOf } from "../bodies.ts";
import type { Age, Block, Form, Lamp } from "../form.ts";
import { R } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import { Paint, type Parts, TINT } from "../paint/paint.ts";
import { spread } from "../paint/touches.ts";
import { normalized } from "../paint/turns.ts";
import { Surface } from "../surface.ts";
import { measureForm } from "./budget.ts";

export interface GlassArchAsked {
  readonly age: Age;
  readonly seed: number;
  /** Arch clear span in meters. */
  readonly width?: number;
  /** Total height from sill base to arch crown in meters. */
  readonly height?: number;
  /** Bay depth in meters. */
  readonly depth?: number;
  /** Vertical mullion bays across the width. */
  readonly bays?: number;
  /** Rib material: forged iron or dark oak timber. */
  readonly frame?: "iron" | "timber";
  /** Whether intact glazing glows softly at night and emits an interior lamp. */
  readonly lit?: boolean;
}

const DECAY = [0, 0.14, 0.4, 0.72, 1] as const;

/** Shared painterly glass sheen part (14 marks <= 64). */
function glassGlint(marks: Marks, draw: Draw): void {
  for (let i = 0; i < 14; i++) {
    const u = wobble(draw, 1.3);
    const v = wobble(draw, 1.3);
    const bright = i < 5;
    marks.add({
      p: [u * 0.48, v * 0.48, 0.02],
      n: [0, 0, 1],
      dir: normalized([0.52, 0.85, 0]),
      w: lerp(0.38, 0.78, draw()),
      h: lerp(0.035, 0.09, draw()),
      mark: MARK.streak,
      row: TINT,
      tone: bright ? lerp(0.06, 0.16, draw()) : lerp(-0.14, 0.02, draw()),
      face: 0,
      lift: 0.015,
      seed: draw(),
    });
  }
}

/** Shared creeping vine spray part (26 marks <= 64). */
function vineSpray(marks: Marks, draw: Draw): void {
  for (const [x, z] of spread(26, draw)) {
    const s = lerp(0.14, 0.28, draw());
    marks.add({
      p: [x * 0.7, wobble(draw, 0.8), z * 0.25],
      n: normalized([x * 0.3, 0.35, 0.9]),
      dir: [wobble(draw, 0.7), -1, wobble(draw, 0.3)],
      w: s,
      h: s * 0.85,
      mark: oneOf([MARK.leaves, MARK.birch, MARK.ragged], draw),
      row: TINT,
      tone: wobble(draw, 0.12),
      ao: 0.85 + 0.15 * draw(),
      face: 0.45,
      lift: 0.02,
      flex: 0.008,
      seed: draw(),
    });
  }
}

interface ArchSpec {
  readonly paint: Paint;
  readonly draw: Draw;
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  readonly sillH: number;
  readonly springY: number;
  readonly archR: number;
  readonly bays: number;
  readonly ribRow: number;
  readonly decay: number;
  readonly age: Age;
}

/** Dwarf dressed-stone sill wall grounding the arch (`sink: 0.4`). */
function buildSill(spec: ArchSpec): void {
  const { paint, draw, width, depth, sillH } = spec;
  paint.built.box(
    [0, (sillH - 0.4) * 0.5, 0],
    [width + 0.34, sillH + 0.4, depth + 0.18],
    R.stone,
    -0.06,
  );
  paint.wood.add(
    boxOf(width + 0.46, 0.1, depth + 0.28).shifted(0, sillH + 0.03, 0),
    R.bone,
    0.04 + wobble(draw, 0.04),
  );
}

/** Builds one curved arch rib plane at depth `z`. */
function buildArchPlane(spec: ArchSpec, z: number, ribW: number): void {
  const { paint, width, sillH, springY, archR, ribRow } = spec;
  const halfW = width * 0.5;
  for (const side of [-1, 1]) {
    paint.wood.bar(
      [side * halfW, sillH, z],
      [side * halfW, springY, z],
      [ribW, ribW],
      ribRow,
      0.04,
    );
  }
  for (const scaleR of [1, 0.86]) {
    const r = archR * scaleR;
    const thick = scaleR === 1 ? ribW : ribW * 0.6;
    for (let i = 0; i < 16; i++) {
      const a0 = (i / 16) * Math.PI;
      const a1 = ((i + 1) / 16) * Math.PI;
      paint.wood.bar(
        [Math.cos(a0) * r, springY + Math.sin(a0) * r, z],
        [Math.cos(a1) * r, springY + Math.sin(a1) * r, z],
        [thick, thick],
        ribRow,
        0.05,
      );
    }
  }
  for (let i = 1; i < 6; i++) {
    const a = (i / 6) * Math.PI;
    paint.wood.bar(
      [Math.cos(a) * archR * 0.86, springY + Math.sin(a) * archR * 0.86, z],
      [Math.cos(a) * archR, springY + Math.sin(a) * archR, z],
      [ribW * 0.5, ribW * 0.5],
      ribRow,
      0.06,
    );
  }
}

/** Curved outer arch ribs, purlins, transoms and vertical mullions. */
function buildRibs(spec: ArchSpec): void {
  const {
    paint,
    draw,
    width,
    depth,
    sillH,
    springY,
    archR,
    bays,
    ribRow,
    decay,
  } = spec;
  const halfW = width * 0.5;
  const halfD = depth * 0.5;
  const ribW = ribRow === R.dark ? 0.065 : 0.11;
  const faces = depth > 0.25 ? [-halfD, halfD] : [0];
  for (const z of faces) buildArchPlane(spec, z, ribW);
  if (depth > 0.25) {
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * Math.PI;
      const x = Math.cos(a) * archR;
      const y = springY + Math.sin(a) * archR;
      paint.wood.bar(
        [x, y, -halfD],
        [x, y, halfD],
        [ribW * 0.7, ribW * 0.7],
        ribRow,
        0.04,
      );
    }
  }
  const zFront = faces.at(-1) as number;
  for (let i = 1; i < bays; i++) {
    const x = lerp(-halfW, halfW, i / bays);
    const archTop = springY + Math.sqrt(Math.max(0, archR * archR - x * x));
    if (decay > 0.75 && draw() < 0.22) continue;
    paint.wood.bar(
      [x, sillH, zFront],
      [x, archTop, zFront],
      [ribW * 0.62, ribW * 0.62],
      ribRow,
      0.06,
    );
  }
  const transoms = Math.max(2, Math.round((springY - sillH) / 0.62));
  for (let j = 1; j <= transoms; j++) {
    const y = lerp(sillH, springY, j / transoms);
    paint.wood.bar(
      [-halfW, y, zFront],
      [halfW, y, zFront],
      [ribW * 0.58, ribW * 0.58],
      ribRow,
      0.05,
    );
  }
}

/** Builds jagged broken glass shards inside a broken pane (dark slate, never glows at night). */
function addShards(
  paint: Paint,
  draw: Draw,
  cx: number,
  cy: number,
  w: number,
  h: number,
  z: number,
): void {
  const count = 2 + Math.floor(draw() * 2);
  for (let i = 0; i < count; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const baseY = cy - h * 0.5 + draw() * h * 0.45;
    const shardW = w * lerp(0.22, 0.42, draw());
    const shardH = h * lerp(0.18, 0.38, draw());
    const corners: Vec3[] = [
      [cx + side * w * 0.48, baseY, z],
      [cx + side * w * 0.48, baseY + shardH, z],
      [cx + side * (w * 0.48 - shardW), baseY + shardH * 0.4, z],
    ];
    const index = side > 0 ? [0, 1, 2, 0, 2, 1] : [0, 2, 1, 0, 1, 2];
    paint.wood.add(Surface.of(corners, index), R.slate, 0.14 + 0.1 * draw());
  }
}

/** Adds one subdivided glass pane with light-over-dark wash + optional glint strokes. */
function buildPane(
  spec: ArchSpec,
  cx: number,
  cy: number,
  w: number,
  h: number,
  z: number,
  variant: number,
): void {
  const { paint, draw, decay, age } = spec;
  const breakChance = age === 0 ? 0 : decay * 0.58;
  const isBroken = draw() < breakChance;
  if (isBroken) {
    // True open broken pane framed only by jagged edge shards (no opaque backing slab).
    addShards(paint, draw, cx, cy, w, h, z + 0.005);
    return;
  }
  const isDull = decay > 0.25 && draw() < decay * 0.55;
  const skyBoost = 0.22 + 0.18 * draw();
  const plane = planeOf(w * 0.96, h * 0.96, 3, 4);
  const values = new Float32Array(plane.count);
  for (let i = 0; i < plane.count; i++) {
    const [px, py] = plane.place(i);
    const u = px / Math.max(0.05, w);
    const v = py / Math.max(0.05, h) + 0.5;
    const band = Math.abs(v - 0.58 + u * 0.65) - 0.06;
    values[i] =
      -0.28 +
      skyBoost * smooth(0.15, 1.05, v + u * 0.45) +
      0.16 * smooth(0.12, 0, band);
  }
  const sheet = new Surface(
    plane.positions,
    plane.normals,
    plane.index,
    values,
  ).shifted(cx, cy, z);
  paint.wood.add(sheet, isDull ? R.slate : R.glass, isDull ? 0.04 : 0);
  if (!isDull) {
    paint.part("parts/glass-glint", variant % 8, glassGlint, {
      bag: "solids",
      p: [cx, cy, z + 0.014],
      turn: 0,
      size: Math.min(w, h) * 0.72,
      mark: Math.min(w, h) * 0.42,
      full: lerp(0.85, 0.4, decay),
      row: variant % 2 === 0 ? R.glassHigh : R.glassLow,
      tone: 0.08 + wobble(draw, 0.08),
    });
  }
}

/** Arched semicircular crown fanlight pane. */
function buildFanlight(spec: ArchSpec, zFront: number, variant: number): void {
  const { paint, draw, springY, archR, decay, age } = spec;
  const fanBroken = age >= 4 || (decay > 0.5 && draw() < decay * 0.5);
  const fanPts: Vec3[] = [[0, springY, zFront]];
  const fanTone: number[] = [-0.22];
  const fanIdx: number[] = [];
  for (let i = 0; i <= 14; i++) {
    const a = (i / 14) * Math.PI;
    fanPts.push([
      Math.cos(a) * archR * 0.96,
      springY + Math.sin(a) * archR * 0.96,
      zFront,
    ]);
    fanTone.push(-0.18 + 0.34 * Math.sin(a) + 0.1 * Math.cos(a));
    if (i > 0) fanIdx.push(0, i, i + 1);
  }
  const fanSurf = Surface.of(fanPts, fanIdx, fanTone);
  if (fanBroken) {
    // Open broken fanlight with jagged rim shards anchored cleanly to the curved arch rib.
    for (let i = 0; i < 3; i++) {
      const a0 = lerp(0.12, Math.PI - 0.42, i / 2);
      const a1 = a0 + lerp(0.18, 0.32, draw());
      const inner = lerp(0.58, 0.74, draw());
      const shard = Surface.of(
        [
          [
            Math.cos(a0) * archR * 0.96,
            springY + Math.sin(a0) * archR * 0.96,
            zFront + 0.006,
          ],
          [
            Math.cos(a1) * archR * 0.96,
            springY + Math.sin(a1) * archR * 0.96,
            zFront + 0.006,
          ],
          [
            Math.cos((a0 + a1) * 0.5) * archR * inner,
            springY + Math.sin((a0 + a1) * 0.5) * archR * inner,
            zFront + 0.006,
          ],
        ],
        [0, 1, 2, 0, 2, 1],
      );
      paint.wood.add(shard, R.slate, 0.12 + 0.1 * draw());
    }
    return;
  }
  paint.wood.add(fanSurf, R.glass, 0.04);
  paint.part("parts/glass-glint", variant % 8, glassGlint, {
    bag: "solids",
    p: [0, springY + archR * 0.45, zFront + 0.018],
    turn: 0,
    size: archR * 0.72,
    mark: archR * 0.38,
    full: lerp(0.9, 0.45, decay),
    row: R.glassHigh,
    tone: 0.1,
  });
}

/** Glazing across rectangular bay panes and arched crown fanlight. */
function buildGlazing(spec: ArchSpec): void {
  const { paint, width, depth, sillH, springY, bays, age } = spec;
  const halfW = width * 0.5;
  const zFront = depth > 0.25 ? depth * 0.5 - 0.02 : 0;
  const rows = Math.max(2, Math.round((springY - sillH) / 0.62));
  const paneW = width / bays;
  const paneH = (springY - sillH) / rows;
  let variant = 0;
  for (let j = 0; j < rows; j++) {
    const cy = lerp(sillH, springY, (j + 0.5) / rows);
    for (let i = 0; i < bays; i++) {
      const cx = lerp(-halfW, halfW, (i + 0.5) / bays);
      buildPane(spec, cx, cy, paneW, paneH, zFront, variant++);
    }
  }
  buildFanlight(spec, zFront, variant);
  if (depth <= 0.35) return;
  for (const side of [-1, 1]) {
    const sidePane = planeOf(depth * 0.92, springY - sillH, 2, 3)
      .turnedY((side * Math.PI) / 2)
      .shifted(side * (halfW - 0.02), (sillH + springY) * 0.5, 0);
    paint.wood.add(sidePane, age >= 4 ? R.slate : R.glass, -0.06);
  }
}

/** Creeping ivy/moss vines climbing the arch ribs and sill as age rises. */
function buildVines(spec: ArchSpec): void {
  const { paint, draw, width, depth, sillH, springY, archR, decay, age } = spec;
  if (age === 0) return;
  const zFront = depth > 0.25 ? depth * 0.5 + 0.05 : 0.05;
  const count = Math.round(lerp(4, 18, decay));
  for (let i = 0; i < count; i++) {
    const alongArch = draw() < 0.45 + 0.25 * decay;
    let p: Vec3;
    if (alongArch) {
      const a = lerp(0.08, Math.PI - 0.08, draw());
      p = [
        Math.cos(a) * archR * lerp(0.88, 1.04, draw()),
        springY + Math.sin(a) * archR * lerp(0.88, 1.04, draw()),
        zFront,
      ];
    } else {
      const side = draw() < 0.5 ? -1 : 1;
      p = [
        side * (width * 0.5 + wobble(draw, 0.22)),
        lerp(sillH, springY, draw()),
        zFront,
      ];
    }
    paint.part("parts/arch-vine", i % 8, vineSpray, {
      bag: "leaves",
      p,
      turn: wobble(draw, 0.35),
      size: lerp(0.24, 0.46, decay) * lerp(0.8, 1.25, draw()),
      full: lerp(0.4, 1, decay),
      row: draw() < 0.7 ? R.ivy : R.moss,
      tone: -0.08 + wobble(draw, 0.08),
    });
  }
  // Weeds sprouting along the weathered stone sill.
  for (let i = 0; i < Math.round(decay * 22); i++) {
    paint.bags.leaves.add({
      p: [wobble(draw, width * 0.9), sillH + 0.08, zFront + 0.06],
      n: UP,
      dir: [wobble(draw, 0.4), 1, wobble(draw, 0.3)],
      w: lerp(0.07, 0.14, draw()),
      h: lerp(0.02, 0.04, draw()),
      mark: MARK.streak,
      row: draw() < 0.5 ? R.moss : R.lawn,
      tone: -0.1 + wobble(draw, 0.08),
      face: 0.75,
      seed: draw(),
    });
  }
}

/** Builds a curved arched glazing bay sub-part with painterly glass and decay vines. */
export function glassArch(asked: GlassArchAsked, parts: Parts): Form {
  const {
    age,
    seed,
    width = 2.6,
    height = 3.2,
    depth = 1.1,
    bays = 3,
    frame = "iron",
    lit = true,
  } = asked;
  const draw = drawsFrom(seed * 131 + 17);
  const paint = new Paint(parts);
  const decay = DECAY[age];
  const archR = width * 0.5;
  const sillH = clamp(height * 0.16, 0.32, 0.65);
  const springY = Math.max(sillH + 0.9, height - archR);
  const spec: ArchSpec = {
    paint,
    draw,
    width,
    height,
    depth,
    sillH,
    springY,
    archR,
    bays: Math.max(1, bays),
    ribRow: frame === "iron" ? R.dark : R.timber,
    decay,
    age,
  };
  buildSill(spec);
  buildRibs(spec);
  buildGlazing(spec);
  buildVines(spec);
  const lamps: Lamp[] =
    lit && age <= 2
      ? [
          {
            at: [0, (sillH + springY) * 0.5, depth * 0.35 + 0.4],
            reach: lerp(6.0, 3.8, age / 2),
          },
        ]
      : [];
  const solids: Block[] = [
    {
      at: [0, height * 0.5, 0],
      half: [width * 0.54, height * 0.5, Math.max(0.28, depth * 0.54)],
      turn: 0,
    },
  ];
  const size = measureForm([paint]);
  return {
    paints: [paint],
    ...size,
    sink: 0.4,
    solids,
    lamps,
    front: { at: [0, 0, size.radius + 1.2], turn: 0 },
  };
}
