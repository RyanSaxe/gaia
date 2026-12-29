// Timber lychgate: roofed heavy oak arch spanning a lane entrance on low
// dressed-stone dwarf walls, with pitched clay-tile roof, hanging iron entry
// lamp glowing at night, and clear walk-through center opening.

import { type Stream, TAU, drawsFrom, lerp } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { boxOf, coneOf, cylinderOf } from "../bodies.ts";
import type { Age, Block, Form, Lamp, Post, Weight } from "../form.ts";
import { R } from "../paint/light.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import { STONE_HUES, type StoneHue } from "../parts/budget.ts";
import { Matrix4 } from "../three.ts";
import {
  DECAY,
  WEIGHT_SCALE,
  dressFoot,
  finishFixture,
  flowerTuft,
  leafSpray,
  mossCushion,
  roughBlock,
} from "./shared.ts";

export interface LychgateAsked {
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
  readonly stone?: StoneHue;
}

const LAMP_REACH = [6.2, 5.5, 4.2, 2.4, 0] as const;
const LAMP_TONE = [0.34, 0.24, 0.1, -0.06, -0.3] as const;

interface GateSpec {
  readonly paint: Paint;
  readonly draw: Draw;
  readonly span: number;
  readonly depth: number;
  readonly eaveY: number;
  readonly ridgeY: number;
  readonly wallH: number;
  readonly age: Age;
  readonly decay: number;
  readonly stone: StoneHue;
}

/** Low dressed-stone dwarf side walls grounding the oak corner posts. */
function buildDwarfWalls(spec: GateSpec, solids: (Post | Block)[]): void {
  const { paint, draw, span, depth, wallH, stone, decay } = spec;
  const hue = STONE_HUES[stone];
  const wallX = span * 0.5 + 0.22;
  for (const side of [-1, 1]) {
    const x = side * wallX;
    paint.built.box(
      [x, (wallH - 0.45) * 0.5, 0],
      [0.44, wallH + 0.45, depth + 0.26],
      hue.main,
      hue.tone - 0.08,
    );
    // Dressed stone courses + overhanging coping slabs.
    const cols = 4;
    for (let i = 0; i < cols; i++) {
      const z = lerp(-depth * 0.5, depth * 0.5, (i + 0.5) / cols);
      const capPose = new Matrix4()
        .makeTranslation(x, wallH + 0.05, z)
        .multiply(new Matrix4().makeRotationZ(decay * wobble(draw, 0.12)));
      roughBlock(
        paint,
        draw,
        capPose,
        [0.54, 0.11, depth / cols + 0.04],
        hue.trim,
        hue.tone + 0.03,
        0.03,
        0.08,
      );
    }
    solids.push({
      at: [x, spec.eaveY * 0.5, 0],
      half: [0.28, spec.eaveY * 0.5, depth * 0.58],
      turn: 0,
    });
  }
}

/** Height of the central collar tie beam supporting the hanging entry lantern. */
function collarTieY(spec: GateSpec): number {
  return lerp(spec.eaveY - 0.18, spec.ridgeY + 0.02, 0.42);
}

/** Common rafters, central collar tie beam, longitudinal purlins, and ridge beam. */
function buildRoofFraming(
  spec: GateSpec,
  halfZ: number,
  runX: number,
  halfRoofZ: number,
): void {
  const { paint, eaveY, ridgeY } = spec;
  const rafterZs = [-halfRoofZ + 0.04, -halfZ, 0, halfZ, halfRoofZ - 0.04];
  for (const z of rafterZs) {
    const isOuter = Math.abs(z) > halfZ + 0.05;
    const thick = isOuter ? 0.1 : 0.09;
    for (const side of [-1, 1]) {
      paint.built.bar(
        [side * runX, eaveY - 0.18, z],
        [0, ridgeY + 0.02, z],
        [thick, 0.12],
        R.timber,
        isOuter ? -0.01 : -0.04,
      );
    }
  }
  const cyCollar = collarTieY(spec);
  const collarHalfX = runX * (1 - 0.42);
  paint.built.bar(
    [-collarHalfX, cyCollar, 0],
    [collarHalfX, cyCollar, 0],
    [0.11, 0.12],
    R.timber,
    -0.03,
  );
  for (const side of [-1, 1]) {
    for (const t of [0.22, 0.48, 0.74, 0.94]) {
      const px = side * lerp(0.14, runX, t);
      const py = lerp(ridgeY + 0.05, eaveY - 0.16, t) - 0.048;
      paint.built.bar(
        [px, py, -halfRoofZ],
        [px, py, halfRoofZ],
        [0.065, 0.055],
        R.timber,
        -0.06,
      );
    }
  }
  paint.built.bar(
    [0, ridgeY, -halfRoofZ],
    [0, ridgeY, halfRoofZ],
    [0.13, 0.14],
    R.timber,
    -0.05,
  );
}

/** Heavy oak posts, curved arch knee braces, tie beams, intermediate rafters, purlins, and king-post trusses. */
function buildTimberArch(spec: GateSpec): void {
  const { paint, draw, span, depth, eaveY, ridgeY, wallH, decay } = spec;
  const halfX = span * 0.5 + 0.22;
  const halfZ = depth * 0.44;
  const runX = span * 0.5 + 0.62;
  const halfRoofZ = (depth + 0.72) * 0.47;
  for (const side of [-1, 1]) {
    const x = side * halfX;
    for (const sz of [-1, 1]) {
      const z = sz * halfZ;
      const leanX = decay * wobble(draw, 0.08);
      paint.built.bar(
        [x, wallH, z],
        [x + leanX, eaveY, z],
        [0.16, 0.16],
        R.timber,
        -0.05,
      );
      paint.built.bar(
        [x, eaveY - 0.68, z],
        [x - side * 0.68, eaveY - 0.04, z],
        [0.11, 0.11],
        R.timber,
        -0.02,
      );
    }
    paint.built.bar(
      [x, eaveY, -halfRoofZ],
      [x, eaveY, halfRoofZ],
      [0.14, 0.15],
      R.timber,
      -0.04,
    );
  }
  for (const sz of [-1, 1]) {
    const z = sz * halfZ;
    paint.built.bar(
      [-halfX - 0.14, eaveY, z],
      [halfX + 0.14, eaveY, z],
      [0.15, 0.16],
      R.timber,
      -0.03,
    );
    paint.built.bar(
      [0, eaveY, z],
      [0, ridgeY, z],
      [0.13, 0.13],
      R.timber,
      -0.04,
    );
    for (const side of [-1, 1]) {
      paint.built.bar(
        [0, eaveY + 0.18, z],
        [side * halfX * 0.55, lerp(eaveY, ridgeY, 0.56), z],
        [0.09, 0.09],
        R.timber,
        -0.03,
      );
    }
  }
  buildRoofFraming(spec, halfZ, runX, halfRoofZ);
}

/** Adds mossy tufts across a weathered lychgate roof. */
function addLychgateMoss(spec: GateSpec, runX: number, roofZ: number): void {
  const { paint, draw, ridgeY, eaveY, age, decay } = spec;
  if (age < 2) return;
  const count = age >= 4 ? 10 : 4;
  for (let i = 0; i < count; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const t = lerp(0.15, 0.85, draw());
    paint.part("fixture/moss-cushion", i % 6, mossCushion, {
      bag: "leaves",
      p: [
        side * runX * t,
        lerp(ridgeY + 0.08, eaveY - 0.1, t),
        wobble(draw, roofZ * 0.78),
      ],
      turn: draw() * TAU,
      size: lerp(0.2, 0.36, decay),
      full: lerp(0.45, 1, decay),
      row: R.moss,
      tone: -0.08,
    });
  }
}

/** Pitched overhanging clay-tile roof with stepped tile courses and ridge cresting. */
function buildRoof(spec: GateSpec): void {
  const { paint, draw, span, depth, eaveY, ridgeY, age, decay } = spec;
  const runX = span * 0.5 + 0.62;
  const riseY = ridgeY - eaveY + 0.18;
  const slopeLen = Math.hypot(runX, riseY);
  const pitch = Math.atan2(riseY, runX);
  const roofZ = depth + 0.72;
  const courses = 6;
  const cols = Math.max(5, Math.round(roofZ / 0.32));
  const tileW = (roofZ / cols) * 0.96;
  const tileD = (slopeLen / courses) * 1.12;
  for (const side of [-1, 1]) {
    for (let c = 0; c < courses; c++) {
      const t = (c + 0.5) / courses;
      const x = side * lerp(0.14, runX, t);
      const y = lerp(ridgeY + 0.05, eaveY - 0.16, t);
      for (let i = 0; i < cols; i++) {
        if (age >= 4 && draw() < 0.24) continue;
        const z = lerp(-roofZ * 0.48, roofZ * 0.48, (i + 0.5) / cols);
        const pose = new Matrix4()
          .makeTranslation(x, y, z)
          .multiply(
            new Matrix4().makeRotationZ(
              -side * pitch + decay * wobble(draw, 0.09),
            ),
          )
          .multiply(new Matrix4().makeRotationX(wobble(draw, 0.03)));
        const tileRow = age >= 3 && draw() < 0.28 ? R.lichen : R.clay;
        paint.wood.add(
          boxOf(tileD, 0.045, tileW),
          tileRow,
          -0.04 + wobble(draw, 0.11),
          pose,
        );
      }
    }
  }
  const ridgeCap = cylinderOf(0.09, 0.09, roofZ + 0.06, 8)
    .turnedX(Math.PI / 2)
    .shifted(0, ridgeY + 0.11, 0);
  paint.wood.add(ridgeCap, R.clay, 0.02);
  addLychgateMoss(spec, runX, roofZ);
}

/** Suspended forged-iron entry lantern hanging cleanly from the central collar tie beam. */
function buildEntryLantern(spec: GateSpec, lamps: Lamp[]): void {
  const { paint, draw, eaveY, age } = spec;
  const topY = collarTieY(spec);
  const cy = eaveY - 0.22;
  paint.wood.bar([0, topY, 0], [0, cy + 0.22, 0], [0.026, 0.026], R.dark, 0.06);
  paint.wood.add(coneOf(0.22, 0.16, 6).shifted(0, cy + 0.2, 0), R.dark, 0.08);
  paint.wood.add(
    cylinderOf(0.14, 0.09, 0.06, 6).shifted(0, cy - 0.19, 0),
    R.dark,
    0.06,
  );
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    paint.wood.bar(
      [Math.cos(a) * 0.12, cy - 0.17, Math.sin(a) * 0.12],
      [Math.cos(a) * 0.16, cy + 0.14, Math.sin(a) * 0.16],
      [0.02, 0.02],
      R.dark,
      0.08,
    );
  }
  if (age >= 4) {
    paint.wood.add(
      boxOf(0.1, 0.15, 0.1)
        .turnedZ(wobble(draw, 0.4))
        .shifted(0, cy - 0.06, 0),
      R.slate,
      -0.14,
    );
    return;
  }
  paint.wood.add(
    cylinderOf(0.13, 0.1, 0.28, 6).shifted(0, cy, 0),
    R.lamp,
    LAMP_TONE[age],
  );
  const reach = LAMP_REACH[age];
  if (reach > 0) lamps.push({ at: [0, cy, 0], reach });
}

/** Climbing roses/ivy framing the outer gate posts without blocking the lane. */
function dressGatePosts(spec: GateSpec): void {
  const { paint, draw, span, depth, wallH, eaveY, age, decay } = spec;
  const outX = span * 0.5 + 0.46;
  const count = age >= 3 ? 8 : 5;
  for (const side of [-1, 1]) {
    for (let i = 0; i < count; i++) {
      const y = lerp(wallH + 0.1, eaveY - 0.12, i / Math.max(1, count - 1));
      paint.part("fixture/leaf-spray", i % 6, leafSpray, {
        bag: "leaves",
        p: [side * outX, y, wobble(draw, depth * 0.6)],
        turn: draw() * TAU,
        size: lerp(0.28, 0.44, decay) * lerp(0.85, 1.15, draw()),
        full: lerp(0.8, 0.95, decay),
        row: age >= 3 ? R.ivy : R.leaf,
        tone: -0.04,
      });
      if (age <= 2 && i % 2 === 0) {
        paint.part("fixture/flower-tuft", i % 6, flowerTuft, {
          bag: "bloom",
          p: [side * (outX + 0.08), y, wobble(draw, depth * 0.5)],
          turn: draw() * TAU,
          size: 0.34,
          full: lerp(1, 0.45, age / 2),
          row: R.rose,
          tone: 0.06,
        });
      }
    }
  }
}

/** Builds a roofed timber lychgate with glowing entry lantern. */
export function lychgate(asked: LychgateAsked, parts: Parts): Form {
  const { weight, age, rand, stone = "honey" } = asked;
  const seed = Math.floor(rand.fork("lychgate").next() * 1e6);
  const draw = drawsFrom(seed * 113 + 31);
  const paint = new Paint(parts);
  const decay = DECAY[age];
  const scale = WEIGHT_SCALE[weight];
  const spec: GateSpec = {
    paint,
    draw,
    span: 2.4 * scale,
    depth: 1.55 * scale,
    eaveY: 2.38 * lerp(0.92, 1.1, weight / 4),
    ridgeY: 3.45 * lerp(0.92, 1.12, weight / 4),
    wallH: 0.78 * lerp(0.92, 1.08, weight / 4),
    age,
    decay,
    stone,
  };
  const solids: (Post | Block)[] = [];
  const lamps: Lamp[] = [];
  buildDwarfWalls(spec, solids);
  buildTimberArch(spec);
  buildRoof(spec);
  buildEntryLantern(spec, lamps);
  dressGatePosts(spec);
  dressFoot(paint, draw, spec.span * 0.6 + 0.5, age, 6 + weight * 2, R.rose);
  return finishFixture(paint, weight, solids, {
    sink: 0.45,
    lamps,
    frontPad: 1.4,
  });
}
