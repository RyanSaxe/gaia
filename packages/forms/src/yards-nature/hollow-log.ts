// Mossy fallen hollow log: weathered horizontal trunk with a visibly hollowed
// dark interior cavity, splintered broken lips, velvet moss cushions, woodland
// ferns along its flanks, and tiered bracket shelf mushrooms.

import { type Stream, TAU, type Vec3, drawsFrom, lerp } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { boxOf, cylinderOf, discOf } from "../bodies.ts";
import type { Age, Block, Form, Weight } from "../form.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { gridOf } from "../surface.ts";
import { tubeOf } from "../tube.ts";
import { Matrix4 } from "../three.ts";
import {
  DECAY,
  WEIGHT_SCALE,
  dressFoot,
  fernSpray,
  finishFixture,
  mossCushion,
} from "../wayfinding/shared.ts";

export interface HollowLogAsked {
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
}

/** Annular wood end-wall + inward-facing dark recessed cavity tunnel at one end of a hollow log. */
function buildRecessedOpening(
  paint: Paint,
  side: -1 | 1,
  endX: number,
  cy: number,
  rimR: number,
  recessDepth: number,
): void {
  const innerR = rimR * 0.64;
  // Annular heartwood wall ring with a real open hole in the center.
  const ring = gridOf(
    (u, v) => {
      const a = u * TAU;
      const r = side > 0 ? lerp(innerR, rimR, v) : lerp(rimR, innerR, v);
      return [endX, cy + Math.sin(a) * r, Math.cos(a) * r];
    },
    12,
    1,
  );
  paint.wood.add(ring, R.bone, -0.08);
  // Inward-facing recessed dark cavity tunnel running deep inside the log.
  const deepX = endX - side * recessDepth;
  const x0 = Math.min(endX, deepX);
  const x1 = Math.max(endX, deepX);
  const bore = gridOf(
    (u, v) => {
      const a = u * TAU;
      const x = lerp(x0, x1, v);
      const r = innerR * lerp(0.92, 1, side > 0 ? v : 1 - v);
      return [x, cy + Math.sin(a) * r, Math.cos(a) * r];
    },
    12,
    2,
  );
  paint.wood.add(bore, R.dark, -0.18);
  // Recessed dark interior back wall deep inside the cavity.
  const backCap = discOf(innerR * 0.94, 12)
    .turnedY((side * Math.PI) / 2)
    .shifted(deepX, cy, 0);
  paint.wood.add(backCap, R.dark, -0.2);
}

/** Hollowed horizontal trunk shell with true recessed interior bore and splintered ends. */
function buildHollowTrunk(
  paint: Paint,
  draw: Draw,
  length: number,
  radius: number,
  age: Age,
  decay: number,
): void {
  const cy = radius * 0.76;
  const barkRow = age >= 4 ? R.timber : R.bark;
  // Open-ended outer log shell + real recessed hollow openings at both ends.
  const shell = cylinderOf(radius * 0.92, radius * 1.06, length, 12, 4, true)
    .turnedZ(Math.PI / 2)
    .shifted(0, cy, 0);
  paint.wood.add(shell, barkRow, -0.06 - decay * 0.04);
  const recessDepth = length * 0.34;
  for (const side of [-1, 1] as const) {
    const endX = side * (length * 0.5);
    const rimR = side < 0 ? radius * 0.92 : radius * 1.06;
    buildRecessedOpening(paint, side, endX, cy, rimR, recessDepth);
    // Jagged splintered bark lips protruding past the broken end.
    for (let s = 0; s < 5; s++) {
      const a = (s / 5) * TAU + wobble(draw, 0.35);
      const spLen = lerp(0.14, 0.32, draw());
      const spPose = new Matrix4()
        .makeTranslation(
          endX + side * spLen * 0.42,
          cy + Math.sin(a) * rimR * 0.88,
          Math.cos(a) * rimR * 0.88,
        )
        .multiply(new Matrix4().makeRotationX(a));
      paint.wood.add(
        boxOf(spLen, 0.06, 0.09),
        barkRow,
        -0.04 + wobble(draw, 0.08),
        spPose,
      );
    }
  }
  // Broken stub branch jutting out from the far shoulder.
  const stubPts: Vec3[] = [
    [-length * 0.16, cy + radius * 0.45, -radius * 0.4],
    [-length * 0.24, cy + radius * 1.15, -radius * 0.95],
    [-length * 0.28, cy + radius * 1.48, -radius * 1.22],
  ];
  paint.wood.add(
    tubeOf(stubPts, (t) => lerp(radius * 0.34, radius * 0.12, t), {
      sides: 7,
      uneven: 0.22,
      seed: 9,
    }),
    barkRow,
    -0.05,
  );
  // Furrowed bark grain strokes along the trunk.
  for (let i = 0; i < 36; i++) {
    const x = wobble(draw, length * 0.88);
    const a = lerp(-Math.PI * 0.45, Math.PI * 0.45, draw());
    paint.bags.solids.add({
      p: [x, cy + Math.cos(a) * (radius + 0.02), Math.sin(a) * (radius + 0.02)],
      n: normalized([0, Math.cos(a), Math.sin(a)]),
      dir: [1, wobble(draw, 0.08), wobble(draw, 0.08)],
      w: lerp(0.18, 0.36, draw()),
      h: lerp(0.025, 0.05, draw()),
      mark: MARK.streak,
      row: draw() < 0.22 ? R.bone : barkRow,
      tone: -0.08 + wobble(draw, 0.12),
      face: 0,
      lift: 0.01,
      seed: draw(),
    });
  }
}

/** Tiered bracket shelf mushrooms fanning out from the shaded bark flank. */
function buildShelfMushrooms(
  paint: Paint,
  draw: Draw,
  length: number,
  radius: number,
  age: Age,
): void {
  const cy = radius * 0.76;
  const shelves = 6 + age * 2;
  for (let i = 0; i < shelves; i++) {
    const x = wobble(draw, length * 0.72);
    const side = i % 2 === 0 ? 1 : -1;
    const hOff = lerp(-0.1, 0.45, draw()) * radius;
    const w = lerp(0.09, 0.2, draw());
    const d = w * lerp(0.75, 1.05, draw());
    const pose = new Matrix4()
      .makeTranslation(x, cy + hOff, side * (radius * 0.94))
      .multiply(new Matrix4().makeRotationY(wobble(draw, 0.35)))
      .multiply(new Matrix4().makeRotationZ(wobble(draw, 0.12)));
    const roll = draw();
    let capRow = R.cream;
    if (roll < 0.45) capRow = R.ochre;
    else if (roll < 0.72) capRow = R.rust;
    paint.wood.add(
      cylinderOf(w, w * 0.76, 0.032, 9).scaled(1, 1, d / w),
      capRow,
      0.04 + wobble(draw, 0.08),
      pose,
    );
    paint.wood.add(
      cylinderOf(w * 0.9, w * 0.72, 0.014, 9)
        .scaled(1, 1, d / w)
        .shifted(0, -0.018, 0),
      R.cream,
      0.1,
      pose,
    );
  }
}

/** Builds a mossy fallen hollow log with ferns and bracket shelf mushrooms. */
export function hollowLog(asked: HollowLogAsked, parts: Parts): Form {
  const { weight, age, rand } = asked;
  const seed = Math.floor(rand.fork("hollow-log").next() * 1e6);
  const draw = drawsFrom(seed * 223 + 67);
  const paint = new Paint(parts);
  const decay = DECAY[age];
  const scale = WEIGHT_SCALE[weight];
  const length = 2.35 * scale;
  const radius = 0.36 * scale;
  buildHollowTrunk(paint, draw, length, radius, age, decay);
  buildShelfMushrooms(paint, draw, length, radius, age);
  // Plush velvet moss cushions blanketing the damp upper crown of the log.
  const mossPads = 6 + weight * 2 + age;
  for (let i = 0; i < mossPads; i++) {
    const x =
      lerp(-length * 0.44, length * 0.44, (i + 0.5) / mossPads) +
      wobble(draw, 0.14);
    paint.part("fixture/moss-cushion", i % 6, mossCushion, {
      bag: "leaves",
      p: [x, radius * 1.66, wobble(draw, radius * 0.65)],
      turn: draw() * TAU,
      size: lerp(0.26, 0.44, draw()) * scale,
      full: lerp(0.75, 1, decay),
      row: draw() < 0.75 ? R.moss : R.lichen,
      tone: -0.04 + wobble(draw, 0.06),
    });
  }
  // Arching woodland ferns unfurling along both flanks of the log.
  const ferns = 5 + weight * 2;
  for (let i = 0; i < ferns; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const x = wobble(draw, length * 0.92);
    const z = side * (radius + lerp(0.16, 0.48, draw()));
    paint.part("fixture/fern-spray", i % 6, fernSpray, {
      bag: "leaves",
      p: [x, 0.02, z],
      turn: draw() * TAU,
      size: lerp(0.45, 0.76, draw()) * scale,
      full: lerp(0.95, 0.65, decay),
      row: age >= 4 && draw() < 0.35 ? R.rust : R.leaf,
      tone: wobble(draw, 0.07),
    });
  }
  dressFoot(paint, draw, length * 0.58, age, 6 + weight * 2);
  const solids: Block[] = [
    {
      at: [0, radius * 0.8, 0],
      half: [length * 0.5, radius * 0.85, radius * 1.05],
      turn: 0,
    },
  ];
  return finishFixture(paint, weight, solids, {
    sink: 0.05,
    drape: 0.8,
    frontPad: 1.1,
  });
}
