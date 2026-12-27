// Cypress windbreak row: tight hillside line of tall slender columnar
// evergreens built purely from slender woody trunks, upward branchlets, and
// dense tiered upward-feathered overlapping needle sprays — ZERO dark cores!

import {
  type Stream,
  TAU,
  type Vec3,
  drawsFrom,
  lerp,
  oneOf,
} from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import type { Age, Form, Post, Weight } from "../form.ts";
import { R } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import { Paint, type Parts, TINT } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { tubeOf } from "../tube.ts";
import { Matrix4 } from "../three.ts";
import {
  DECAY,
  WEIGHT_SCALE,
  dressFoot,
  finishFixture,
  roughBlock,
} from "../wayfinding/shared.ts";

export interface CypressRowAsked {
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
}

/** Lush upward-feathered cypress foliage plume part (52 overlapping marks <= 64, zero dark core). */
function cypressNeedleSpray(marks: Marks, draw: Draw): void {
  for (let i = 0; i < 52; i++) {
    const a = (i / 52) * TAU + wobble(draw, 0.3);
    const layer = i % 3;
    const r = lerp(0.14, 0.72, (layer + 0.5) / 3) * lerp(0.8, 1.16, draw());
    const y = lerp(-0.56, 0.62, draw());
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    const isOuter = layer === 2;
    const isSun = cos < 0.25 && sin > -0.35;
    let baseTone = -0.15;
    if (isOuter) baseTone = isSun ? 0.09 : -0.02;
    const isMid = layer === 1;
    let ao = 0.68;
    if (isOuter) ao = 0.96;
    else if (isMid) ao = 0.84;
    marks.add({
      p: [cos * r, y, sin * r],
      n: normalized([cos * 0.74, 0.58, sin * 0.74]),
      dir: normalized([cos * 0.22, 0.96, sin * 0.22]),
      w: lerp(0.46, 0.74, draw()),
      h: lerp(0.28, 0.46, draw()),
      mark: oneOf([MARK.ragged, MARK.leaves, MARK.birch, MARK.blade], draw),
      row: isOuter || isMid ? TINT : R.deep,
      tone: baseTone + wobble(draw, 0.07),
      ao,
      face: 0.62,
      lift: 0.018,
      flex: 0.012,
      seed: draw(),
    });
  }
}

/** One tall slender flame-shaped cypress with trunk, upward branchlets, and lush needle plumes. */
function buildCypress(
  paint: Paint,
  draw: Draw,
  cx: number,
  cz: number,
  height: number,
  age: Age,
  decay: number,
  idx: number,
): Post {
  const windX = decay * 0.36 + wobble(draw, 0.1);
  const windZ = wobble(draw, 0.08);
  const pts: Vec3[] = Array.from({ length: 7 }, (_, i) => {
    const t = i / 6;
    return [
      cx + windX * t * t,
      -0.08 + t * (height + 0.08),
      cz + windZ * t * t,
    ];
  });
  paint.wood.add(
    tubeOf(pts, (t) => lerp(0.082, 0.012, t), {
      sides: 7,
      uneven: 0.16,
      seed: idx + 19,
    }),
    R.bark,
    -0.08,
  );
  // Upward-sweeping slender branchlets peeking through natural gaps.
  for (let b = 0; b < 6; b++) {
    const t = lerp(0.18, 0.74, b / 5);
    const a = b * 2.399 + idx;
    const base: Vec3 = [cx + windX * t * t, t * height, cz + windZ * t * t];
    const tip: Vec3 = [
      base[0] + Math.cos(a) * 0.26,
      base[1] + 0.48,
      base[2] + Math.sin(a) * 0.26,
    ];
    paint.wood.add(
      tubeOf([base, tip], (u) => lerp(0.022, 0.008, u), {
        sides: 4,
        uneven: 0.12,
        seed: b + idx * 7,
      }),
      R.bark,
      -0.06,
    );
  }
  // Dense stacked flame-profile needle-spray plumes (overlapping marks only, zero dark cores!).
  const tiers = Math.max(12, Math.round(height * 3.8));
  const startTier = age >= 4 ? 3 : 0;
  for (let i = startTier; i < tiers; i++) {
    const t = (i + 0.5) / tiers;
    const profile =
      Math.sin(Math.pow(t, 0.68) * Math.PI) * (1 - 0.28 * t) + 0.16 * (1 - t);
    const tierSize = Math.max(0.24, profile * height * 0.23);
    const px = cx + windX * t * t + wobble(draw, 0.035);
    const py = lerp(0.46, height * 1.01, t);
    const pz = cz + windZ * t * t + wobble(draw, 0.035);
    const row = resolveCypressRow(age, t, draw);
    paint.part("fixture/cypress-spray", (idx + i) % 8, cypressNeedleSpray, {
      bag: "leaves",
      p: [px, py, pz],
      turn: i * 1.85 + draw() * 0.5,
      size: tierSize,
      mark: tierSize * 1.25,
      full: lerp(1, 0.5, decay),
      row,
      tone: lerp(-0.04, 0.06, t) + wobble(draw, 0.05),
    });
  }
  return { at: [cx, 0, cz], radius: 0.24, height };
}

function resolveCypressRow(age: Age, t: number, draw: Draw): number {
  if (age >= 4 && draw() < 0.42) return R.rust;
  if (age === 3 && draw() < 0.22) return R.rust;
  if (t > 0.72) return R.woods;
  return draw() < 0.52 ? R.blue : R.woods;
}

/** Builds a hillside windbreak line of tall columnar cypress trees. */
export function cypressRow(asked: CypressRowAsked, parts: Parts): Form {
  const { weight, age, rand } = asked;
  const seed = Math.floor(rand.fork("cypress-row").next() * 1e6);
  const draw = drawsFrom(seed * 241 + 79);
  const paint = new Paint(parts);
  const decay = DECAY[age];
  const scale = WEIGHT_SCALE[weight];
  const count = 2 + weight;
  const spacing = 0.96 * lerp(0.9, 1.06, weight / 4);
  const halfSpan = (count - 1) * spacing * 0.5;
  const solids: Post[] = [];
  for (let i = 0; i < count; i++) {
    const cx = count === 1 ? 0 : lerp(-halfSpan, halfSpan, i / (count - 1));
    const cz = wobble(draw, 0.16);
    const centerBias = 1 - Math.abs(i / Math.max(1, count - 1) - 0.5) * 0.24;
    const h = lerp(3.2, 4.2, draw()) * scale * centerBias;
    const treeDraw = drawsFrom(seed * 313 + (i + 1) * 997 + 17);
    solids.push(buildCypress(paint, treeDraw, cx, cz, h, age, decay, i));
  }
  for (let i = 0; i < count + 2; i++) {
    const sx = wobble(draw, halfSpan * 2.1 + 0.6);
    const sz = wobble(draw, 0.72);
    roughBlock(
      paint,
      draw,
      new Matrix4()
        .makeTranslation(sx, 0.04, sz)
        .multiply(new Matrix4().makeRotationY(draw() * TAU)),
      [lerp(0.18, 0.34, draw()), 0.12, lerp(0.16, 0.28, draw())],
      R.stone,
      -0.04,
      0.05,
      0.14,
    );
  }
  dressFoot(paint, draw, halfSpan + 0.65, age, 6 + weight * 2, R.violet);
  return finishFixture(paint, weight, solids, {
    sink: 0.05,
    drape: 0.55,
    frontPad: 1.4,
  });
}
