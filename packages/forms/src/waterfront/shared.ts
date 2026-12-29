// Shared geometry, palette, weathering, rope, and clinker-hull primitives for
// waterfront and crossing forms. Pure, seeded, and grounded to `WATER_SINK`.

import {
  TAU,
  type Vec3,
  clamp,
  lerp,
  noise,
  oneOf,
  smooth,
} from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { boxOf, cylinderOf, torusOf } from "../bodies.ts";
import type { Age, Form, Lamp, Weight } from "../form.ts";
import { reshaped } from "../home/sheets.ts";
import { R } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import { type Paint, TINT } from "../paint/paint.ts";
import { spread } from "../paint/touches.ts";
import { normalized } from "../paint/turns.ts";
import { budgetFor, keepBudget, measureForm } from "../parts/budget.ts";
import { Surface, gridOf } from "../surface.ts";
import { Matrix4, Vector3 } from "../three.ts";
import { tubeOf } from "../tube.ts";

/** Standard deep waterbed/bank embed depth in meters. */
export const WATER_SINK = 1.2;

/** Normalized decay progression across ages 0..4. */
export const DECAY_BY_AGE = [0, 0.14, 0.42, 0.74, 1] as const;

/** Night lamp reach multiplier by age; strictly 0 at ruined age 4. */
export const LAMP_SCALE_BY_AGE = [1, 0.9, 0.7, 0.42, 0] as const;

/** Emissive glass tone by age; unused at age 4 where lamps extinguish. */
export const LAMP_TONE_BY_AGE = [0.34, 0.24, 0.1, -0.06, -0.3] as const;

/** Selects one of five weight-scaled values. */
export const byWeight = <T>(
  values: readonly [T, T, T, T, T],
  weight: Weight,
): T => values[weight];

/** Shared waterline barnacle and emerald moss band (32 marks <= 64). */
export function waterfrontWaterlineBand(marks: Marks, draw: Draw): void {
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * TAU + wobble(draw, 0.18);
    const isBarnacle = i >= 19;
    const y = isBarnacle ? lerp(-0.2, 0.14, draw()) : lerp(-0.08, 0.34, draw());
    const n = normalized([Math.cos(a), 0.2, Math.sin(a)]);
    marks.add({
      p: [Math.cos(a) * 0.54, y, Math.sin(a) * 0.54],
      n,
      dir: [-Math.sin(a), wobble(draw, 0.35), Math.cos(a)],
      w: isBarnacle ? lerp(0.08, 0.15, draw()) : lerp(0.15, 0.29, draw()),
      h: isBarnacle ? lerp(0.06, 0.12, draw()) : lerp(0.12, 0.24, draw()),
      mark: isBarnacle
        ? MARK.dots
        : oneOf([MARK.ragged, MARK.blot, MARK.birch], draw),
      row: isBarnacle ? R.bone : TINT,
      tone: isBarnacle ? lerp(-0.06, 0.12, draw()) : wobble(draw, 0.1),
      ao: 0.78 + 0.2 * draw(),
      face: 0.25,
      lift: 0.012,
      seed: draw(),
    });
  }
}

/** Shared damp moss and algae cushion (24 marks <= 64). */
export function waterfrontMossCap(marks: Marks, draw: Draw): void {
  for (const [x, z] of spread(24, draw)) {
    const s = lerp(0.15, 0.3, draw());
    marks.add({
      p: [x * 0.78, 0.03 + draw() * 0.12, z * 0.78],
      n: normalized([x * 0.45, 0.88, z * 0.45]),
      dir: [wobble(draw, 1), 0.15, wobble(draw, 1)],
      w: s,
      h: s * 0.8,
      mark: oneOf([MARK.ragged, MARK.blot, MARK.leaves, MARK.clump], draw),
      row: TINT,
      tone: -0.06 + wobble(draw, 0.1),
      ao: 0.8 + 0.2 * draw(),
      face: 0.4,
      lift: 0.014,
      seed: draw(),
    });
  }
}

/** Shared warm lantern glow halo (10 marks <= 64). */
export function waterfrontGlowHalo(marks: Marks, draw: Draw): void {
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    marks.add({
      p: [Math.cos(a) * 0.22, wobble(draw, 0.28), Math.sin(a) * 0.22],
      n: normalized([Math.cos(a), 0.2, Math.sin(a)]),
      dir: UP,
      w: lerp(0.24, 0.4, draw()),
      h: lerp(0.24, 0.4, draw()),
      mark: MARK.puff,
      row: TINT,
      tone: 0.28 + wobble(draw, 0.08),
      face: 1,
      lift: 0.02,
      seed: draw(),
    });
  }
}

/** Shared subtle woven-canvas brushstroke texture (18 marks <= 64) matched to furled sail flex. */
export function canvasWeave(marks: Marks, draw: Draw): void {
  for (let i = 0; i < 18; i++) {
    const along = i < 12;
    marks.add({
      p: [wobble(draw, 0.8), 0.014, wobble(draw, 1.3)],
      n: UP,
      dir: along ? [0, 0, 1] : [1, 0, 0],
      w: lerp(0.2, 0.46, draw()),
      h: lerp(0.025, 0.055, draw()),
      mark: oneOf([MARK.streak, MARK.flat], draw),
      row: TINT,
      tone: wobble(draw, 0.07) - 0.02,
      face: 0,
      lift: 0.01,
      flex: 0.012,
      seed: draw(),
    });
  }
}

/** Adds subtle waterline foam/ripple rings around a submerged object at `y = 0.03`. */
export function addWaterlineRipples(
  paint: Paint,
  draw: Draw,
  center: readonly [number, number],
  rx: number,
  rz: number,
  count: number,
  decay: number,
): void {
  const strokes = Math.max(4, Math.round(count * lerp(1, 0.35, decay)));
  for (let i = 0; i < strokes; i++) {
    const a = (i / strokes) * TAU + wobble(draw, 0.3);
    const ring = lerp(1.02, 1.24, draw());
    const x = center[0] + Math.cos(a) * rx * ring;
    const z = center[1] + Math.sin(a) * rz * ring;
    paint.bags.bloom.add({
      p: [x, 0.035 + draw() * 0.015, z],
      n: UP,
      dir: normalized([-Math.sin(a) * rx, 0, Math.cos(a) * rz]),
      w: lerp(0.14, 0.34, draw()),
      h: lerp(0.018, 0.042, draw()),
      mark: oneOf([MARK.streak, MARK.dab], draw),
      row: draw() < 0.7 ? R.foam : R.sky,
      tone: lerp(0.08, -0.06, decay) + wobble(draw, 0.06),
      face: 0.15,
      lift: 0.01,
      seed: draw(),
    });
  }
}

/** Adds a drooping catenary rope tube between `a` and `b` pinned at both endpoints with gentle mid-span sway. */
export function addCatenaryRope(
  paint: Paint,
  a: Vec3,
  b: Vec3,
  sag: number,
  radius: number,
  row: number,
  tone: number,
  seed: number,
  pose?: Matrix4,
): void {
  const steps = 12;
  const sides = 6;
  const line: Vec3[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const drop = Math.sin(t * Math.PI) * sag;
    line.push([
      lerp(a[0], b[0], t),
      lerp(a[1], b[1], t) - drop,
      lerp(a[2], b[2], t),
    ]);
  }
  const maxSway = clamp(0.15 + sag * 0.22, 0.15, 0.28);
  const rope = tubeOf(line, () => radius, {
    sides,
    uneven: 0.08,
    seed,
  }).withFlex((_, vi) => {
    const ring = Math.floor(vi / sides);
    if (ring === 0 || ring === steps) return 0;
    return Math.sin((ring / steps) * Math.PI) * maxSway;
  });
  paint.wood.add(rope, row, tone, pose);
}

/** Adds a flat coiled mooring rope resting on a deck or pier. */
export function addDeckRopeCoil(
  paint: Paint,
  draw: Draw,
  at: Vec3,
  outerR: number,
  row: number,
  pose?: Matrix4,
): void {
  const turns = 4;
  for (let i = 0; i < turns; i++) {
    const r = lerp(outerR * 0.34, outerR, i / (turns - 1));
    const y = at[1] + 0.022 + (i % 2) * 0.008;
    const ring = torusOf(r, 0.024, 6, 16)
      .turnedX(Math.PI / 2)
      .shifted(at[0] + wobble(draw, 0.012), y, at[2] + wobble(draw, 0.012));
    paint.wood.add(ring, row, -0.02 + wobble(draw, 0.06), pose);
  }
}

/** One hand-dressed ashlar stone block with subtle organic vertex knock and top bevel. */
export function addDressedStone(
  paint: Paint,
  draw: Draw,
  pose: Matrix4,
  [w, h, d]: Vec3,
  row: number,
  tone: number,
  rough: number,
  bevelTop = 0.06,
): void {
  const k = draw() * 90;
  const body = reshaped(boxOf(w, h, d, 2, 1, 2).apart(), ([x, y, z]) => {
    const stray = (off: number): number =>
      (noise(x * 3.1 + off + k, y * 2.5 + z * 3.1 + off) - 0.5) * 2 * rough;
    const inset = y > 0 ? 1 - bevelTop : 1;
    return [
      x * inset + stray(1) * w,
      y + stray(4) * h,
      z * inset + stray(8) * d,
    ];
  });
  paint.wood.add(body.relit(), row, tone, pose);
}

/** One weathered oak piling sunk to `-WATER_SINK` with wet dark lower grain and optional waterline band. */
export function addWeatheredPiling(
  paint: Paint,
  draw: Draw,
  options: {
    readonly x: number;
    readonly z: number;
    readonly topY: number;
    readonly radius: number;
    readonly decay: number;
    readonly leanX?: number;
    readonly leanZ?: number;
    readonly variant?: number;
    readonly band?: boolean;
  },
): void {
  const {
    x,
    z,
    topY,
    radius,
    decay,
    leanX = 0,
    leanZ = 0,
    variant = 0,
    band = true,
  } = options;
  const tall = topY + WATER_SINK;
  const body = cylinderOf(radius * 0.9, radius * 1.08, tall, 10, 5);
  const tones = new Float32Array(body.count);
  for (let i = 0; i < body.count; i++) {
    const [, py] = body.place(i);
    const worldY = py + (topY - WATER_SINK) * 0.5;
    tones[i] =
      worldY < 0.28
        ? -0.24
        : lerp(-0.1, 0.09, clamp((worldY - 0.28) / Math.max(0.5, topY), 0, 1));
  }
  const posed = new Surface(body.positions, body.normals, body.index, tones)
    .turnedX(leanX)
    .turnedZ(leanZ)
    .shifted(x, (topY - WATER_SINK) * 0.5, z);
  paint.wood.add(posed, R.timber, -0.04 + wobble(draw, 0.05));
  if (!band) return;
  paint.part("waterfront/waterline", variant % 6, waterfrontWaterlineBand, {
    bag: "leaves",
    p: [x, 0.04, z],
    turn: draw() * TAU,
    size: radius * 2.2,
    mark: radius * 1.65,
    full: lerp(0.55, 1, decay),
    row: R.moss,
    tone: -0.1,
  });
}

/** Adds a compact brass/iron hanging or bulkhead maritime lantern with real `Lamp` emission. */
export function addHangingLantern(
  paint: Paint,
  draw: Draw,
  lamps: Lamp[],
  options: {
    readonly localAt: Vec3;
    readonly pose?: Matrix4;
    readonly age: Age;
    readonly reach: number;
    readonly scale?: number;
  },
): void {
  const { localAt, pose = new Matrix4(), age, reach, scale = 1 } = options;
  const [cx, cy, cz] = localAt;
  const h = 0.34 * scale;
  const rTop = 0.13 * scale;
  const rBot = 0.095 * scale;
  // Storm hood + finial + drip cup.
  paint.wood.add(
    cylinderOf(rTop * 0.25, rTop * 1.48, 0.14 * scale, 6).shifted(
      cx,
      cy + h * 0.5 + 0.06 * scale,
      cz,
    ),
    R.dark,
    0.08,
    pose,
  );
  paint.wood.add(
    cylinderOf(rBot * 1.15, rBot * 0.72, 0.06 * scale, 6).shifted(
      cx,
      cy - h * 0.5 - 0.03 * scale,
      cz,
    ),
    R.dark,
    0.06,
    pose,
  );
  // Four cage guard rods.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    paint.wood.bar(
      [cx + cos * rBot, cy - h * 0.5, cz + sin * rBot],
      [cx + cos * rTop, cy + h * 0.5, cz + sin * rTop],
      [0.018 * scale, 0.018 * scale],
      R.dark,
      0.08,
      pose,
    );
  }
  if (age >= 4) {
    const broken = boxOf(rBot * 0.85, h * 0.42, rBot * 0.85)
      .turnedZ(wobble(draw, 0.35))
      .shifted(cx, cy - h * 0.16, cz);
    paint.wood.add(broken, R.slate, -0.14, pose);
    return;
  }
  const glass = cylinderOf(rTop * 0.82, rBot * 0.82, h * 0.9, 6).shifted(
    cx,
    cy,
    cz,
  );
  paint.wood.add(glass, R.lamp, LAMP_TONE_BY_AGE[age], pose);
  const worldAt = new Vector3(...localAt).applyMatrix4(pose).toArray();
  const effectiveReach = reach * LAMP_SCALE_BY_AGE[age];
  if (effectiveReach > 0) lamps.push({ at: worldAt, reach: effectiveReach });
  if (age <= 2) {
    paint.part("waterfront/lantern-halo", age, waterfrontGlowHalo, {
      bag: "stains",
      p: worldAt,
      turn: draw() * TAU,
      size: lerp(0.46, 0.28, DECAY_BY_AGE[age]) * scale,
      full: lerp(1, 0.45, DECAY_BY_AGE[age]),
      row: R.lamp,
      tone: LAMP_TONE_BY_AGE[age] + wobble(draw, 0.04),
    });
  }
}

/** Boat hull parameters for graceful parametric lofting. */
export interface HullProfile {
  readonly length: number;
  readonly beam: number;
  readonly depth: number;
  /** Bottom keel Y in boat local space. */
  readonly keelY: number;
  /** Transom width fraction at stern (0 for double-ended, ~0.48 for skiff/sloop). */
  readonly transom: number;
  /** Bow sheer rise in meters. */
  readonly bowRise: number;
  /** Stern sheer rise in meters. */
  readonly sternRise: number;
  /** Whether to add overlapping clinker lapstrake steps along the exterior. */
  readonly clinker: boolean;
}

/** Computes half-beam and sheer/keel heights at longitudinal station `u` in [0, 1] (0=stern, 1=bow). */
export function hullStation(
  profile: HullProfile,
  u: number,
): {
  readonly z: number;
  readonly halfBeam: number;
  readonly keel: number;
  readonly sheer: number;
} {
  const { length, beam, depth, keelY, transom, bowRise, sternRise } = profile;
  const z = lerp(-length * 0.5, length * 0.5, u);
  // Smooth fuller midship curve tapering sharply to the bow and gently to transom.
  const bowTaper = Math.sin(clamp(u, 0, 1) * Math.PI) ** 0.72;
  const sternFloor = transom * (1 - smooth(0, 0.42, u));
  const halfBeam = beam * 0.5 * Math.max(bowTaper, sternFloor);
  // Gently rockered keel curve lifting slightly at bow & stern.
  const rocker = depth * 0.16 * (2 * u - 1) ** 2;
  const keel = keelY + rocker;
  const sheer =
    keelY +
    depth +
    bowRise * smooth(0.45, 1, u) ** 1.6 +
    sternRise * (1 - smooth(0, 0.45, u)) ** 1.6;
  return { z, halfBeam, keel, sheer };
}

/** Evaluates one point on a hull side (`side`: -1 port, +1 starboard; `v` in [0,1] keel->gunwale). */
export function hullPoint(
  profile: HullProfile,
  side: -1 | 1,
  u: number,
  v: number,
  inset = 0,
): Vec3 {
  const { z, halfBeam, keel, sheer } = hullStation(profile, u);
  // Rounded wineglass / flared bilge cross-section.
  const flare = Math.sin(v * Math.PI * 0.5) ** 0.62;
  const lap =
    profile.clinker && inset === 0
      ? 0.014 * ((Math.floor(v * 5) % 2) * 0.4 + (v * 5 - Math.floor(v * 5)))
      : 0;
  const x =
    side * Math.max(0, halfBeam * flare - inset + lap * Math.sin(u * Math.PI));
  const y = lerp(keel, sheer, v ** 1.15) + inset * 0.35;
  return [x, y, z];
}

/** Builds outer painted hull shell, dark antifouling lower boot, sheer accent stripe, and interior oak planking. */
export function buildHullShell(
  paint: Paint,
  profile: HullProfile,
  pose: Matrix4,
  colors: {
    readonly topside: number;
    readonly stripe: number;
    readonly boot: number;
    readonly interior: number;
    readonly trim: number;
    readonly decay: number;
  },
): void {
  const nu = 16;
  const nv = 6;
  for (const side of [-1, 1] as const) {
    // Outward winding: gridOf normal is du x dv, so starboard (+X) runs u: +z -> -z, port (-X) runs -z -> +z.
    const outU = (u: number): number => (side > 0 ? 1 - u : u);
    const inU = (u: number): number => (side > 0 ? u : 1 - u);
    // Lower antifouling boot (v: 0 -> 0.38).
    const boot = gridOf(
      (u, v) => hullPoint(profile, side, outU(u), lerp(0, 0.38, v)),
      nu,
      3,
    );
    paint.wood.add(boot, colors.boot, -0.1 - colors.decay * 0.08, pose);
    // Main painted topsides (v: 0.36 -> 0.88).
    const topside = gridOf(
      (u, v) => hullPoint(profile, side, outU(u), lerp(0.36, 0.88, v)),
      nu,
      nv,
    );
    paint.wood.add(topside, colors.topside, 0.02 - colors.decay * 0.12, pose);
    // Crisp sheer accent band just below the gunwale (v: 0.86 -> 1.0).
    const stripe = gridOf(
      (u, v) => hullPoint(profile, side, outU(u), lerp(0.86, 1, v)),
      nu,
      2,
    );
    paint.wood.add(stripe, colors.stripe, 0.04 - colors.decay * 0.14, pose);
    // Interior oiled oak hull lining (inward normals).
    const inner = gridOf(
      (u, v) => hullPoint(profile, side, inU(u), lerp(0.06, 0.98, v), 0.055),
      12,
      4,
    );
    paint.wood.add(inner, colors.interior, -0.06 - colors.decay * 0.06, pose);
    // Gunwale rub-rail curving along the top edge.
    const railLine: Vec3[] = [];
    for (let i = 0; i <= 14; i++) {
      railLine.push(hullPoint(profile, side, i / 14, 1, 0.015));
    }
    paint.wood.add(
      tubeOf(railLine, () => 0.036, { sides: 6, uneven: 0 }),
      colors.trim,
      -0.02,
      pose,
    );
  }
  // Stern transom plate facing -Z (u runs +X -> -X so du x dv = -Z outward).
  if (profile.transom > 0.05) {
    const stern = gridOf(
      (u, v) => {
        const s = u < 0.5 ? 1 : -1;
        const f = Math.abs(1 - u * 2);
        const edge = hullPoint(profile, s, 0, v);
        return [edge[0] * f, edge[1], edge[2]];
      },
      6,
      4,
    );
    paint.wood.add(stern, colors.topside, -0.04 - colors.decay * 0.1, pose);
    // Interior stern transom face (+Z).
    const sternIn = gridOf(
      (u, v) => {
        const s = u < 0.5 ? -1 : 1;
        const f = Math.abs(u * 2 - 1);
        const edge = hullPoint(profile, s, 0, v, 0.05);
        return [edge[0] * f, edge[1], edge[2] + 0.05];
      },
      6,
      4,
    );
    paint.wood.add(sternIn, colors.interior, -0.08 - colors.decay * 0.06, pose);
  }
  // Stempost & external oak keel bar.
  const keelLine: Vec3[] = [];
  for (let i = 0; i <= 10; i++) {
    const { z, keel } = hullStation(profile, i / 10);
    keelLine.push([0, keel - 0.04, z]);
  }
  const bowTop = hullPoint(profile, 1, 1, 1);
  keelLine.push([0, bowTop[1] + 0.05, bowTop[2] + 0.04]);
  paint.wood.add(
    tubeOf(keelLine, () => 0.045, { sides: 6, uneven: 0 }),
    colors.trim,
    -0.08,
    pose,
  );
}

/** Finalizes a waterfront form: enforces `TIER_BUDGETS.dwelling` and measures extents. */
export function finishWaterfront(
  paint: Paint,
  weight: Weight,
  solids: Form["solids"],
  lamps: readonly Lamp[],
  frontZ?: number,
): Form {
  keepBudget([paint], budgetFor("dwelling", weight));
  const size = measureForm([paint]);
  return {
    paints: [paint],
    ...size,
    sink: WATER_SINK,
    solids,
    lamps,
    front: { at: [0, 0, frontZ ?? size.radius + 1.4], turn: 0 },
  };
}
