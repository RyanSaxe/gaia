// Organic woodland mushroom glade: natural-scale chanterelle, honey-ochre,
// russet parasol, and mossy shelf-log fungal clusters nestled in woodland
// ferns and damp moss (no giant cartoon red polka-dot toadstools).

import { type Stream, TAU, drawsFrom, lerp, oneOf } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { cylinderOf, turnedOf } from "../bodies.ts";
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
  roughBlock,
} from "../wayfinding/shared.ts";

export interface MushroomRingAsked {
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
}

type FungiSpecies = "chanterelle" | "russet-parasol" | "mossy-log";

const SPECIES: readonly FungiSpecies[] = [
  "chanterelle",
  "russet-parasol",
  "mossy-log",
];

/** One natural-scale woodland mushroom with tapered pale stem and softly domed/fluted cap. */
function addMushroom(
  paint: Paint,
  draw: Draw,
  x: number,
  y: number,
  z: number,
  height: number,
  capR: number,
  capRow: number,
  spotted: boolean,
  age: Age,
  decay: number,
): void {
  const collapsed = age >= 4 && draw() < 0.35;
  const tilt = collapsed
    ? lerp(0.55, 1.05, draw())
    : wobble(draw, 0.16 + decay * 0.18);
  const pose = new Matrix4()
    .makeTranslation(x, y, z)
    .multiply(new Matrix4().makeRotationY(draw() * TAU))
    .multiply(new Matrix4().makeRotationZ(tilt));
  const stemR = capR * 0.26;
  const stemOutline: readonly (readonly [number, number])[] = [
    [stemR * 1.4, -0.06],
    [stemR * 1.05, height * 0.25],
    [stemR * 0.85, height * 0.72],
    [stemR * 0.72, height * 0.96],
  ];
  paint.wood.add(turnedOf(stemOutline, 8), R.cream, -0.06 - decay * 0.08, pose);
  const capH = capR * lerp(0.45, 0.76, draw());
  const capOutline: readonly (readonly [number, number])[] = [
    [stemR * 0.7, height - 0.012],
    [capR * 0.96, height - 0.008],
    [capR, height + capH * 0.16],
    [capR * 0.86, height + capH * 0.54],
    [capR * 0.52, height + capH * 0.84],
    [0.006, height + capH],
  ];
  const actualRow = age >= 4 && draw() < 0.55 ? R.rust : capRow;
  paint.wood.add(
    turnedOf(capOutline, 10),
    actualRow,
    -0.02 - decay * 0.1 + wobble(draw, 0.07),
    pose,
  );
  if (!spotted) return;
  const spots = age >= 4 ? 2 : 4;
  for (let s = 0; s < spots; s++) {
    const a = (s / spots) * TAU + wobble(draw, 0.5);
    const rFrac = lerp(0.32, 0.74, draw());
    const localY = height + capH * (1 - rFrac * rFrac * 0.72) + 0.008;
    const localPos = new Vector3(
      Math.cos(a) * capR * rFrac,
      localY,
      Math.sin(a) * capR * rFrac,
    ).applyMatrix4(pose);
    const localN = new Vector3(Math.cos(a) * 0.5, 0.85, Math.sin(a) * 0.5)
      .transformDirection(pose)
      .normalize();
    paint.bags.bloom.add({
      p: localPos.toArray(),
      n: localN.toArray(),
      dir: normalized([Math.cos(a), 0.1, Math.sin(a)]),
      w: capR * lerp(0.11, 0.16, draw()),
      h: capR * lerp(0.11, 0.16, draw()),
      mark: MARK.dab,
      row: R.cream,
      tone: 0.02,
      face: 0.25,
      lift: 0.008,
      seed: draw(),
    });
  }
}

/** Mossy half-buried fallen birch/oak nurse log with clustered shelf fungi seated on its rotated bark. */
function buildMossyNurseLog(
  paint: Paint,
  draw: Draw,
  scale: number,
  age: Age,
  decay: number,
): void {
  const len = 1.45 * scale;
  const r = 0.17 * scale;
  const yaw = wobble(draw, 0.8);
  const tilt = 0.05;
  const logFrame = new Matrix4()
    .makeTranslation(0, r * 0.42, 0)
    .multiply(new Matrix4().makeRotationY(yaw));
  const pose = logFrame
    .clone()
    .multiply(new Matrix4().makeRotationZ(Math.PI / 2 + tilt));
  paint.wood.add(
    cylinderOf(r * 0.88, r * 1.08, len, 10),
    R.bark,
    -0.08 - decay * 0.06,
    pose,
  );
  // Shelf clusters & tiny ochre caps fruiting directly along the rotated damp log bark.
  for (let i = 0; i < 8; i++) {
    const lx = lerp(-len * 0.42, len * 0.42, i / 7) + wobble(draw, 0.06);
    const lz = wobble(draw, r * 1.1);
    const localR = lerp(r * 0.88, r * 1.08, (lx + len * 0.5) / len);
    const crownY =
      Math.sqrt(Math.max(0.01, localR * localR - lz * lz)) * 0.72 -
      lx * Math.sin(tilt);
    const worldPos = new Vector3(lx, crownY, lz).applyMatrix4(logFrame);
    const row = oneOf([R.ochre, R.cream, R.thatch], draw);
    addMushroom(
      paint,
      draw,
      worldPos.x,
      Math.max(0.02, worldPos.y),
      worldPos.z,
      lerp(0.08, 0.18, draw()) * scale,
      lerp(0.055, 0.105, draw()) * scale,
      row,
      false,
      age,
      decay,
    );
  }
}

function scatterRingClusters(
  paint: Paint,
  draw: Draw,
  opts: {
    readonly species: FungiSpecies;
    readonly ringR: number;
    readonly scale: number;
    readonly weight: Weight;
    readonly age: Age;
    readonly decay: number;
  },
): void {
  const { species, ringR, scale, weight, age, decay } = opts;
  const palette =
    species === "chanterelle"
      ? ([R.ochre, R.thatch, R.gold, R.cream] as const)
      : ([R.clay, R.rosy, R.ochre, R.cream] as const);
  const clusters = 7 + weight * 3;
  for (let i = 0; i < clusters; i++) {
    if (age >= 4 && i % 4 === 0) continue;
    const a = (i / clusters) * TAU + wobble(draw, 0.25);
    const d = ringR * lerp(0.75, 1.15, draw());
    const cx = Math.cos(a) * d;
    const cz = Math.sin(a) * d;
    const mainRow = oneOf(palette, draw);
    const h = lerp(0.11, 0.23, draw()) * scale;
    const capR = lerp(0.06, 0.115, draw()) * scale;
    const spotted = species === "russet-parasol" && i % 3 === 0;
    addMushroom(paint, draw, cx, 0, cz, h, capR, mainRow, spotted, age, decay);
    const ba = a + 0.42;
    addMushroom(
      paint,
      draw,
      cx + Math.cos(ba) * capR * 1.25,
      0,
      cz + Math.sin(ba) * capR * 1.25,
      h * lerp(0.45, 0.68, draw()),
      capR * lerp(0.48, 0.7, draw()),
      mainRow,
      false,
      age,
      decay,
    );
    paint.part("fixture/moss-cushion", i % 6, mossCushion, {
      bag: "leaves",
      p: [cx, 0.01, cz],
      turn: draw() * TAU,
      size: lerp(0.28, 0.45, draw()) * scale,
      full: lerp(0.85, 1, decay),
      row: i % 2 === 0 ? R.moss : R.deep,
      tone: -0.08,
    });
  }
}

/** Builds an organic natural-scale woodland mushroom glade with ferns and mossy stones. */
export function mushroomRing(asked: MushroomRingAsked, parts: Parts): Form {
  const { weight, age, rand } = asked;
  const seed = Math.floor(rand.fork("mushroom-ring").next() * 1e6);
  const draw = drawsFrom(seed * 251 + 83);
  const paint = new Paint(parts);
  const decay = DECAY[age];
  const scale = WEIGHT_SCALE[weight];
  const species = SPECIES[seed % SPECIES.length] ?? "chanterelle";
  const ringR = 0.92 * scale;

  if (species === "mossy-log") {
    buildMossyNurseLog(paint, draw, scale, age, decay);
  } else {
    roughBlock(
      paint,
      draw,
      new Matrix4()
        .makeTranslation(wobble(draw, 0.32), -0.02, wobble(draw, 0.32))
        .multiply(new Matrix4().makeRotationY(draw() * TAU)),
      [0.52 * scale, 0.32 * scale, 0.42 * scale],
      R.stone,
      -0.06,
      0.06,
      0.16,
    );
  }

  scatterRingClusters(paint, draw, {
    species,
    ringR,
    scale,
    weight,
    age,
    decay,
  });
  const ferns = 5 + weight * 2;
  for (let i = 0; i < ferns; i++) {
    const a = (i / ferns) * TAU + 0.35;
    const d = ringR * lerp(1.05, 1.38, draw());
    paint.part("fixture/fern-spray", i % 6, fernSpray, {
      bag: "leaves",
      p: [Math.cos(a) * d, 0.01, Math.sin(a) * d],
      turn: draw() * TAU,
      size: lerp(0.42, 0.68, draw()) * scale,
      full: lerp(0.95, 0.65, decay),
      row: age >= 4 && draw() < 0.3 ? R.rust : R.leaf,
      tone: -0.04,
    });
  }
  dressFoot(paint, draw, ringR * 1.15, age, 8 + weight * 2);
  return finishFixture(paint, weight, [], {
    sink: 0.25,
    drape: 0.85,
    frontPad: 0.9,
  });
}
