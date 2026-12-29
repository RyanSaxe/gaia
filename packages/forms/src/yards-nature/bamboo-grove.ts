// Bamboo grove: clustered arching pale-green segmented culms with distinct
// protruding node rings and feathery narrow lance-leaf tufts (overlapping
// leaves only — zero dark inner cores!).

import {
  type Stream,
  TAU,
  type Vec3,
  clamp,
  drawsFrom,
  lerp,
} from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { torusOf } from "../bodies.ts";
import type { Age, Form, Post, Weight } from "../form.ts";
import { R } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import { Paint, type Parts, TINT } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { tubeOf } from "../tube.ts";
import {
  DECAY,
  WEIGHT_SCALE,
  dressFoot,
  finishFixture,
  mossCushion,
} from "../wayfinding/shared.ts";

export interface BambooGroveAsked {
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
}

/** Airy bamboo narrow lance-leaf spray part (44 overlapping blades <= 64, zero solid core) seated tightly on its twig. */
function bambooLeafTuft(marks: Marks, draw: Draw): void {
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * TAU + wobble(draw, 0.35);
    const r = lerp(0.03, 0.34, Math.sqrt(draw()));
    const y = wobble(draw, 0.24);
    const droop = -0.32 - draw() * 0.48;
    const dir = normalized([Math.cos(a), droop, Math.sin(a)]);
    const top = y > -0.02;
    marks.add({
      p: [Math.cos(a) * r, y, Math.sin(a) * r],
      n: normalized([Math.cos(a) * 0.4, top ? 0.85 : -0.2, Math.sin(a) * 0.4]),
      dir,
      w: lerp(0.32, 0.56, draw()),
      h: lerp(0.072, 0.13, draw()),
      mark: i % 3 === 0 ? MARK.leaves : MARK.blade,
      row: top ? TINT : R.deep,
      tone: (top ? 0.06 : -0.1) + wobble(draw, 0.08),
      ao: top ? 0.96 : 0.78,
      face: 0.52,
      lift: 0.014,
      flex: 0.022,
      seed: draw(),
    });
  }
}

/** Slender angled bamboo side-twig connecting a culm node cleanly to its leaf tuft. */
function addNodeTwigAndTuft(
  paint: Paint,
  draw: Draw,
  node: Vec3,
  opts: {
    readonly leanA: number;
    readonly h: number;
    readonly t: number;
    readonly culmRow: number;
    readonly age: Age;
    readonly decay: number;
    readonly variant: number;
  },
): void {
  const { leanA, h, t, culmRow, age, decay, variant } = opts;
  const twigA = leanA + wobble(draw, 0.85);
  const reach = lerp(0.16, 0.28, draw());
  const rise = lerp(0.09, 0.18, draw());
  const tip: Vec3 = [
    node[0] + Math.cos(twigA) * reach,
    node[1] + rise,
    node[2] + Math.sin(twigA) * reach,
  ];
  const mid: Vec3 = [
    lerp(node[0], tip[0], 0.52),
    lerp(node[1], tip[1], 0.62),
    lerp(node[2], tip[2], 0.52),
  ];
  const twig = tubeOf([node, mid, tip], (u) => lerp(0.008, 0.003, u), {
    sides: 4,
    uneven: 0.06,
    seed: variant + 31,
  }).withFlex(([, py]) => clamp(py / Math.max(0.2, h)) ** 1.6 * 0.14);
  paint.wood.add(twig, culmRow, -0.02);
  const greenRow = draw() < 0.55 ? R.lawn : R.leaf;
  const leafRow = age >= 4 ? R.straw : greenRow;
  const tuftSize = lerp(0.56, 0.84, draw()) * lerp(0.84, 1.12, t);
  paint.part("fixture/bamboo-tuft", variant % 8, bambooLeafTuft, {
    bag: "leaves",
    p: tip,
    turn: draw() * TAU,
    size: tuftSize,
    mark: tuftSize * 1.15,
    full: lerp(0.98, 0.42, decay),
    row: leafRow,
    tone: 0.03 + wobble(draw, 0.07),
  });
}

/** One graceful arching segmented bamboo culm with height-graded wind flex, node rings, side-twigs and upper leaf tufts. */
function buildCulm(
  paint: Paint,
  draw: Draw,
  bx: number,
  bz: number,
  height: number,
  age: Age,
  decay: number,
  idx: number,
): void {
  const leanA = Math.atan2(bz, bx) + wobble(draw, 0.55);
  const arch = lerp(0.22, 0.65, draw()) * (1 + decay * 0.55);
  const isSnapped = age >= 4 && draw() < 0.25;
  const h = isSnapped ? height * lerp(0.42, 0.68, draw()) : height;
  const rBase = lerp(0.032, 0.052, draw());
  const pts: Vec3[] = Array.from({ length: 8 }, (_, s) => {
    const t = s / 7;
    const bend = arch * t * t;
    return [
      bx + Math.cos(leanA) * bend,
      -0.08 + t * (h + 0.08),
      bz + Math.sin(leanA) * bend,
    ];
  });
  const culmRow = resolveCulmRow(age, draw);
  const culmFlex = ([, py]: Vec3): number =>
    py <= 0 ? 0 : clamp(py / Math.max(0.2, h)) ** 1.6 * 0.14;
  paint.wood.add(
    tubeOf(pts, (t) => lerp(rBase, rBase * 0.42, t), {
      sides: 7,
      uneven: 0.05,
      seed: idx + 11,
    }).withFlex(culmFlex),
    culmRow,
    0.04 - decay * 0.08 + wobble(draw, 0.06),
  );
  // Distinct bamboo internode rings every ~0.42 m.
  const nodes = Math.max(3, Math.round(h / 0.42));
  for (let n = 1; n < nodes; n++) {
    const t = n / nodes;
    const bend = arch * t * t;
    const node: Vec3 = [
      bx + Math.cos(leanA) * bend,
      t * h,
      bz + Math.sin(leanA) * bend,
    ];
    const nr = lerp(rBase, rBase * 0.42, t) * 1.12;
    const ring = torusOf(nr, 0.009, 4, 8)
      .turnedX(Math.PI / 2)
      .shifted(...node)
      .withFlex(culmFlex);
    paint.wood.add(ring, culmRow, 0.14);
    if (isSnapped || t < 0.4 || (age >= 4 && draw() < 0.45)) continue;
    addNodeTwigAndTuft(paint, draw, node, {
      leanA,
      h,
      t,
      culmRow,
      age,
      decay,
      variant: idx + n,
    });
  }
}

function resolveCulmRow(age: Age, draw: Draw): number {
  if (age >= 4) return draw() < 0.65 ? R.straw : R.earth;
  if (age === 3 && draw() < 0.4) return R.straw;
  return draw() < 0.62 ? R.moss : R.lawn;
}

/** Builds a clustered pale-green bamboo grove with feathery lance-leaf tufts. */
export function bambooGrove(asked: BambooGroveAsked, parts: Parts): Form {
  const { weight, age, rand } = asked;
  const seed = Math.floor(rand.fork("bamboo-grove").next() * 1e6);
  const draw = drawsFrom(seed * 193 + 61);
  const paint = new Paint(parts);
  const decay = DECAY[age];
  const scale = WEIGHT_SCALE[weight];
  const count = 6 + weight * 3;
  const spreadR = 0.72 * scale;
  const solids: Post[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + wobble(draw, 0.45);
    const d = Math.sqrt((i + 0.4) / count) * spreadR;
    const bx = Math.cos(a) * d;
    const bz = Math.sin(a) * d;
    const h = lerp(2.4, 4.1, draw()) * scale * (1 - 0.18 * (d / spreadR));
    const culmDraw = drawsFrom(seed * 277 + (i + 1) * 991 + 37);
    buildCulm(paint, culmDraw, bx, bz, h, age, decay, i);
    if (i % 3 === 0) {
      solids.push({ at: [bx, 0, bz], radius: 0.12, height: h * 0.8 });
    }
  }
  // Fallen pale bamboo leaf litter and moss pads at the grove floor.
  for (let i = 0; i < 4 + weight; i++) {
    const a = draw() * TAU;
    const d = draw() * spreadR * 1.1;
    paint.part("fixture/moss-cushion", i % 6, mossCushion, {
      bag: "leaves",
      p: [Math.cos(a) * d, 0.01, Math.sin(a) * d],
      turn: draw() * TAU,
      size: lerp(0.24, 0.42, draw()),
      full: 0.8,
      row: R.moss,
      tone: -0.06,
    });
  }
  const litter = 18 + weight * 6 + age * 6;
  for (let i = 0; i < litter; i++) {
    const a = draw() * TAU;
    const d = Math.sqrt(draw()) * (spreadR * 1.45);
    paint.bags.leaves.add({
      p: [Math.cos(a) * d, 0.025, Math.sin(a) * d],
      n: UP,
      dir: [Math.cos(draw() * TAU), 0.05, Math.sin(draw() * TAU)],
      w: lerp(0.11, 0.2, draw()),
      h: 0.022,
      mark: MARK.blade,
      row: draw() < 0.7 ? R.straw : R.ochre,
      tone: wobble(draw, 0.1),
      face: 0,
      seed: draw(),
    });
  }
  dressFoot(paint, draw, spreadR * 1.15, age, 6 + weight * 2);
  return finishFixture(paint, weight, solids, {
    sink: 0.05,
    drape: 0.65,
    frontPad: 1.2,
  });
}
