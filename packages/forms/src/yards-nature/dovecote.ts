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

function addSquareCornerPosts(spec: CoteSpec): void {
  if (spec.plan !== "square") return;
  const { paint, baseY, baseR, towerH } = spec;
  const corner = baseR * 0.7;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      paint.built.bar(
        [sx * corner, baseY, sz * corner],
        [sx * corner * 0.92, baseY + towerH, sz * corner * 0.92],
        [0.11, 0.11],
        R.timber,
        -0.04,
      );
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
  // Hand-brushed coursed ashlar stone texture marks around the drum.
  const courses = 8;
  for (let c = 0; c < courses; c++) {
    const t = (c + 0.5) / courses;
    const y = baseY + t * towerH;
    const r = lerp(baseR, topR, t) + 0.018;
    for (let i = 0; i < 12; i++) {
      const a = ((i + (c % 2) * 0.5) / 12) * TAU;
      const [cos, sin] = [Math.cos(a), Math.sin(a)];
      paint.bags.solids.add({
        p: [sin * r, y, cos * r],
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
  // Low arched oak keeper's door at ground level facing +Z.
  const doorH = Math.min(1.18, towerH * 0.44);
  paint.built.box(
    [0, baseY + doorH * 0.5, baseR - 0.03],
    [0.54, doorH, 0.12],
    R.timber,
    -0.06,
  );
  paint.wood.add(
    cylinderOf(0.27, 0.27, 0.12, 10)
      .turnedX(Math.PI / 2)
      .shifted(0, baseY + doorH, baseR - 0.03),
    R.timber,
    -0.05,
  );
  // Dark recessed pigeon entry holes along the upper perching ledge + tiny perched doves.
  buildPigeonHoles(spec, baseY + towerH * 0.58, lerp(baseR, topR, 0.58));
  if (age >= 2) {
    for (let i = 0; i < (age >= 4 ? 7 : 3); i++) {
      const a = draw() * TAU;
      const t = draw() * 0.78;
      const r = lerp(baseR, topR, t) + 0.04;
      paint.part("fixture/leaf-spray", i % 6, leafSpray, {
        bag: "leaves",
        p: [Math.sin(a) * r, baseY + t * towerH, Math.cos(a) * r],
        turn: a,
        size: lerp(0.24, 0.44, decay),
        full: lerp(0.5, 1, decay),
        row: R.ivy,
        tone: -0.08,
      });
    }
  }
}

/** Ring of dark alighting holes and small sculpted doves perching on the stone sill. */
function buildPigeonHoles(spec: CoteSpec, sillY: number, r: number): void {
  const { paint, draw, age } = spec;
  const holes = 8;
  for (let i = 0; i < holes; i++) {
    const a = (i / holes) * TAU + 0.2;
    const pose = new Matrix4()
      .makeTranslation(
        Math.sin(a) * (r + 0.01),
        sillY + 0.12,
        Math.cos(a) * (r + 0.01),
      )
      .multiply(new Matrix4().makeRotationY(a));
    paint.wood.add(boxOf(0.12, 0.18, 0.08), R.dark, -0.08, pose);
    // Perched cream/white doves at age 0..2.
    if (age <= 2 && draw() < (age === 0 ? 0.55 : 0.3)) {
      const dovePose = new Matrix4()
        .makeTranslation(
          Math.sin(a) * (r + 0.09),
          sillY + 0.04,
          Math.cos(a) * (r + 0.09),
        )
        .multiply(new Matrix4().makeRotationY(a + wobble(draw, 0.6)));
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
    paint.part("fixture/moss-cushion", i % 6, mossCushion, {
      bag: "leaves",
      p: [
        Math.sin(a) * (eaveR * 0.72),
        eaveY + roofH * 0.34,
        Math.cos(a) * (eaveR * 0.72),
      ],
      turn: draw() * TAU,
      size: lerp(0.18, 0.34, decay),
      full: lerp(0.45, 1, decay),
      row: R.moss,
      tone: -0.08,
    });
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
