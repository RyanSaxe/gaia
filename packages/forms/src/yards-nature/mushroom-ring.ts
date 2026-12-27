// Fairy mushroom ring: organic circle of painted woodland toadstools with
// polka-dot caps, pale gills, woodland ferns, and damp mossy fairy turf.

import { type Stream, TAU, drawsFrom, lerp, oneOf } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { turnedOf } from "../bodies.ts";
import type { Age, Form, Weight } from "../form.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { Matrix4, Vector3 } from "../three.ts";
import {
  DECAY,
  WEIGHT_SCALE,
  dressFoot,
  fernSpray,
  finishFixture,
  mossCushion,
} from "../wayfinding/shared.ts";

export interface MushroomRingAsked {
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
}

const CAP_ROWS = [R.poppy, R.coral, R.ochre, R.poppy] as const;

/** One sculpted woodland toadstool with curved pale stem, skirt, gills, and spotted cap. */
function addToadstool(
  paint: Paint,
  draw: Draw,
  x: number,
  z: number,
  height: number,
  capR: number,
  capRow: number,
  age: Age,
  decay: number,
): void {
  const collapsed = age >= 4 && draw() < 0.35;
  const tilt = collapsed
    ? lerp(0.65, 1.15, draw())
    : wobble(draw, 0.16 + decay * 0.2);
  const pose = new Matrix4()
    .makeTranslation(x, 0, z)
    .multiply(new Matrix4().makeRotationY(draw() * TAU))
    .multiply(new Matrix4().makeRotationZ(tilt));
  const stemR = capR * 0.24;
  const stemOutline: readonly (readonly [number, number])[] = [
    [stemR * 1.45, -0.04],
    [stemR * 1.1, height * 0.18],
    [stemR * 0.85, height * 0.65],
    [stemR * 1.25, height * 0.72],
    [stemR * 0.75, height * 0.96],
  ];
  paint.wood.add(turnedOf(stemOutline, 8), R.cream, -0.04 - decay * 0.08, pose);
  // Sculpted dome/parasol toadstool cap.
  const capH = capR * lerp(0.55, 0.88, draw());
  const capOutline: readonly (readonly [number, number])[] = [
    [stemR * 0.7, height - 0.02],
    [capR * 0.96, height - 0.015],
    [capR, height + capH * 0.14],
    [capR * 0.88, height + capH * 0.5],
    [capR * 0.56, height + capH * 0.82],
    [0.008, height + capH],
  ];
  const actualRow = age >= 4 && draw() < 0.5 ? R.rust : capRow;
  paint.wood.add(
    turnedOf(capOutline, 12),
    actualRow,
    0.03 - decay * 0.12 + wobble(draw, 0.07),
    pose,
  );
  // Crisp painted cream polka-dot spots transformed with the cap pose so tilted caps stay accurate.
  const spots = age >= 4 ? 3 : 6;
  for (let s = 0; s < spots; s++) {
    const a = (s / spots) * TAU + wobble(draw, 0.4);
    const rFrac = lerp(0.28, 0.78, draw());
    const localY = height + capH * (1 - rFrac * rFrac * 0.72) + 0.012;
    const sr = capR * rFrac;
    const localPos = new Vector3(
      Math.cos(a) * sr,
      localY,
      Math.sin(a) * sr,
    ).applyMatrix4(pose);
    const localN = new Vector3(Math.cos(a) * 0.5, 0.85, Math.sin(a) * 0.5)
      .transformDirection(pose)
      .normalize();
    paint.bags.bloom.add({
      p: localPos.toArray(),
      n: localN.toArray(),
      dir: normalized([Math.cos(a), 0.1, Math.sin(a)]),
      w: capR * lerp(0.14, 0.24, draw()),
      h: capR * lerp(0.14, 0.24, draw()),
      mark: MARK.dab,
      row: R.white,
      tone: 0.06,
      face: 0.25,
      lift: 0.012,
      seed: draw(),
    });
  }
}

/** Builds a fairy mushroom ring of painted toadstools and ferns in damp turf. */
export function mushroomRing(asked: MushroomRingAsked, parts: Parts): Form {
  const { weight, age, rand } = asked;
  const seed = Math.floor(rand.fork("mushroom-ring").next() * 1e6);
  const draw = drawsFrom(seed * 251 + 83);
  const paint = new Paint(parts);
  const decay = DECAY[age];
  const scale = WEIGHT_SCALE[weight];
  const ringR = 1.05 * scale;
  const clusters = 8 + weight * 3;
  for (let i = 0; i < clusters; i++) {
    if (age >= 4 && i % 4 === 0) continue;
    const a = (i / clusters) * TAU + wobble(draw, 0.18);
    const d = ringR * lerp(0.86, 1.14, draw());
    const cx = Math.cos(a) * d;
    const cz = Math.sin(a) * d;
    const mainRow = oneOf(CAP_ROWS, draw);
    const h = lerp(0.24, 0.44, draw()) * scale;
    const capR = lerp(0.13, 0.22, draw()) * scale;
    addToadstool(paint, draw, cx, cz, h, capR, mainRow, age, decay);
    // Companion button toadstool sprouting beside the main cap.
    const ba = a + 0.35;
    addToadstool(
      paint,
      draw,
      cx + Math.cos(ba) * capR * 1.15,
      cz + Math.sin(ba) * capR * 1.15,
      h * lerp(0.42, 0.65, draw()),
      capR * lerp(0.45, 0.66, draw()),
      mainRow,
      age,
      decay,
    );
    // Damp moss cushion hugging the ring turf.
    paint.part("fixture/moss-cushion", i % 6, mossCushion, {
      bag: "leaves",
      p: [cx, 0.01, cz],
      turn: draw() * TAU,
      size: lerp(0.26, 0.42, draw()) * scale,
      full: lerp(0.8, 1, decay),
      row: i % 2 === 0 ? R.moss : R.deep,
      tone: -0.08,
    });
  }
  // Delicate woodland ferns framing the outside of the ring.
  const ferns = 4 + weight * 2;
  for (let i = 0; i < ferns; i++) {
    const a = (i / ferns) * TAU + 0.4;
    const d = ringR * lerp(1.18, 1.42, draw());
    paint.part("fixture/fern-spray", i % 6, fernSpray, {
      bag: "leaves",
      p: [Math.cos(a) * d, 0.01, Math.sin(a) * d],
      turn: draw() * TAU,
      size: lerp(0.38, 0.62, draw()) * scale,
      full: lerp(0.95, 0.65, decay),
      row: age >= 4 && draw() < 0.3 ? R.rust : R.leaf,
      tone: -0.04,
    });
  }
  dressFoot(paint, draw, ringR * 1.12, age, 8 + weight * 2, R.daisy);
  // Fairy rings are low and walkable (no tall blocking solids).
  return finishFixture(paint, weight, [], {
    sink: 0.05,
    drape: 0.85,
    frontPad: 0.9,
  });
}
