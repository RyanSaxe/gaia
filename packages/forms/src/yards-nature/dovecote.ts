// Stone dovecote: tapered cylindrical coursed stone tower seated on the shared
// stonePlinth sub-part, with string-course perching ledges, dark pigeon holes,
// perched doves, conical clay-tile roof, and timber lantern cupola.

import { type Stream, TAU, drawsFrom, lerp, oneOf } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { boxOf, coneOf, cylinderOf, sphereOf, turnedOf } from "../bodies.ts";
import type { Age, Block, Form, Post, Weight } from "../form.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import { STONE_HUES, type StoneHue, mountPart } from "../parts/budget.ts";
import { stonePlinth } from "../parts/stone-plinth.ts";
import { Matrix4 } from "../three.ts";
import {
  DECAY,
  WEIGHT_SCALE,
  dressFoot,
  finishFixture,
  leafSpray,
  mossCushion,
} from "../wayfinding/shared.ts";

export interface DovecoteAsked {
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
  readonly stone?: StoneHue;
}

type CotePlan = "round" | "octagonal" | "square";

interface CoteSpec {
  readonly paint: Paint;
  readonly draw: Draw;
  readonly baseY: number;
  readonly baseR: number;
  readonly topR: number;
  readonly towerH: number;
  readonly plan: CotePlan;
  readonly roofRow: number;
  readonly age: Age;
  readonly decay: number;
  readonly stone: StoneHue;
}

const STONE_CHOICES: readonly StoneHue[] = ["honey", "silver", "chalk", "rose"];
const PLAN_CHOICES: readonly CotePlan[] = ["round", "octagonal", "square"];
const ROOF_CHOICES = [R.clay, R.lead, R.thatch] as const;

const PLAN_SIDES: Readonly<Record<CotePlan, number>> = {
  round: 16,
  octagonal: 8,
  square: 4,
};

/** Exact horizontal distance from center to the wall/roof surface at azimuth `a` (0 = +Z, pi/2 = +X). */
function surfaceRadius(plan: CotePlan, r: number, a: number): number {
  if (plan !== "square") return r;
  return (
    (r * Math.SQRT1_2) / Math.max(Math.abs(Math.sin(a)), Math.abs(Math.cos(a)))
  );
}

/** Outward face normal yaw angle for square walls (snaps to the nearest cardinal face). */
function surfaceNormalYaw(plan: CotePlan, a: number): number {
  if (plan !== "square") return a;
  if (Math.abs(Math.cos(a)) >= Math.abs(Math.sin(a))) {
    return Math.cos(a) >= 0 ? 0 : Math.PI;
  }
  return Math.sin(a) >= 0 ? Math.PI / 2 : -Math.PI / 2;
}

function addSquareCornerPosts(spec: CoteSpec): void {
  if (spec.plan !== "square") return;
  const { paint, baseY, baseR, topR, towerH } = spec;
  const botCorner = baseR * Math.SQRT1_2;
  const topCorner = topR * Math.SQRT1_2;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      paint.built.bar(
        [sx * botCorner, baseY, sz * botCorner],
        [sx * topCorner, baseY + towerH, sz * topCorner],
        [0.11, 0.11],
        R.timber,
        -0.04,
      );
    }
  }
}

/** Adds coursed ashlar/plaster texture marks on round, octagonal, or flat square tower walls. */
function buildWallMarks(
  spec: CoteSpec,
  hue: (typeof STONE_HUES)[StoneHue],
): void {
  const { paint, draw, baseY, baseR, topR, towerH, plan } = spec;
  const courses = 8;
  for (let c = 0; c < courses; c++) {
    const t = (c + 0.5) / courses;
    const y = baseY + t * towerH;
    const r = lerp(baseR, topR, t);
    if (plan === "square") {
      addSquareCourseMarks(paint, draw, hue, r, y, c);
      continue;
    }
    const rMark = r + 0.018;
    for (let i = 0; i < 12; i++) {
      const a = ((i + (c % 2) * 0.5) / 12) * TAU;
      const [cos, sin] = [Math.cos(a), Math.sin(a)];
      paint.bags.solids.add({
        p: [sin * rMark, y, cos * rMark],
        n: [sin, 0.08, cos],
        dir: [cos, 0, -sin],
        w: 0.22,
        h: 0.075,
        mark: MARK.flat,
        row: draw() < 0.72 ? hue.main : hue.alt,
        tone: hue.tone - 0.05 + wobble(draw, 0.1),
        face: 0,
        lift: 0.01,
        seed: draw(),
      });
    }
  }
}

/** Places one horizontal course of plaster/stone marks across the 4 flat square faces. */
function addSquareCourseMarks(
  paint: Paint,
  draw: Draw,
  hue: (typeof STONE_HUES)[StoneHue],
  r: number,
  y: number,
  c: number,
): void {
  const ap = r * Math.SQRT1_2 + 0.018;
  const halfSpan = r * Math.SQRT1_2 * 0.74;
  for (let f = 0; f < 4; f++) {
    const fa = (f * TAU) / 4;
    const [sin, cos] = [Math.sin(fa), Math.cos(fa)];
    for (let j = 0; j < 3; j++) {
      const u =
        lerp(-halfSpan, halfSpan, (j + 0.5) / 3) + ((c % 2) - 0.5) * 0.06;
      paint.bags.solids.add({
        p: [sin * ap + cos * u, y, cos * ap - sin * u],
        n: [sin, 0.08, cos],
        dir: [cos, 0, -sin],
        w: 0.2,
        h: 0.075,
        mark: MARK.flat,
        row: draw() < 0.72 ? hue.main : hue.alt,
        tone: hue.tone - 0.05 + wobble(draw, 0.1),
        face: 0,
        lift: 0.01,
        seed: draw(),
      });
    }
  }
}

/** Tapered stone drum or octagonal/square half-timbered dovecote tower with perching ledges. */
function buildTowerBody(spec: CoteSpec): void {
  const { paint, draw, baseY, baseR, topR, towerH, plan, stone, age, decay } =
    spec;
  const hue = STONE_HUES[stone];
  const sides = PLAN_SIDES[plan];
  const rotY = plan === "square" ? Math.PI / 4 : 0;
  const outline: readonly (readonly [number, number])[] = [
    [baseR * 1.03, baseY - 0.05],
    [baseR, baseY + 0.14],
    [lerp(baseR, topR, 0.45), baseY + towerH * 0.48],
    [lerp(baseR, topR, 0.5) + 0.1, baseY + towerH * 0.5],
    [lerp(baseR, topR, 0.5) + 0.1, baseY + towerH * 0.54],
    [lerp(baseR, topR, 0.55), baseY + towerH * 0.56],
    [topR, baseY + towerH - 0.12],
    [topR + 0.11, baseY + towerH - 0.05],
    [topR + 0.11, baseY + towerH + 0.04],
    [topR * 0.92, baseY + towerH + 0.06],
  ];
  paint.wood.add(
    turnedOf(outline, sides).turnedY(rotY),
    plan === "square" ? R.cream : hue.main,
    hue.tone - 0.03,
  );
  addSquareCornerPosts(spec);
  buildWallMarks(spec, hue);
  // Low arched oak keeper's door at ground level facing +Z, seated flush on the wall face.
  const doorH = Math.min(1.18, towerH * 0.44);
  const isSquare = plan === "square";
  const doorZ = isSquare
    ? lerp(baseR, topR, (doorH * 0.5) / towerH) * Math.SQRT1_2 - 0.02
    : baseR - 0.03;
  const archZ = isSquare
    ? lerp(baseR, topR, doorH / towerH) * Math.SQRT1_2 - 0.02
    : baseR - 0.03;
  const doorD = isSquare ? 0.14 : 0.12;
  paint.built.box(
    [0, baseY + doorH * 0.5, doorZ],
    [0.54, doorH, doorD],
    R.timber,
    -0.06,
  );
  paint.wood.add(
    cylinderOf(0.27, 0.27, doorD, 10)
      .turnedX(Math.PI / 2)
      .shifted(0, baseY + doorH, archZ),
    R.timber,
    -0.05,
  );
  // Dark recessed pigeon entry holes along the upper perching ledge + tiny perched doves.
  buildPigeonHoles(
    spec,
    baseY + towerH * 0.54,
    baseY + towerH * 0.58,
    lerp(baseR, topR, 0.58),
  );
  if (age < 2) return;
  for (let i = 0; i < (age >= 4 ? 7 : 3); i++) {
    const a = draw() * TAU;
    const t = draw() * 0.78;
    const r = surfaceRadius(plan, lerp(baseR, topR, t), a) + 0.035;
    paint.part("fixture/leaf-spray", i % 6, leafSpray, {
      bag: "leaves",
      p: [Math.sin(a) * r, baseY + t * towerH, Math.cos(a) * r],
      turn: surfaceNormalYaw(plan, a),
      size: lerp(0.24, 0.44, decay),
      full: lerp(0.5, 1, decay),
      row: R.ivy,
      tone: -0.08,
    });
  }
}

/** Places one perched dove on the string-course sill ledge. */
function placePerchedDove(
  paint: Paint,
  draw: Draw,
  x: number,
  y: number,
  z: number,
  yaw: number,
): void {
  const dovePose = new Matrix4()
    .makeTranslation(x, y, z)
    .multiply(new Matrix4().makeRotationY(yaw + wobble(draw, 0.6)));
  const row = draw() < 0.7 ? R.white : R.lead;
  paint.wood.add(
    sphereOf(0.065, 7, 5).scaled(0.85, 0.75, 1.35),
    row,
    0.04,
    dovePose,
  );
  paint.wood.add(
    sphereOf(0.038, 6, 4).shifted(0, 0.055, 0.05),
    row,
    0.06,
    dovePose,
  );
}

/** Places one dark pigeon entry hole and optional perched dove on the ledge below. */
function placePigeonHole(
  spec: CoteSpec,
  holeAt: readonly [number, number, number],
  doveAt: readonly [number, number, number],
  yaw: number,
): void {
  const { paint, draw, age } = spec;
  const pose = new Matrix4()
    .makeTranslation(holeAt[0], holeAt[1], holeAt[2])
    .multiply(new Matrix4().makeRotationY(yaw));
  paint.wood.add(boxOf(0.12, 0.18, 0.08), R.dark, -0.08, pose);
  const doveChance = age === 0 ? 0.55 : 0.3;
  if (age <= 2 && draw() < doveChance) {
    placePerchedDove(paint, draw, doveAt[0], doveAt[1], doveAt[2], yaw);
  }
}

/** Ring of dark alighting holes and small sculpted doves perching on the stone sill. */
function buildPigeonHoles(
  spec: CoteSpec,
  ledgeY: number,
  sillY: number,
  r: number,
): void {
  const doveY = ledgeY + 0.05;
  if (spec.plan === "square") {
    const ap = r * Math.SQRT1_2;
    for (let f = 0; f < 4; f++) {
      const fa = (f * TAU) / 4;
      const [sin, cos] = [Math.sin(fa), Math.cos(fa)];
      for (const side of [-1, 1]) {
        const u = side * ap * 0.34;
        placePigeonHole(
          spec,
          [
            sin * (ap + 0.01) + cos * u,
            sillY + 0.12,
            cos * (ap + 0.01) - sin * u,
          ],
          [sin * (ap + 0.055) + cos * u, doveY, cos * (ap + 0.055) - sin * u],
          fa,
        );
      }
    }
    return;
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.2;
    placePigeonHole(
      spec,
      [Math.sin(a) * (r + 0.01), sillY + 0.12, Math.cos(a) * (r + 0.01)],
      [Math.sin(a) * (r + 0.08), doveY, Math.cos(a) * (r + 0.08)],
      a,
    );
  }
}

/** Timber-louvered glover cupola perched at the roof apex plus aged roof moss. */
function buildCupolaAndMoss(
  spec: CoteSpec,
  eaveY: number,
  eaveR: number,
  roofH: number,
): void {
  const { paint, draw, age, decay } = spec;
  const cupY = eaveY + roofH - 0.12;
  const lean = new Matrix4()
    .makeTranslation(0, cupY, 0)
    .multiply(new Matrix4().makeRotationZ(decay * wobble(draw, 0.24)));
  paint.wood.add(
    cylinderOf(0.32, 0.34, 0.44, 8).shifted(0, 0.22, 0),
    R.dark,
    -0.06,
    lean,
  );
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    paint.built.bar(
      [Math.sin(a) * 0.34, 0, Math.cos(a) * 0.34],
      [Math.sin(a) * 0.33, 0.46, Math.cos(a) * 0.33],
      [0.055, 0.055],
      R.timber,
      0.02,
      lean,
    );
  }
  paint.wood.add(coneOf(0.46, 0.46, 8).shifted(0, 0.68, 0), R.lead, 0.02, lean);
  paint.wood.add(
    cylinderOf(0.025, 0.04, 0.22, 6).shifted(0, 0.98, 0),
    R.dark,
    0.08,
    lean,
  );
  if (age < 2) return;
  const count = age >= 4 ? 6 : 2;
  for (let i = 0; i < count; i++) {
    const a = draw() * TAU;
    const rMoss = surfaceRadius(spec.plan, eaveR * 0.66, a) + 0.02;
    paint.part("fixture/moss-cushion", i % 6, mossCushion, {
      bag: "leaves",
      p: [Math.sin(a) * rMoss, eaveY + roofH * 0.34, Math.cos(a) * rMoss],
      turn: draw() * TAU,
      size: lerp(0.18, 0.34, decay),
      full: lerp(0.45, 1, decay),
      row: R.moss,
      tone: -0.08,
    });
  }
}

/** Hand-laid shingle tiers seated flat along the 4 pyramidal faces of a square dovecote roof. */
function buildSquareRoofShingles(
  spec: CoteSpec,
  eaveY: number,
  eaveR: number,
  roofH: number,
): void {
  const { paint, draw, roofRow, age, decay } = spec;
  const eaveAp = eaveR * Math.SQRT1_2;
  const pyramidSlope = Math.atan2(roofH, eaveAp);
  for (let tier = 0; tier < 6; tier++) {
    const t = (tier + 0.35) / 6;
    const hFrac = t * 0.88;
    const y = eaveY + hFrac * roofH;
    const faceAp = Math.max(0.2, eaveAp * (1 - hFrac));
    const faceW = faceAp * 2;
    const perFace = Math.max(2, Math.round(faceW / 0.24));
    const tileW = (faceW / perFace) * 0.96;
    const dist = faceAp + 0.022;
    for (let f = 0; f < 4; f++) {
      const fa = (f * TAU) / 4;
      const [sin, cos] = [Math.sin(fa), Math.cos(fa)];
      for (let i = 0; i < perFace; i++) {
        if (age >= 4 && draw() < 0.26) continue;
        const u = lerp(
          -faceAp + tileW * 0.5,
          faceAp - tileW * 0.5,
          (i + 0.5) / perFace,
        );
        const pose = new Matrix4()
          .makeTranslation(sin * dist + cos * u, y, cos * dist - sin * u)
          .multiply(new Matrix4().makeRotationY(fa))
          .multiply(
            new Matrix4().makeRotationX(
              pyramidSlope - 0.06 + decay * wobble(draw, 0.08),
            ),
          );
        const row = age >= 3 && draw() < 0.28 ? R.lichen : roofRow;
        paint.wood.add(
          boxOf(tileW, 0.032, 0.28),
          row,
          -0.02 + wobble(draw, 0.1),
          pose,
        );
      }
    }
  }
}

/** Steep conical or pyramidal roof and timber-louvered lantern glover cupola. */
function buildConicalRoof(spec: CoteSpec): void {
  const { paint, draw, baseY, topR, towerH, plan, roofRow, age, decay } = spec;
  const eaveY = baseY + towerH;
  const roofH = topR * lerp(1.25, 1.72, draw());
  const eaveR = topR + 0.36;
  const coneSlope = Math.atan2(roofH, eaveR);
  const roofSides = PLAN_SIDES[plan];
  const rotY = plan === "square" ? Math.PI / 4 : 0;
  paint.wood.add(
    coneOf(eaveR, roofH, roofSides)
      .turnedY(rotY)
      .shifted(0, eaveY + roofH * 0.5, 0),
    roofRow,
    -0.06 - decay * 0.06,
  );
  if (plan === "square") {
    buildSquareRoofShingles(spec, eaveY, eaveR, roofH);
    buildCupolaAndMoss(spec, eaveY, eaveR, roofH);
    return;
  }
  // Hand-laid overlapping shingle tiles aligned cleanly along the conical slope.
  for (let tier = 0; tier < 6; tier++) {
    const t = (tier + 0.35) / 6;
    const r = lerp(eaveR * 0.97, 0.28, t) + 0.025;
    const y = eaveY + t * roofH * 0.9;
    const count = Math.max(8, Math.round((TAU * r) / 0.24));
    const tileW = ((TAU * r) / count) * 0.96;
    for (let i = 0; i < count; i++) {
      if (age >= 4 && draw() < 0.26) continue;
      const a = ((i + (tier % 2) * 0.5) / count) * TAU;
      const pose = new Matrix4()
        .makeTranslation(Math.sin(a) * r, y, Math.cos(a) * r)
        .multiply(new Matrix4().makeRotationY(a))
        .multiply(
          new Matrix4().makeRotationX(
            coneSlope - 0.08 + decay * wobble(draw, 0.08),
          ),
        );
      const row = age >= 3 && draw() < 0.28 ? R.lichen : roofRow;
      paint.wood.add(
        boxOf(tileW, 0.032, 0.28),
        row,
        -0.02 + wobble(draw, 0.1),
        pose,
      );
    }
  }
  buildCupolaAndMoss(spec, eaveY, eaveR, roofH);
}

/** Builds a compositional storybook dovecote (round, octagonal, or square half-timbered) on a deep stone plinth. */
export function dovecote(asked: DovecoteAsked, parts: Parts): Form {
  const { weight, age, rand } = asked;
  const seed = Math.floor(rand.fork("dovecote").next() * 1e6);
  const draw = drawsFrom(seed * 149 + 29);
  const stone = asked.stone ?? oneOf(STONE_CHOICES, draw);
  const plan = oneOf(PLAN_CHOICES, draw);
  const roofRow = oneOf(ROOF_CHOICES, draw);
  const paint = new Paint(parts);
  const decay = DECAY[age];
  const scale = WEIGHT_SCALE[weight];
  const plinthR = 1.24 * scale * lerp(0.94, 1.08, draw());
  const plinthH = 0.42 * lerp(0.88, 1.12, weight / 4);
  const solids: (Post | Block)[] = [];
  const plinth = stonePlinth(
    {
      age,
      seed: seed + 5,
      radius: plinthR,
      height: plinthH,
      steps: 1,
      shape: plan === "round" ? "circular" : "octagonal",
      stone,
      sink: 1.2,
      hasApron: true,
    },
    parts,
  );
  mountPart({ paint, parts, solids }, plinth, [0, 0, 0], 0);
  const spec: CoteSpec = {
    paint,
    draw,
    baseY: plinthH,
    baseR: 0.94 * scale,
    topR: 0.82 * scale * lerp(0.92, 1.06, draw()),
    towerH: 2.35 * scale * lerp(0.88, 1.16, draw()),
    plan,
    roofRow,
    age,
    decay,
    stone,
  };
  buildTowerBody(spec);
  buildConicalRoof(spec);
  solids.push({
    at: [0, 0, 0],
    radius: spec.baseR + 0.08,
    height: plinthH + spec.towerH,
  });
  dressFoot(paint, draw, plinthR + 0.45, age, 6 + weight * 2, R.daisy);
  return finishFixture(paint, weight, solids, { sink: 1.2, frontPad: 1.4 });
}
