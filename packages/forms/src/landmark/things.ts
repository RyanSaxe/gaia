// Single things that stand on or against a landmark: chimneys, columns, props and the
// small windows of a roof.

import { type Vec3, clamp, drawsFrom, lerp } from "@gaia/numbers";
import { wobble } from "../beds/chance.ts";
import { cylinderOf } from "../bodies.ts";
import { frameAt, placeIn, within } from "../home/space.ts";
import { SIDES } from "../home/volumes.ts";
import { R } from "../paint/light.ts";
import { Surface } from "../surface.ts";
import { Matrix4 } from "../three.ts";
import { block } from "./courses.ts";
import { garland } from "./garland.ts";
import { floor } from "./ground.ts";
import { glaze } from "./openings.ts";
import { roofOver } from "./roofs.ts";
import { flatOf, sheetOf } from "./sheet.ts";
import type { Site } from "./site.ts";
import { raise } from "./walls.ts";

interface Stack {
  readonly w: number;
  /** From where to where it stands. */
  readonly y: readonly [low: number, high: number];
  readonly seed: number;
}

/** A chimney of small stones with clay pots. */
export function stack(
  site: Site,
  frame: Matrix4,
  { w, y: [low, high], seed }: Stack,
): void {
  const draw = drawsFrom(seed);
  const { main, trim, tone } = site.hue;
  const n = Math.round((high - low) / 0.2);
  for (let i = 0; i < n; i++) {
    // Each course breaks the joint of the one below it.
    const cut = (i % 2 > 0 ? 0.3 : 0.58) + 0.12 * draw();
    const y = lerp(low, high, (i + 0.5) / n);
    for (const [a, b] of [
      [0, cut],
      [cut, 1],
    ] as const) {
      if (site.isDerelict && i > n - 3 && draw() < 0.5) continue;
      const turn = wobble(draw, 0.02);
      const lies = frameAt(((a + b) / 2 - 0.5) * w, y, 0, turn);
      block(site, within(frame, lies), draw, {
        size: [
          (b - a) * w - 0.012,
          (high - low) / n - 0.012,
          w * (0.8 + 0.03 * draw()),
        ],
        row: main,
        tone: tone - 0.05 + wobble(draw, 0.09),
        rough: 0.025,
      });
    }
  }
  if (site.isDerelict) return;
  const joiner = site.joiner(frame);
  joiner.box([0, high + 0.05, 0], [w + 0.18, 0.12, w * 0.95], trim, 0);
  for (const s of SIDES) {
    const pot = cylinderOf(0.1, 0.12, 0.34, 10);
    joiner.add(pot.shifted(s * w * 0.24, high + 0.26, 0), R.clay, 0.06);
  }
  const edge = [
    placeIn(frame, -w * 0.4, high, w * 0.4),
    placeIn(frame, w * 0.4, high, w * 0.4),
  ];
  const bare = 0.5 - 0.3 * site.wild;
  garland(site, edge, seed + 1, { per: 90, drop: 0.5, bare });
}

interface Column {
  readonly h: number;
  readonly radius: number;
  readonly seed: number;
  /** The share of it that still stands. */
  readonly left: number;
}

/** A column on its base, with a cut head. */
export function column(
  site: Site,
  frame: Matrix4,
  { h, radius: r, seed, left }: Column,
): void {
  const draw = drawsFrom(seed);
  const { trim } = site.hue;
  const joiner = site.joiner(frame);
  const tall = h * left;
  joiner.box([0, 0.1, 0], [r * 3, 0.24, r * 3], trim, -0.06);
  const foot = cylinderOf(r * 1.2, r * 1.35, 0.18, 18);
  joiner.add(foot.shifted(0, 0.3, 0), trim, -0.04);
  const n = Math.max(2, Math.round(tall / 0.75));
  for (let i = 0; i < n; i++) {
    const y = 0.38 + ((tall - 0.38) * i) / n;
    const wide = r * (1.06 - 0.16 * (y / h));
    const high = (tall - 0.38) / n;
    const drum = cylinderOf(wide * 0.985, wide, high - 0.012, 18)
      .turnedX(wobble(draw, 0.012))
      .shifted(0, y + high / 2, 0);
    joiner.add(drum, trim, -0.05 + wobble(draw, 0.09));
  }
  if (left >= 1) {
    const head = cylinderOf(r * 1.5, r * 0.95, 0.3, 18);
    joiner.add(head.shifted(0, h + 0.13, 0), trim, -0.02);
    joiner.box([0, h + 0.36, 0], [r * 3.1, 0.18, r * 3.1], trim, 0);
  }
  if (site.wild <= 0.3 && draw() >= 0.35) return;
  const line = Array.from({ length: 9 }, (_, i) =>
    placeIn(
      frame,
      Math.sin(i * 1.1) * r * 1.05,
      ((h * left * i) / 9) * (0.5 + 0.5 * site.wild),
      Math.cos(i * 1.1) * r * 1.05,
    ),
  );
  const how = { per: 90, drop: 0.3, wide: 0.12, size: 0.07, bare: 0.36 };
  garland(site, line, seed + 3, how);
}

interface Buttress {
  readonly h: number;
  readonly w: number;
  readonly deep: number;
  readonly seed: number;
  /** How far down it goes. */
  readonly foot: number;
}

/** How high each stage of a buttress goes, how deep it is and how wide. */
const STAGES = [
  [0.38, 1, 1.1],
  [0.72, 0.66, 1],
  [1, 0.34, 0.9],
] as const;

/** A prop against a wall, which looks out along z. It steps back twice as it climbs, and each step is weathered to a slope. */
export function buttress(
  site: Site,
  frame: Matrix4,
  { h, w, deep, seed, foot }: Buttress,
): void {
  const draw = drawsFrom(seed);
  let lost = site.isFailing ? 0.85 : 1;
  if (site.isRuined) lost = 0.5 + 0.3 * draw();
  const how = {
    thick: 0.16,
    hasInside: false,
    ivy: 0.06 + 0.34 * site.wild,
    course: 0.3,
    long: 0.56,
    drawn: 0.75,
    cell: 0.4,
    foot: 1.2,
  };
  let low = foot;
  for (const [i, [k, share, wide]] of STAGES.entries()) {
    const high = Math.min(h * k, h * lost);
    const d = deep * share;
    const half = (w * wide) / 2;
    if (high - low < 0.3) break;
    const own = seed + k * 9;
    const front = within(frame, frameAt(0, 0, d, 0));
    raise(site, flatOf(front, half * 2, low, high, own), own, how);
    for (const s of SIDES) {
      const beside = frameAt(s * half, 0, d / 2 - 0.15, (s * Math.PI) / 2);
      const face = within(frame, beside);
      const sheet = flatOf(face, d + 0.3, low, high, own + s);
      raise(site, sheet, own + s, how);
    }
    const next = STAGES[i + 1];
    const out = d - (next === undefined ? 0 : deep * next[1]) + 0.12;
    if (high >= h * k - 0.01) {
      // A sloped slab throws the rain clear.
      for (const s of SIDES) {
        const y = high + out * 0.26;
        const at = frameAt((s * half) / 2, y, d + 0.08 - out / 2, 0);
        const tilt = new Matrix4().makeRotationX(0.62);
        block(site, within(frame, at, tilt), draw, {
          size: [half * 1.06, 0.14, out * 1.2],
          row: site.hue.trim,
          tone: -0.05 + wobble(draw, 0.08),
          rough: 0.02,
        });
      }
    } else {
      const top = within(frame, frameAt(0, high, d / 2, 0));
      floor(site, top, half * 1.05, { row: R.moss, tone: -0.1, seed });
    }
    if (draw() < 0.4 + site.wild) {
      const line = [
        placeIn(frame, -half, high + 0.12, d),
        placeIn(frame, half, high + 0.12, d),
      ];
      garland(site, line, seed + k * 7, {
        per: 90,
        wide: 0.4,
        drop: 0.35,
        bare: 0.5 - 0.3 * site.wild,
        row: R.moss,
      });
    }
    low = high - 0.05;
  }
}

interface Dormer {
  readonly w: number;
  readonly h: number;
  readonly deep: number;
  readonly seed: number;
}

/** A little window that looks out of a roof, under its own gable. Its frame stands at its sill. */
export function dormer(
  site: Site,
  frame: Matrix4,
  { w, h, deep, seed }: Dormer,
): void {
  if (site.isDerelict) return;
  const draw = drawsFrom(seed);
  const { plaster } = site.hue;
  const top = h + w * 0.72;
  const joiner = site.joiner(frame);
  for (const s of SIDES) {
    const at: Vec3 = [s * (w / 2 + 0.06), h / 2, -deep / 2];
    joiner.box(at, [0.12, h, deep], plaster, -0.04);
  }
  const gable = Surface.of(
    [
      [-w / 2 - 0.12, h, 0],
      [w / 2 + 0.12, h, 0],
      [0, top, 0],
    ],
    [0, 1, 2],
  );
  joiner.add(gable, plaster, 0);
  const sill: Vec3 = [w + 0.24, 0.26, deep];
  joiner.box([0, -0.12, -deep / 2 + 0.03], sill, plaster, -0.04);
  for (const s of SIDES) {
    const low: Vec3 = [s * (w / 2 + 0.3), h - 0.12, 0.16];
    joiner.bar([0, top + 0.1, 0.16], low, 0.12, R.timber, 0.05, 0.08);
  }
  const gap = { w: w * 0.86, h: h * 0.94, isArched: false };
  const glass = within(frame, frameAt(0, 0.04, 0.1, 0));
  const how = { deep: 0.06, hasStone: false, isLit: true, hasBox: true };
  glaze(site, glass, gap, draw, how);
  const reach = w / 2 + 0.32;
  const long = Math.hypot(reach, top - h + 0.16);
  const whole = deep + 0.18;
  for (const s of SIDES) {
    const [from, to] = s > 0 ? [0.18, -deep] : [-deep, 0.18];
    const sheet = sheetOf(frame, {
      at: (t, v) => [
        s * reach * (1 - v / long),
        lerp(h - 0.14, top + 0.12, v / long),
        lerp(from, to, t),
      ],
      low: 0,
      high: long,
      long: () => whole,
      isClosed: false,
      find: ([x, , z]) => [
        clamp((s > 0 ? 0.18 - z : z + deep) / whole),
        (1 - Math.abs(x) / reach) * long,
      ],
    });
    roofOver(site, sheet, seed + s, { green: 0.35 });
  }
}
