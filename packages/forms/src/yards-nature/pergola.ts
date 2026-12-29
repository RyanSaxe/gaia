// Vine pergola: walk-through oak timber lattice arch draped in gnarled woody
// vine stems, airy overlapping painted vine leaves (zero dark cores), and
// pendulous grape clusters.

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
import { spread } from "../paint/touches.ts";
import { normalized } from "../paint/turns.ts";
import { tubeOf } from "../tube.ts";
import {
  DECAY,
  WEIGHT_SCALE,
  dressFoot,
  finishFixture,
  leafSpray,
  roughBlock,
} from "../wayfinding/shared.ts";
import { Matrix4 } from "../three.ts";

export interface PergolaAsked {
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
}

/** Overlapping sunlit/shaded grapevine leaf canopy part (34 marks <= 64, no solid core). */
function vineCanopy(marks: Marks, draw: Draw): void {
  for (const [x, z] of spread(34, draw)) {
    const y = wobble(draw, 0.36);
    const s = lerp(0.16, 0.3, draw());
    const lit = y > -0.02;
    marks.add({
      p: [x * 0.88, y, z * 0.88],
      n: normalized([x * 0.45, lit ? 0.85 : -0.35, z * 0.45]),
      dir: [wobble(draw, 1), lit ? 0.25 : -0.8, wobble(draw, 1)],
      w: s,
      h: s * 0.86,
      mark: oneOf([MARK.lobed, MARK.leaves, MARK.ragged, MARK.birch], draw),
      row: lit ? TINT : R.deep,
      tone: (lit ? 0.04 : -0.1) + wobble(draw, 0.09),
      ao: lit ? 0.96 : 0.72,
      face: 0.48,
      lift: 0.016,
      flex: 0.012,
      seed: draw(),
    });
  }
}

/** Pendulous hanging grape bunch part (18 berry dabs <= 64). */
function grapeCluster(marks: Marks, draw: Draw): void {
  for (let i = 0; i < 18; i++) {
    const t = i / 17;
    const r = lerp(0.14, 0.025, t * t);
    const a = i * 2.399 + wobble(draw, 0.25);
    const y = -t * 0.36;
    const s = lerp(0.052, 0.034, t);
    marks.add({
      p: [Math.cos(a) * r, y, Math.sin(a) * r],
      n: normalized([Math.cos(a), 0.25 - t * 0.3, Math.sin(a)]),
      dir: [0, -1, 0],
      w: s,
      h: s * 1.12,
      mark: MARK.dab,
      row: TINT,
      tone: lerp(0.06, -0.14, t) + wobble(draw, 0.08),
      face: 0.88,
      lift: 0.014,
      flex: 0.01,
      seed: draw(),
    });
  }
}

interface PergolaSpec {
  readonly paint: Paint;
  readonly draw: Draw;
  readonly spanX: number;
  readonly lengthZ: number;
  readonly heightY: number;
  readonly bays: number;
  readonly age: Age;
  readonly decay: number;
}

interface Rafter {
  readonly z: number;
  readonly drop: number;
}

/** Stone shoes, timber posts, side diagonal lattices, eaves beams, and surviving cross-rafters. */
function buildFrame(spec: PergolaSpec, solids: Post[]): Rafter[] {
  const { paint, draw, spanX, lengthZ, heightY, bays, age, decay } = spec;
  const hx = spanX * 0.5;
  const hz = lengthZ * 0.5;
  for (const side of [-1, 1]) {
    const x = side * hx;
    for (let b = 0; b <= bays; b++) {
      const z = lerp(-hz, hz, b / bays);
      const leanX = decay * wobble(draw, 0.08);
      const leanZ = decay * wobble(draw, 0.08);
      // Deeply seated stone pier shoes and posts extending to -0.65 m so pergolas never float on slopes.
      roughBlock(
        paint,
        draw,
        new Matrix4().makeTranslation(x, -0.22, z),
        [0.3, 0.78, 0.3],
        R.stone,
        -0.05,
        0.03,
        0.08,
      );
      paint.built.bar(
        [x, -0.65, z],
        [x + leanX, heightY, z + leanZ],
        [0.13, 0.13],
        R.timber,
        -0.05,
      );
      solids.push({ at: [x, 0, z], radius: 0.16, height: heightY });
      // Knee brace into eaves beam.
      paint.built.bar(
        [x, heightY - 0.5, z],
        [x - side * 0.45, heightY - 0.04, z],
        [0.08, 0.08],
        R.timber,
        -0.03,
      );
    }
    // Longitudinal eaves beam.
    paint.built.bar(
      [x, heightY, -hz - 0.34],
      [x, heightY, hz + 0.34],
      [0.12, 0.14],
      R.timber,
      -0.04,
    );
    // Side lattice cross-slats along each bay.
    buildSideLattice(spec, x, bays);
  }
  // Overhead notched cross-rafters spanning across X, returning every surviving rafter.
  const rafters = bays * 3 + 2;
  const surviving: Rafter[] = [];
  for (let i = 0; i < rafters; i++) {
    if (age >= 4 && draw() < 0.26) continue;
    const z = lerp(-hz - 0.22, hz + 0.22, i / (rafters - 1));
    const drop = age >= 4 && draw() < 0.28 ? -0.22 : 0;
    paint.built.bar(
      [-hx - 0.36, heightY + 0.11, z],
      [hx + 0.36, heightY + 0.11 + drop, z],
      [0.09, 0.11],
      R.timber,
      -0.02 + wobble(draw, 0.06),
    );
    surviving.push({ z, drop });
  }
  return surviving;
}

/** Open wooden cross-lattice rails on each side bay for climbing vines. */
function buildSideLattice(spec: PergolaSpec, x: number, bays: number): void {
  const { paint, draw, lengthZ, heightY, age } = spec;
  const hz = lengthZ * 0.5;
  for (let b = 0; b < bays; b++) {
    const z0 = lerp(-hz, hz, b / bays);
    const z1 = lerp(-hz, hz, (b + 1) / bays);
    for (let r = 0; r < 3; r++) {
      if (age >= 4 && draw() < 0.3) continue;
      const y = lerp(0.55, heightY - 0.45, r / 2);
      paint.built.bar([x, y, z0], [x, y, z1], [0.035, 0.045], R.timber, -0.02);
    }
    if (age < 4 || draw() > 0.35) {
      paint.built.bar(
        [x, 0.5, z0],
        [x, heightY - 0.4, z1],
        [0.03, 0.04],
        R.timber,
        -0.04,
      );
      paint.built.bar(
        [x, heightY - 0.4, z0],
        [x, 0.5, z1],
        [0.03, 0.04],
        R.timber,
        -0.04,
      );
    }
  }
}

/** Height of a rafter at horizontal offset `x`. */
function rafterYAt(spec: PergolaSpec, rafter: Rafter, x: number): number {
  const half = spec.spanX * 0.5 + 0.36;
  const frac = (x + half) / (2 * half);
  return spec.heightY + 0.11 + rafter.drop * frac;
}

/** Gnarled woody vine stems climbing posts and twining along surviving rafters. */
function buildVineWood(spec: PergolaSpec, rafters: readonly Rafter[]): void {
  const { paint, draw, spanX, lengthZ, heightY, bays } = spec;
  const hx = spanX * 0.5;
  const hz = lengthZ * 0.5;
  for (const side of [-1, 1]) {
    for (let b = 0; b <= bays; b++) {
      const z = lerp(-hz, hz, b / bays);
      const pts: Vec3[] = [];
      for (let s = 0; s <= 7; s++) {
        const t = s / 7;
        const a = t * TAU * 1.4 + b + side;
        pts.push([
          side * hx + Math.cos(a) * 0.11,
          lerp(-0.25, heightY + 0.14, t),
          z + Math.sin(a) * 0.11,
        ]);
      }
      const stem = tubeOf(pts, (t) => lerp(0.048, 0.018, t), {
        sides: 6,
        uneven: 0.25,
        seed: b * 7 + (side > 0 ? 1 : 2),
      });
      paint.wood.add(stem, R.bark, -0.08);
    }
  }
  if (rafters.length === 0) return;
  // Overhead twining woody runners strictly following surviving rafters.
  const runnerCount = Math.min(rafters.length, bays + 2);
  for (let i = 0; i < runnerCount; i++) {
    const rafter = rafters[
      Math.floor((i / runnerCount) * rafters.length)
    ] as Rafter;
    const pts: Vec3[] = Array.from({ length: 6 }, (_, k) => {
      const t = k / 5;
      const x = lerp(-hx, hx, t);
      return [
        x,
        rafterYAt(spec, rafter, x) +
          0.05 +
          Math.sin(t * Math.PI) * 0.05 +
          wobble(draw, 0.03),
        rafter.z + wobble(draw, 0.08),
      ];
    });
    paint.wood.add(
      tubeOf(pts, () => 0.02, { sides: 5, uneven: 0.2, seed: i + 17 }),
      R.bark,
      -0.06,
    );
  }
}

/** Hanging grape clusters suspended cleanly beneath surviving rafters at age 0..3. */
function dressGrapes(spec: PergolaSpec, rafters: readonly Rafter[]): void {
  const { paint, draw, spanX, bays, age } = spec;
  if (age >= 4 || rafters.length === 0) return;
  const bunches = Math.round((6 + bays * 4) * lerp(1, 0.25, age / 3));
  const grapeRow = draw() < 0.72 ? R.violet : R.rose;
  for (let i = 0; i < bunches; i++) {
    const rafter = oneOf(rafters, draw);
    const x = wobble(draw, spanX * 0.78);
    paint.part("fixture/grape-cluster", i % 6, grapeCluster, {
      bag: "bloom",
      p: [x, rafterYAt(spec, rafter, x) - 0.04, rafter.z + wobble(draw, 0.08)],
      turn: draw() * TAU,
      size: lerp(0.75, 1.05, draw()),
      full: lerp(1, 0.5, age / 3),
      row: grapeRow,
      tone: wobble(draw, 0.06),
    });
  }
}

/** Airy overlapping vine leaf sprays and hanging grape bunches anchored strictly to surviving rafters (zero hovering foliage). */
function dressVines(spec: PergolaSpec, rafters: readonly Rafter[]): void {
  const { paint, draw, spanX, lengthZ, heightY, bays, age, decay } = spec;
  const hx = spanX * 0.5;
  const leafRow = age >= 4 ? R.rust : R.leaf;
  const canopyCount =
    rafters.length === 0
      ? 0
      : Math.round((10 + bays * 8) * lerp(1, 0.42, decay));
  for (let i = 0; i < canopyCount; i++) {
    const rafter = oneOf(rafters, draw);
    const x = wobble(draw, spanX * 0.94);
    const y = rafterYAt(spec, rafter, x) + 0.09 + wobble(draw, 0.06);
    paint.part("fixture/vine-canopy", i % 8, vineCanopy, {
      bag: "leaves",
      p: [x, y, rafter.z + wobble(draw, 0.14)],
      turn: draw() * TAU,
      size: lerp(0.46, 0.66, draw()),
      full: lerp(1, 0.45, decay),
      row: draw() < 0.3 ? R.moss : leafRow,
      tone: wobble(draw, 0.06),
    });
  }
  // Climbing side foliage sprays on posts and side lattices.
  const climbs = Math.round((8 + bays * 4) * lerp(1, 0.55, decay));
  for (let i = 0; i < climbs; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    paint.part("fixture/leaf-spray", i % 6, leafSpray, {
      bag: "leaves",
      p: [
        side * (hx + 0.06),
        lerp(0.5, heightY, draw()),
        wobble(draw, lengthZ * 0.9),
      ],
      turn: draw() * TAU,
      size: lerp(0.32, 0.5, draw()),
      full: lerp(0.95, 0.45, decay),
      row: draw() < 0.4 ? R.ivy : leafRow,
      tone: -0.04,
    });
  }
  dressGrapes(spec, rafters);
}

/** Builds a walk-through timber vine pergola draped in overlapping leaves & grapes. */
export function pergola(asked: PergolaAsked, parts: Parts): Form {
  const { weight, age, rand } = asked;
  const seed = Math.floor(rand.fork("pergola").next() * 1e6);
  const draw = drawsFrom(seed * 139 + 17);
  const paint = new Paint(parts);
  const decay = DECAY[age];
  const scale = WEIGHT_SCALE[weight];
  const bays = Math.max(1, Math.min(3, Math.floor(weight / 2) + 1));
  const spec: PergolaSpec = {
    paint,
    draw,
    spanX: 2.3 * lerp(0.88, 1.12, weight / 4),
    lengthZ: (1.55 + bays * 1.05) * lerp(0.9, 1.08, weight / 4),
    heightY: 2.45 * lerp(0.92, 1.08, weight / 4),
    bays,
    age,
    decay,
  };
  const solids: Post[] = [];
  const rafters = buildFrame(spec, solids);
  buildVineWood(spec, rafters);
  dressVines(spec, rafters);
  dressFoot(
    paint,
    draw,
    Math.max(spec.spanX, spec.lengthZ) * 0.56,
    age,
    6 + weight * 2,
    R.violet,
  );
  return finishFixture(paint, weight, solids, {
    sink: 0.45,
    drape: 0.4,
    frontPad: 1.3 * scale,
  });
}
