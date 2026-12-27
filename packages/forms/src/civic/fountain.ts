// Tiered carved limestone village fountain rising from a wide octagonal stone
// plinth basin, with gleaming painted aqua water, delicate parabolic water
// arcs and foam marks in the bowls, and a carved finial spout. At age 4:
// bone-dry cracked basin, chipped rim blocks, and moss/meadow weeds sprouting
// inside the dry bowl.

import { TAU, type Vec3, clamp, lerp, noise, oneOf } from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { cylinderOf, discOf, turnedOf } from "../bodies.ts";
import type { Age, Form, Lamp, Post } from "../form.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import { type StonePalette, mountPart } from "../parts/budget.ts";
import { stonePlinth } from "../parts/stone-plinth.ts";
import { gridOf } from "../surface.ts";
import { Matrix4 } from "../three.ts";
import {
  CIVIC_DECAY,
  CIVIC_SINK,
  type CivicBaseAsked,
  byWeight,
  civicMoss,
  civicStream,
  civicWaterFoam,
  civicWeeds,
  dressedBlock,
  finalizeCivic,
  resolveStone,
} from "./shared.ts";

export interface FountainAsked extends CivicBaseAsked {}

interface FountainSpec {
  readonly paint: Paint;
  readonly draw: Draw;
  readonly plinthR: number;
  readonly plinthH: number;
  readonly basinR: number;
  readonly basinWallH: number;
  readonly waterY: number;
  readonly tiers: number;
  readonly palette: StonePalette;
  readonly decay: number;
  readonly age: Age;
  readonly solids: Post[];
}

const OCT = 8;

/** Carved octagonal limestone basin rim wall with beveled coping blocks. */
function buildBasin(spec: FountainSpec): void {
  const { paint, draw, plinthH, basinR, basinWallH, palette, decay, age } =
    spec;
  const rimH = 0.13;
  const wallH = basinWallH - rimH;
  const segW = (TAU * basinR) / OCT;
  // Inner dry stone basin floor slab.
  const floorDisk = cylinderOf(basinR * 0.9, basinR * 0.9, 0.16, OCT).shifted(
    0,
    plinthH + 0.08,
    0,
  );
  paint.wood.add(floorDisk, palette.main, palette.tone - 0.14);
  // 8-sided dressed ashlar basin wall + overhanging beveled seating coping blocks.
  for (let i = 0; i < OCT; i++) {
    const a = ((i + 0.5) / OCT) * TAU;
    const sin = Math.sin(a);
    const cos = Math.cos(a);
    const wallPose = new Matrix4()
      .makeTranslation(
        sin * (basinR - 0.13),
        plinthH + wallH * 0.5,
        cos * (basinR - 0.13),
      )
      .multiply(new Matrix4().makeRotationY(a));
    dressedBlock(
      paint,
      draw,
      wallPose,
      [segW * 0.94, wallH, 0.28],
      palette.main,
      palette.tone - 0.03 + wobble(draw, 0.07),
      0.02 + decay * 0.025,
      0.03,
    );
    // Coping rim stone: some chipped or fallen away at age 4.
    const fallen = age >= 4 && i % 3 === 1 && draw() < 0.72;
    if (fallen) {
      const tumblePose = new Matrix4()
        .makeTranslation(
          sin * (basinR + 0.36),
          plinthH * 0.35 + 0.08,
          cos * (basinR + 0.36),
        )
        .multiply(new Matrix4().makeRotationY(a + wobble(draw, 0.6)))
        .multiply(new Matrix4().makeRotationZ(wobble(draw, 0.45)));
      dressedBlock(
        paint,
        draw,
        tumblePose,
        [segW * 0.62, rimH, 0.32],
        palette.trim,
        palette.tone - 0.04,
        0.055,
        0.1,
      );
      continue;
    }
    const chipTilt = decay > 0.5 ? wobble(draw, 0.06) : 0;
    const capPose = new Matrix4()
      .makeTranslation(
        sin * (basinR - 0.1),
        plinthH + wallH + rimH * 0.5,
        cos * (basinR - 0.1),
      )
      .multiply(new Matrix4().makeRotationY(a))
      .multiply(new Matrix4().makeRotationX(chipTilt));
    dressedBlock(
      paint,
      draw,
      capPose,
      [segW * 1.03, rimH, 0.38],
      palette.trim,
      palette.tone + 0.04 + wobble(draw, 0.06),
      0.02 + decay * 0.03,
      0.12,
    );
  }
}

interface TierInfo {
  readonly rimY: number;
  readonly bowlR: number;
}

/** Sculpted central limestone pedestal, scalloped bowls, and pinecone finial spout. */
function buildTiers(spec: FountainSpec): {
  readonly bowls: readonly TierInfo[];
  readonly spoutY: number;
} {
  const { paint, draw, plinthH, basinR, tiers, palette, decay, age } = spec;
  const tilt = age >= 4 ? wobble(draw, 0.07) : 0;
  const pose = new Matrix4().makeRotationZ(tilt);
  const bowls: TierInfo[] = [];
  let cursorY = plinthH + 0.14;
  // Lower pedestal shaft rising out of the main basin.
  const baseH = lerp(0.95, 1.25, (tiers - 1) / 2);
  const stemR = clamp(basinR * 0.18, 0.22, 0.34);
  const pedOutline: readonly (readonly [number, number])[] = [
    [stemR * 1.65, cursorY],
    [stemR * 1.55, cursorY + 0.16],
    [stemR * 1.12, cursorY + 0.3],
    [stemR * 0.92, cursorY + baseH * 0.55],
    [stemR * 1.18, cursorY + baseH * 0.72],
    [stemR * 0.88, cursorY + baseH * 0.85],
    [stemR * 1.4, cursorY + baseH],
  ];
  paint.wood.add(
    turnedOf(pedOutline, 12),
    palette.main,
    palette.tone - 0.02,
    pose,
  );
  cursorY += baseH;
  // Sculpted scalloped bowls stacked cleanly up the column.
  for (let t = 0; t < tiers; t++) {
    const frac = t / Math.max(1, tiers - 1);
    const bowlR = basinR * lerp(0.56, 0.32, frac);
    const bowlH = lerp(0.32, 0.24, frac);
    const bowlOutline: readonly (readonly [number, number])[] = [
      [stemR * lerp(1.05, 0.72, frac), cursorY - 0.02],
      [bowlR * 0.58, cursorY + bowlH * 0.22],
      [bowlR * 0.96, cursorY + bowlH * 0.65],
      [bowlR * 1.04, cursorY + bowlH * 0.88],
      [bowlR * 0.98, cursorY + bowlH],
      [bowlR * 0.84, cursorY + bowlH],
      [bowlR * 0.76, cursorY + bowlH * 0.45],
      [0.08, cursorY + bowlH * 0.35],
    ];
    paint.wood.add(
      turnedOf(bowlOutline, 14),
      palette.trim,
      palette.tone + 0.03 - decay * 0.04,
      pose,
    );
    const rimY = cursorY + bowlH;
    bowls.push({ rimY, bowlR: bowlR * 0.94 });
    if (t < tiers - 1) {
      const neckH = 0.68;
      const neckR = stemR * 0.72;
      const neckOutline: readonly (readonly [number, number])[] = [
        [neckR * 1.35, cursorY + bowlH * 0.32],
        [neckR * 0.95, cursorY + bowlH * 0.55],
        [neckR * 0.8, rimY + neckH * 0.45],
        [neckR * 1.15, rimY + neckH * 0.78],
        [neckR * 1.32, rimY + neckH],
      ];
      paint.wood.add(
        turnedOf(neckOutline, 10),
        palette.main,
        palette.tone,
        pose,
      );
      cursorY = rimY + neckH;
    } else {
      cursorY = rimY;
    }
  }
  // Carved pinecone / bud finial spout crowning the top bowl.
  const finialBase = cursorY - 0.08;
  const finialH = age >= 4 ? 0.34 : 0.62;
  const finialOutline: readonly (readonly [number, number])[] = [
    [0.19, finialBase],
    [0.14, finialBase + 0.14],
    [0.18, finialBase + finialH * 0.45],
    [0.14, finialBase + finialH * 0.74],
    [0.06, finialBase + finialH * 0.94],
    [0.015, finialBase + finialH],
  ];
  paint.wood.add(
    turnedOf(finialOutline, 10),
    palette.trim,
    palette.tone + 0.05,
    pose,
  );
  return { bowls, spoutY: finialBase + finialH };
}

/** Shimmering painted aqua water pools, parabolic water arcs, and foam rings. */
function buildWater(
  spec: FountainSpec,
  bowls: readonly TierInfo[],
  spoutY: number,
): void {
  const { paint, draw, basinR, waterY, decay, age } = spec;
  if (age >= 3) return;
  const flow = lerp(1, 0.45, decay);
  // Main basin gleaming aqua water disc with subtle concentric ripple height.
  const poolR = basinR - 0.19;
  const pool = gridOf(
    (u, v) => {
      const a = u * TAU;
      const r = (1 - v) * poolR;
      const ripple = 0.016 * Math.sin(r * 16) * flow;
      return [Math.sin(a) * r, waterY + ripple, Math.cos(a) * r];
    },
    18,
    6,
  );
  paint.washes.push({
    mesh: pool,
    row: R.water,
    second: {
      row: R.sky,
      mix: Array.from({ length: pool.count }, (_, i) =>
        clamp(0.18 + 0.32 * noise(i * 0.3, 4.2), 0, 0.6),
      ),
    },
    shift: 0.12 - decay * 0.1,
    patch: 0.95,
    rough: 0.08,
  });
  // Upper bowl water pools.
  for (const { rimY, bowlR } of bowls) {
    const disc = discOf(bowlR * 0.88, 14)
      .turnedX(-Math.PI / 2)
      .shifted(0, rimY - 0.04, 0);
    paint.wood.add(disc, R.water, 0.14 - decay * 0.08);
  }
  // Sparkling foam & ripple rings on the main pool.
  const foamPatches = Math.round(lerp(8, 3, decay));
  for (let i = 0; i < foamPatches; i++) {
    const a = (i / foamPatches) * TAU + wobble(draw, 0.2);
    const d = poolR * lerp(0.45, 0.78, draw());
    paint.part("civic/water-foam", i % 6, civicWaterFoam, {
      bag: "bloom",
      p: [Math.sin(a) * d, waterY + 0.02, Math.cos(a) * d],
      turn: a,
      size: lerp(0.32, 0.5, draw()) * flow,
      full: flow,
      row: draw() < 0.7 ? R.foam : R.sky,
      tone: 0.12,
    });
  }
  // Delicate parabolic water arcs from the finial into the top bowl, and between tiers.
  const topBowl = bowls.at(-1) as TierInfo;
  addArcRing(
    paint,
    draw,
    spoutY + 0.02,
    0.05,
    topBowl.rimY - 0.03,
    topBowl.bowlR * 0.62,
    6,
    flow,
  );
  for (let i = bowls.length - 1; i >= 0; i--) {
    const from = bowls[i] as TierInfo;
    const targetY = i > 0 ? (bowls[i - 1] as TierInfo).rimY - 0.03 : waterY;
    const targetR =
      i > 0 ? (bowls[i - 1] as TierInfo).bowlR * 0.72 : poolR * 0.72;
    const streams = i === 0 ? 8 : 6;
    addArcRing(
      paint,
      draw,
      from.rimY - 0.01,
      from.bowlR * 0.94,
      targetY,
      targetR,
      streams,
      flow,
    );
  }
}

/** Builds a ring of graceful falling water arcs as fine painterly foam/aqua streaks. */
function addArcRing(
  paint: Paint,
  draw: Draw,
  y0: number,
  r0: number,
  y1: number,
  r1: number,
  streams: number,
  flow: number,
): void {
  const steps = Math.max(6, Math.round(12 * flow));
  for (let s = 0; s < streams; s++) {
    const a = (s / streams) * TAU + wobble(draw, 0.06);
    const sin = Math.sin(a);
    const cos = Math.cos(a);
    const lift = 0.14 * flow;
    for (let k = 0; k < steps; k++) {
      const t = (k + 0.5) / steps;
      const r = lerp(r0, r1, t);
      const y = lerp(y0, y1, t * t) + lift * Math.sin(t * Math.PI);
      const tangentY =
        -2 * t * (y0 - y1) + lift * Math.PI * Math.cos(t * Math.PI);
      const tangentR = r1 - r0;
      const p: Vec3 = [sin * r, y, cos * r];
      paint.bags.bloom.add({
        p,
        n: [sin * 0.4, 0.6, cos * 0.4],
        dir: [sin * tangentR, tangentY, cos * tangentR],
        w: lerp(0.06, 0.11, t) * flow,
        h: lerp(0.013, 0.022, flow),
        mark: oneOf([MARK.streak, MARK.dab], draw),
        row: k % 3 === 0 ? R.water : R.foam,
        tone: 0.1 + 0.1 * draw(),
        face: 0.6,
        seed: draw(),
      });
    }
    // Delicate splash plume where each arc meets the pool below.
    paint.bags.bloom.add({
      p: [sin * r1, y1 + 0.04, cos * r1],
      n: UP,
      dir: [sin, 0.8, cos],
      w: 0.085 * flow,
      h: 0.055 * flow,
      mark: MARK.clump,
      row: R.foam,
      tone: 0.14,
      face: 0.75,
      seed: draw(),
    });
  }
}

/** Cracks and weeds sprouting inside the bone-dry basin and bowls at age 3..4. */
function buildDryBasinWeeds(
  spec: FountainSpec,
  bowls: readonly TierInfo[],
): void {
  const { paint, draw, plinthH, basinR, age } = spec;
  const floorY = plinthH + 0.18;
  for (let i = 0; i < 14; i++) {
    const a = draw() * TAU;
    const d = Math.sqrt(draw()) * (basinR - 0.35);
    paint.bags.solids.add({
      p: [Math.sin(a) * d, floorY, Math.cos(a) * d],
      n: UP,
      dir: [
        Math.cos(a + wobble(draw, 0.5)),
        0,
        Math.sin(a + wobble(draw, 0.5)),
      ],
      w: lerp(0.24, 0.48, draw()),
      h: 0.014,
      mark: MARK.streak,
      row: R.dark,
      tone: -0.1,
      face: 0,
      lift: 0.012,
      seed: draw(),
    });
  }
  const weedTufts = age >= 4 ? 18 : 8;
  const full = age >= 4 ? 1 : 0.65;
  for (let i = 0; i < weedTufts; i++) {
    const a = draw() * TAU;
    const d = lerp(0.32, basinR - 0.3, draw());
    paint.part("civic/weeds", i % 6, civicWeeds, {
      bag: "leaves",
      p: [Math.sin(a) * d, floorY + 0.06, Math.cos(a) * d],
      turn: draw() * TAU,
      size: lerp(0.36, 0.66, draw()),
      full,
      row: draw() < 0.55 ? R.lawn : R.moss,
      tone: -0.08 + wobble(draw, 0.08),
    });
  }
  for (const { rimY, bowlR } of bowls) {
    paint.part("civic/weeds", 1, civicWeeds, {
      bag: "leaves",
      p: [wobble(draw, bowlR * 0.4), rimY - 0.02, wobble(draw, bowlR * 0.4)],
      turn: draw() * TAU,
      size: bowlR * 0.65,
      full: age >= 4 ? 0.9 : 0.5,
      row: R.moss,
      tone: -0.08,
    });
  }
}

/** Dry cracks, moss & meadow weeds sprouting inside the dry basin and around the plinth at high age. */
function buildDryDecay(spec: FountainSpec, bowls: readonly TierInfo[]): void {
  const { paint, draw, plinthH, basinR, decay, age } = spec;
  if (age === 0) return;
  const rimMoss = Math.round(lerp(3, 14, decay));
  for (let i = 0; i < rimMoss; i++) {
    const a = draw() * TAU;
    const r = basinR * lerp(0.88, 1.04, draw());
    paint.part("civic/moss", i % 6, civicMoss, {
      bag: "leaves",
      p: [
        Math.sin(a) * r,
        plinthH + spec.basinWallH * lerp(0.4, 1.02, draw()),
        Math.cos(a) * r,
      ],
      turn: draw() * TAU,
      size: lerp(0.18, 0.4, decay),
      full: lerp(0.4, 1, decay),
      row: draw() < 0.7 ? R.moss : R.lichen,
      tone: -0.08 + wobble(draw, 0.08),
    });
  }
  if (age >= 3) buildDryBasinWeeds(spec, bowls);
}

/** Builds a tiered carved limestone Village Fountain on a stepped octagonal stone plinth. */
export function fountain(asked: FountainAsked, parts: Parts): Form {
  const { weight, age, rand } = asked;
  const { seed, draw } = civicStream(rand, "fountain");
  const { hue, palette } = resolveStone(asked.stone ?? "chalk", draw);
  const plinthR = byWeight([1.75, 2.0, 2.25, 2.55, 2.85], weight);
  const plinthH = byWeight([0.36, 0.42, 0.48, 0.54, 0.6], weight);
  const basinR = plinthR * 0.74;
  const basinWallH = byWeight([0.54, 0.58, 0.62, 0.66, 0.7], weight);
  const tiers = weight >= 2 ? 2 : 1;
  const paint = new Paint(parts);
  const plinth = stonePlinth(
    {
      age,
      seed: seed + 19,
      radius: plinthR,
      height: plinthH,
      steps: weight >= 2 ? 2 : 1,
      shape: "octagonal",
      stone: hue,
      sink: CIVIC_SINK,
      hasApron: true,
    },
    parts,
  );
  mountPart({ paint, parts }, plinth, [0, 0, 0]);
  const solids: Post[] = [
    { at: [0, 0, 0], radius: basinR, height: plinthH + basinWallH + 1.8 },
  ];
  const spec: FountainSpec = {
    paint,
    draw,
    plinthR,
    plinthH,
    basinR,
    basinWallH,
    waterY: plinthH + basinWallH - 0.12,
    tiers,
    palette,
    decay: CIVIC_DECAY[age],
    age,
    solids,
  };
  buildBasin(spec);
  const { bowls, spoutY } = buildTiers(spec);
  buildWater(spec, bowls, spoutY);
  buildDryDecay(spec, bowls);
  const lamps: Lamp[] = [];
  return finalizeCivic(paint, solids, lamps, weight, plinthR + 1.5);
}
