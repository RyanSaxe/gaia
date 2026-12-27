// Weathered timber pier: oak pilings sunk 1.2 m into the waterbed, cross-bracing,
// uneven hand-sawn deck planks, rope-wrapped bollards, and barnacle/moss waterline
// band. Missing and tilted planks appear at high age.

import { TAU, drawsFrom, lerp, oneOf } from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { cylinderOf, torusOf } from "../bodies.ts";
import type { Age, Form, Post } from "../form.ts";
import { R } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import { Paint, type Parts, TINT } from "../paint/paint.ts";
import { spread } from "../paint/touches.ts";
import { normalized } from "../paint/turns.ts";
import { Surface } from "../surface.ts";
import { Matrix4 } from "../three.ts";
import { measureForm } from "./budget.ts";

export interface PierAsked {
  readonly age: Age;
  readonly seed: number;
  /** Length along +z in meters. */
  readonly length?: number;
  /** Deck width along x in meters. */
  readonly width?: number;
  /** Deck height above waterline y = 0 in meters. */
  readonly deckHeight?: number;
  /** Whether tall rope-wrapped mooring bollards rise above the deck. */
  readonly hasBollards?: boolean;
  /** Optional low side timber curb/rail. */
  readonly hasCurb?: boolean;
}

const DECAY = [0, 0.14, 0.42, 0.74, 1] as const;
const SINK = 1.2;

/** Shared waterline barnacle and moss band part (30 marks <= 64). */
function waterlineBand(marks: Marks, draw: Draw): void {
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * TAU + wobble(draw, 0.2);
    const isBarnacle = i >= 18;
    const y = isBarnacle ? lerp(-0.22, 0.14, draw()) : lerp(-0.1, 0.32, draw());
    const n = normalized([Math.cos(a), 0.18, Math.sin(a)]);
    marks.add({
      p: [Math.cos(a) * 0.54, y, Math.sin(a) * 0.54],
      n,
      dir: [-Math.sin(a), wobble(draw, 0.4), Math.cos(a)],
      w: isBarnacle ? lerp(0.08, 0.16, draw()) : lerp(0.14, 0.28, draw()),
      h: isBarnacle ? lerp(0.06, 0.12, draw()) : lerp(0.12, 0.24, draw()),
      mark: isBarnacle
        ? MARK.dots
        : oneOf([MARK.ragged, MARK.blot, MARK.birch], draw),
      row: isBarnacle ? R.bone : TINT,
      tone: isBarnacle ? lerp(-0.08, 0.1, draw()) : wobble(draw, 0.1),
      ao: 0.78 + 0.2 * draw(),
      face: 0.25,
      lift: 0.012,
      seed: draw(),
    });
  }
}

/** Shared damp deck moss patch (20 marks <= 64). */
function deckMoss(marks: Marks, draw: Draw): void {
  for (const [x, z] of spread(20, draw)) {
    const s = lerp(0.16, 0.3, draw());
    marks.add({
      p: [x * 0.8, 0.02, z * 0.8],
      n: UP,
      dir: [wobble(draw, 1), 0.1, wobble(draw, 1)],
      w: s,
      h: s * 0.75,
      mark: oneOf([MARK.ragged, MARK.blot, MARK.leaves], draw),
      row: TINT,
      tone: -0.08 + wobble(draw, 0.08),
      face: 0.2,
      lift: 0.01,
      seed: draw(),
    });
  }
}

interface PierSpec {
  readonly paint: Paint;
  readonly draw: Draw;
  readonly length: number;
  readonly width: number;
  readonly deckY: number;
  readonly bents: readonly number[];
  readonly decay: number;
  readonly age: Age;
  readonly solids: Post[];
}

/** One weathered oak piling with dark wet lower grain, bleached top, and waterline band. */
function addPiling(
  spec: PierSpec,
  x: number,
  z: number,
  topY: number,
  radius: number,
  isBollard: boolean,
  idx: number,
): void {
  const { paint, draw, decay, solids } = spec;
  const tall = topY + SINK;
  const leanX = decay * wobble(draw, 0.11);
  const leanZ = decay * wobble(draw, 0.11);
  const body = cylinderOf(radius * 0.92, radius * 1.06, tall, 10, 4);
  const tones = new Float32Array(body.count);
  for (let i = 0; i < body.count; i++) {
    const [, py] = body.place(i);
    const worldY = py + (topY - SINK) * 0.5;
    tones[i] =
      worldY < 0.25
        ? -0.22
        : lerp(-0.1, 0.08, (worldY - 0.25) / Math.max(0.5, topY));
  }
  const posed = new Surface(body.positions, body.normals, body.index, tones)
    .turnedX(leanX)
    .turnedZ(leanZ)
    .shifted(x, (topY - SINK) * 0.5, z);
  paint.wood.add(posed, R.timber, -0.04 + wobble(draw, 0.05));
  // Barnacle & moss waterline band hugging y = 0.
  paint.part("parts/pier-waterline", idx % 6, waterlineBand, {
    bag: "leaves",
    p: [x, 0.04, z],
    turn: draw() * TAU,
    size: radius * 2.15,
    mark: radius * 1.65,
    full: lerp(0.55, 1, decay),
    row: R.moss,
    tone: -0.1,
  });
  if (!isBollard) return;
  solids.push({ at: [x, 0, z], radius: radius + 0.08, height: topY });
  // Coiled hemp rope turns wrapped round the mooring bollard.
  const coils = spec.age >= 4 ? 2 : 4;
  for (let c = 0; c < coils; c++) {
    const ry = spec.deckY + 0.18 + c * 0.058 + wobble(draw, 0.008);
    const rope = torusOf(radius * 1.08, 0.028, 7, 14)
      .turnedX(Math.PI / 2 + wobble(draw, 0.06))
      .shifted(x + leanZ * -0.2, ry, z + leanX * 0.2);
    paint.wood.add(
      rope,
      spec.age >= 3 ? R.earth : R.straw,
      -0.02 + wobble(draw, 0.08),
    );
  }
}

/** Diagonal X cross-bracing between a bent's piling pair. */
function buildBraces(spec: PierSpec, pileX: number, z: number): void {
  const { paint, draw, deckY, decay } = spec;
  if (decay < 0.7 || draw() > 0.35) {
    paint.built.bar(
      [-pileX, 0.12, z],
      [pileX, deckY - 0.18, z],
      [0.08, 0.05],
      R.timber,
      -0.12,
    );
  }
  if (decay < 0.85 || draw() > 0.45) {
    paint.built.bar(
      [pileX, 0.12, z],
      [-pileX, deckY - 0.18, z],
      [0.08, 0.05],
      R.timber,
      -0.11,
    );
  }
}

/** One transverse piling bent: pair of pilings, cap beam and X-bracing. */
function buildBent(
  spec: PierSpec,
  b: number,
  z: number,
  pileX: number,
  hasBollards: boolean,
  startIdx: number,
): void {
  const { paint, draw, deckY, bents } = spec;
  const isEnd = b === 0 || b === bents.length - 1;
  for (const [sIdx, side] of ([-1, 1] as const).entries()) {
    const bollard = hasBollards && (isEnd || (b % 2 === 1 && side > 0));
    const topY = bollard ? deckY + 0.58 + wobble(draw, 0.06) : deckY - 0.06;
    addPiling(
      spec,
      side * pileX,
      z,
      topY,
      bollard ? 0.135 : 0.115,
      bollard,
      startIdx + sIdx,
    );
  }
  paint.built.bar(
    [-pileX - 0.14, deckY - 0.14, z],
    [pileX + 0.14, deckY - 0.14, z],
    [0.14, 0.16],
    R.timber,
    -0.08,
  );
  buildBraces(spec, pileX, z);
}

/** Pilings, transverse cap beams, X-braces, and longitudinal stringers. */
function buildSubstructure(spec: PierSpec, hasBollards: boolean): void {
  const { paint, width, deckY, bents } = spec;
  const pileX = width * 0.44;
  for (const [b, z] of bents.entries()) {
    buildBent(spec, b, z, pileX, hasBollards, b * 2);
  }
  const zStart = bents[0] as number;
  const zEnd = bents.at(-1) as number;
  for (const sx of [-pileX * 0.88, 0, pileX * 0.88]) {
    paint.built.bar(
      [sx, deckY - 0.06, zStart - 0.2],
      [sx, deckY - 0.06, zEnd + 0.2],
      [0.11, 0.14],
      R.timber,
      -0.07,
    );
  }
}

/** Computes plank span, offset and tilt depending on wear. */
function plankLayout(spec: PierSpec): {
  readonly span: number;
  readonly xOff: number;
  readonly dy: number;
  readonly tiltZ: number;
} {
  const { draw, width, decay } = spec;
  const isBroken = decay > 0.45 && draw() < decay * 0.34;
  if (!isBroken) {
    return {
      span: width + wobble(draw, 0.07),
      xOff: wobble(draw, 0.03),
      dy: wobble(draw, 0.01),
      tiltZ: wobble(draw, 0.015 + decay * 0.03),
    };
  }
  const span = width * lerp(0.55, 0.84, draw());
  const side = draw() < 0.5 ? -1 : 1;
  return {
    span,
    xOff: side * (width - span) * 0.45,
    dy: -0.04,
    tiltZ: wobble(draw, 0.26),
  };
}

/** One transverse deck plank with optional wear tilt and damp moss. */
function buildDeckPlank(
  spec: PierSpec,
  i: number,
  z: number,
  plankPitch: number,
): void {
  const { paint, draw, width, deckY, decay, age } = spec;
  if (draw() < (age >= 4 ? 0.28 : decay * 0.12)) return;
  const { span, xOff, dy, tiltZ } = plankLayout(spec);
  const tiltX = wobble(draw, 0.012 + decay * 0.025);
  const pose = new Matrix4()
    .makeTranslation(xOff, deckY + dy, z)
    .multiply(new Matrix4().makeRotationZ(tiltZ))
    .multiply(new Matrix4().makeRotationX(tiltX));
  paint.built.box(
    [0, 0, 0],
    [span, 0.055, plankPitch - 0.022],
    R.timber,
    0.02 - decay * 0.08 + wobble(draw, 0.09),
    { pose },
  );
  if (decay <= 0.2 || draw() >= 0.12 + decay * 0.32) return;
  paint.part("parts/pier-moss", i % 6, deckMoss, {
    bag: "leaves",
    p: [wobble(draw, width * 0.72), deckY + 0.03, z],
    turn: draw() * TAU,
    size: lerp(0.18, 0.34, decay),
    full: lerp(0.35, 1, decay),
    row: R.moss,
    tone: -0.1,
  });
}

/** Uneven hand-sawn deck planks; missing and broken-tilted planks at high age. */
function buildDeck(spec: PierSpec, hasCurb: boolean): void {
  const { paint, draw, length, width, deckY, age } = spec;
  const plankPitch = 0.24;
  const count = Math.max(4, Math.round(length / plankPitch));
  const zMin = -length * 0.5;
  for (let i = 0; i < count; i++) {
    buildDeckPlank(spec, i, zMin + (i + 0.5) * (length / count), plankPitch);
  }
  if (!hasCurb) return;
  for (const side of [-1, 1]) {
    if (age >= 4 && draw() < 0.4) continue;
    paint.built.bar(
      [side * (width * 0.47), deckY + 0.08, -length * 0.48],
      [side * (width * 0.47), deckY + 0.08, length * 0.48],
      [0.09, 0.09],
      R.timber,
      -0.04,
    );
  }
}

/** Builds a weathered timber pier sub-part sunk 1.2 m into the waterbed. */
export function pier(asked: PierAsked, parts: Parts): Form {
  const {
    age,
    seed,
    length = 4.8,
    width = 2.2,
    deckHeight = 0.75,
    hasBollards = true,
    hasCurb = false,
  } = asked;
  const draw = drawsFrom(seed * 151 + 29);
  const paint = new Paint(parts);
  const decay = DECAY[age];
  const bentCount = Math.max(2, Math.round(length / 1.55) + 1);
  const bents = Array.from({ length: bentCount }, (_, i) =>
    lerp(-length * 0.44, length * 0.44, i / (bentCount - 1)),
  );
  const solids: Post[] = [];
  const spec: PierSpec = {
    paint,
    draw,
    length,
    width,
    deckY: deckHeight,
    bents,
    decay,
    age,
    solids,
  };
  buildSubstructure(spec, hasBollards);
  buildDeck(spec, hasCurb);
  const size = measureForm([paint]);
  return {
    paints: [paint],
    ...size,
    sink: SINK,
    solids,
    lamps: [],
    front: { at: [0, 0, length * 0.5 + 1.1], turn: 0 },
  };
}
