// Garden Sundial Plinth: carved octagonal stone pedestal on a low cobbled
// stone-plinth ring, engraved stone compass dial plate, crisp angled brass/
// bronze triangular gnomon, and tiny border herbs/flowers around the cobbled
// ring. At age 4: leaning pedestal, chipped dial edge, tarnished/bent gnomon,
// and overgrown meadow weeds.

import { TAU, type Vec3, lerp, oneOf } from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { boxOf, cylinderOf, torusOf, turnedOf } from "../bodies.ts";
import type { Age, Form, Lamp, Post } from "../form.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import { type StonePalette, mountPart } from "../parts/budget.ts";
import { stonePlinth } from "../parts/stone-plinth.ts";
import { Surface } from "../surface.ts";
import { Matrix4, Vector3 } from "../three.ts";
import {
  CIVIC_DECAY,
  CIVIC_SINK,
  type CivicBaseAsked,
  byWeight,
  civicFlowers,
  civicMoss,
  civicStream,
  civicWeeds,
  dressedBlock,
  finalizeCivic,
  resolveStone,
} from "./shared.ts";

export interface SundialAsked extends CivicBaseAsked {}

interface SundialSpec {
  readonly paint: Paint;
  readonly draw: Draw;
  readonly plinthR: number;
  readonly plinthH: number;
  readonly pedH: number;
  readonly dialR: number;
  readonly palette: StonePalette;
  readonly decay: number;
  readonly age: Age;
  readonly weight: SundialAsked["weight"];
}

/** Carved octagonal baluster stone pedestal, beveled table cap, and engraved compass dial plate. */
function buildPedestalAndDial(spec: SundialSpec): Matrix4 {
  const { paint, draw, plinthH, pedH, dialR, palette, decay, age } = spec;
  const leanX = age >= 4 ? wobble(draw, 0.16) : decay * wobble(draw, 0.05);
  const leanZ =
    age >= 4
      ? (draw() < 0.5 ? -1 : 1) * lerp(0.12, 0.2, draw())
      : decay * wobble(draw, 0.05);
  const pose = new Matrix4()
    .makeTranslation(0, plinthH - 0.02, 0)
    .multiply(new Matrix4().makeRotationX(leanX))
    .multiply(new Matrix4().makeRotationZ(leanZ));
  // Crisp stepped octagonal base collar + slender classical baluster shaft + chamfered corbel capital.
  const r = dialR * 0.36;
  const outline: readonly (readonly [number, number])[] = [
    [r * 1.95, 0],
    [r * 1.95, 0.1],
    [r * 1.62, 0.18],
    [r * 1.12, 0.26],
    [r * 0.88, pedH * 0.36],
    [r * 1.06, pedH * 0.52],
    [r * 0.82, pedH * 0.74],
    [r * 1.08, pedH * 0.83],
    [dialR * 0.82, pedH - 0.09],
    [dialR * 1.04, pedH],
  ];
  paint.wood.add(turnedOf(outline, 8), palette.main, palette.tone - 0.01, pose);
  // Crisp moulded square plinth shoe beneath the octagonal shaft.
  dressedBlock(
    paint,
    draw,
    pose.clone().multiply(new Matrix4().makeTranslation(0, 0.06, 0)),
    [r * 3.8, 0.12, r * 3.8],
    palette.trim,
    palette.tone + 0.02,
    0.018,
    0.1,
  );
  // Wide beveled octagonal dial table slab (chipped corner at age 4).
  const tableY = pedH + 0.055;
  const tableH = 0.11;
  if (age >= 4) {
    for (let i = 0; i < 7; i++) {
      const a = (i / 8) * TAU;
      const wp = pose
        .clone()
        .multiply(
          new Matrix4().makeTranslation(
            Math.sin(a) * dialR * 0.56,
            tableY,
            Math.cos(a) * dialR * 0.56,
          ),
        )
        .multiply(new Matrix4().makeRotationY(a));
      dressedBlock(
        paint,
        draw,
        wp,
        [dialR * 0.72, tableH, dialR * 0.68],
        palette.trim,
        palette.tone + 0.04,
        0.03,
        0.12,
      );
    }
    const fallenPose = new Matrix4()
      .makeTranslation(dialR * 1.4, plinthH + 0.05, dialR * 0.8)
      .multiply(new Matrix4().makeRotationY(draw() * TAU))
      .multiply(new Matrix4().makeRotationZ(0.32));
    dressedBlock(
      paint,
      draw,
      fallenPose,
      [dialR * 0.45, tableH, dialR * 0.42],
      palette.trim,
      palette.tone - 0.04,
      0.06,
      0.1,
    );
  } else {
    const slab = cylinderOf(dialR * 1.02, dialR * 1.12, tableH, 8).shifted(
      0,
      tableY,
      0,
    );
    paint.wood.add(slab, palette.trim, palette.tone + 0.04, pose);
  }
  buildDialPlateAndGnomon(spec, pose, tableY + tableH * 0.5);
  return pose;
}

/** Angled triangular brass/bronze gnomon blade (bent sideways & tarnished at age 4). */
function buildGnomon(
  spec: SundialSpec,
  pose: Matrix4,
  topY: number,
  plateR: number,
  metalRow: number,
  metalTone: number,
): void {
  const { paint, draw, age } = spec;
  const tarnished = age >= 4;
  const gnomonLen = plateR * 1.32;
  const gnomonH = plateR * 0.96;
  const bendPose = pose
    .clone()
    .multiply(new Matrix4().makeTranslation(0, topY + 0.03, 0))
    .multiply(new Matrix4().makeRotationZ(tarnished ? 0.46 : 0))
    .multiply(new Matrix4().makeRotationY(tarnished ? wobble(draw, 0.35) : 0));
  const halfT = 0.018;
  const pts: Vec3[] = [
    [-halfT, 0, gnomonLen * 0.46],
    [halfT, 0, gnomonLen * 0.46],
    [-halfT, 0, -gnomonLen * 0.48],
    [halfT, 0, -gnomonLen * 0.48],
    [-halfT, gnomonH, -gnomonLen * 0.4],
    [halfT, gnomonH, -gnomonLen * 0.4],
  ];
  const idx = [0, 2, 4, 1, 5, 3, 0, 4, 5, 0, 5, 1, 2, 3, 5, 2, 5, 4];
  paint.wood.add(Surface.of(pts, idx), metalRow, metalTone + 0.05, bendPose);
  paint.wood.bar(
    [0, 0.02, gnomonLen * 0.44],
    [0, gnomonH, -gnomonLen * 0.38],
    [0.04, 0.04],
    metalRow,
    metalTone + 0.09,
    bendPose,
  );
  paint.wood.bar(
    [0, 0.02, -gnomonLen * 0.44],
    [0, gnomonH * 0.96, -gnomonLen * 0.38],
    [0.034, 0.034],
    metalRow,
    metalTone,
    bendPose,
  );
}

/** Engraved stone/bronze compass dial face + angled triangular brass gnomon. */
function buildDialPlateAndGnomon(
  spec: SundialSpec,
  pose: Matrix4,
  topY: number,
): void {
  const { paint, dialR, decay, age } = spec;
  const tarnished = age >= 4;
  const metalRow = tarnished ? R.slate : R.gold;
  const metalTone = tarnished ? -0.14 : 0.08 - decay * 0.12;
  const plateR = dialR * 0.82;
  paint.wood.add(
    cylinderOf(plateR, plateR * 1.03, 0.035, 16).shifted(0, topY + 0.015, 0),
    tarnished ? R.stone : R.bone,
    tarnished ? -0.12 : 0.05,
    pose,
  );
  paint.wood.add(
    torusOf(plateR * 0.96, 0.024, 6, 16)
      .turnedX(Math.PI / 2)
      .shifted(0, topY + 0.032, 0),
    metalRow,
    metalTone,
    pose,
  );
  for (let h = 0; h < 12; h++) {
    const a = (h / 12) * TAU;
    const isCardinal = h % 3 === 0;
    const p: Vec3 = [
      Math.sin(a) * plateR * 0.62,
      topY + 0.045,
      Math.cos(a) * plateR * 0.62,
    ];
    const tick = boxOf(
      isCardinal ? 0.024 : 0.014,
      0.008,
      plateR * (isCardinal ? 0.42 : 0.28),
    )
      .turnedY(a)
      .shifted(...p);
    paint.wood.add(
      tick,
      isCardinal ? metalRow : R.dark,
      isCardinal ? metalTone : 0.04,
      pose,
    );
  }
  buildGnomon(spec, pose, topY, plateR, metalRow, metalTone);
}

/** Optional carved cardinal stone curb bollards/benches for larger weight 3..4 garden rings. */
function buildGardenSurround(spec: SundialSpec): void {
  const { paint, draw, plinthR, palette, decay, weight } = spec;
  if (weight < 3) return;
  const count = 4;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + Math.PI / 4;
    const d = plinthR + 0.34;
    const pose = new Matrix4()
      .makeTranslation(Math.sin(a) * d, 0.24, Math.cos(a) * d)
      .multiply(new Matrix4().makeRotationY(a))
      .multiply(new Matrix4().makeRotationZ(decay * wobble(draw, 0.22)));
    dressedBlock(
      paint,
      draw,
      pose,
      [0.32, 0.56, 0.32],
      palette.trim,
      palette.tone + 0.02,
      0.025,
      0.14,
    );
  }
}

/** Dainty border herbs & flowers around the cobbled ring at age 0..2; overgrown weeds & moss at age 3..4. */
function buildBorderPlanting(spec: SundialSpec, pedPose: Matrix4): void {
  const { paint, draw, plinthR, plinthH, pedH, decay, age } = spec;
  const ringCount = 12 + spec.weight * 2;
  if (age <= 2) {
    const herbRows = [R.violet, R.rose, R.sun, R.daisy, R.coral] as const;
    for (let i = 0; i < ringCount; i++) {
      const a = ((i + wobble(draw, 0.16)) / ringCount) * TAU;
      const d = plinthR + lerp(0.18, 0.54, draw());
      paint.part("civic/flowers", i % 6, civicFlowers, {
        bag: "bloom",
        p: [Math.sin(a) * d, 0.05, Math.cos(a) * d],
        turn: draw() * TAU,
        size: lerp(0.32, 0.48, draw()),
        full: lerp(1, 0.55, decay),
        row: oneOf(herbRows, draw),
        tone: 0.04 + wobble(draw, 0.08),
      });
    }
    return;
  }
  for (let i = 0; i < ringCount + 6; i++) {
    const a = draw() * TAU;
    const d = plinthR * lerp(0.65, 1.28, draw());
    const useMoss = i % 3 === 0;
    paint.part(
      useMoss ? "civic/moss" : "civic/weeds",
      i % 6,
      useMoss ? civicMoss : civicWeeds,
      {
        bag: "leaves",
        p: [
          Math.sin(a) * d,
          d < plinthR ? plinthH * 0.7 : 0.04,
          Math.cos(a) * d,
        ],
        turn: draw() * TAU,
        size: lerp(0.34, 0.58, draw()),
        full: 1,
        row: draw() < 0.55 ? R.lawn : R.moss,
        tone: -0.09 + wobble(draw, 0.08),
      },
    );
  }
  // Anchor shaft moss strictly onto the leaning pedestal surface via pedPose!
  for (let i = 0; i < 5; i++) {
    const a = draw() * TAU;
    const localY = lerp(0.12, pedH * 0.65, draw());
    const p = new Vector3(Math.sin(a) * 0.18, localY, Math.cos(a) * 0.18)
      .applyMatrix4(pedPose)
      .toArray();
    paint.part("civic/moss", i % 4, civicMoss, {
      bag: "leaves",
      p,
      turn: a,
      size: lerp(0.2, 0.3, draw()),
      full: 0.9,
      row: R.moss,
      tone: -0.1,
    });
  }
  for (let i = 0; i < 14; i++) {
    const a = draw() * TAU;
    const d = lerp(0.25, plinthR * 0.9, draw());
    paint.bags.leaves.add({
      p: [Math.sin(a) * d, plinthH + 0.06, Math.cos(a) * d],
      n: UP,
      dir: [wobble(draw, 0.3), 1, wobble(draw, 0.3)],
      w: lerp(0.08, 0.16, draw()),
      h: 0.025,
      mark: MARK.blade,
      row: R.wild,
      tone: -0.1,
      face: 0.8,
      seed: draw(),
    });
  }
}

/** Builds a carved garden Sundial Plinth with brass gnomon and border herbs. */
export function sundial(asked: SundialAsked, parts: Parts): Form {
  const { weight, age, rand } = asked;
  const { seed, draw } = civicStream(rand, "sundial");
  const { hue, palette } = resolveStone(asked.stone ?? "honey", draw);
  const plinthR = byWeight([1.28, 1.44, 1.62, 1.82, 2.02], weight);
  const plinthH = byWeight([0.28, 0.32, 0.36, 0.42, 0.46], weight);
  const pedH = byWeight([1.08, 1.18, 1.3, 1.42, 1.54], weight);
  const dialR = byWeight([0.44, 0.48, 0.54, 0.6, 0.66], weight);
  const paint = new Paint(parts);
  const plinth = stonePlinth(
    {
      age,
      seed: seed + 29,
      radius: plinthR,
      height: plinthH,
      steps: weight >= 3 ? 2 : 1,
      shape: "octagonal",
      stone: hue,
      sink: CIVIC_SINK,
      hasApron: true,
    },
    parts,
  );
  mountPart({ paint, parts }, plinth, [0, 0, 0]);
  const spec: SundialSpec = {
    paint,
    draw,
    plinthR,
    plinthH,
    pedH,
    dialR,
    palette,
    decay: CIVIC_DECAY[age],
    age,
    weight,
  };
  const pedPose = buildPedestalAndDial(spec);
  buildGardenSurround(spec);
  buildBorderPlanting(spec, pedPose);
  const solids: Post[] = [
    { at: [0, 0, 0], radius: dialR + 0.18, height: plinthH + pedH + 0.6 },
  ];
  const lamps: Lamp[] = [];
  return finalizeCivic(paint, solids, lamps, weight, plinthR + 1.4);
}
