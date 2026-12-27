// Shared pure-TypeScript compositional architectural grammar: material
// vernacular families, vertical/bay splits, collision-safe attachment slots,
// and slope-extending battered stone retaining plinths.

import {
  TAU,
  type Stream,
  type Vec3,
  clamp,
  drawsFrom,
  lerp,
} from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { cylinderOf } from "../bodies.ts";
import type { Age } from "../form.ts";
import type { Land } from "../home/ground.ts";
import { frameAt, within } from "../home/space.ts";
import { SIDES } from "../home/volumes.ts";
import { block } from "../landmark/courses.ts";
import { steps } from "../landmark/ground.ts";
import { type Roof, type Site } from "../landmark/site.ts";
import { R } from "../paint/light.ts";
import { type StoneHue, mountPart, stonePlinth } from "../parts/index.ts";
import { Matrix4 } from "../three.ts";

/** Four warm, natural Ghibli material families for architectural composition. */
export const MATERIAL_FAMILIES = [
  "warm-limestone",
  "half-timber-plaster",
  "weathered-slate",
  "terracotta-trim",
] as const;

export type MaterialFamily = (typeof MATERIAL_FAMILIES)[number];

/** Cohesive wall, roof, metal, and trim palette shared across a building's slots. */
export interface Vernacular {
  readonly id: MaterialFamily;
  readonly stone: StoneHue;
  readonly roof: Roof;
  readonly wallSkin: "stone" | "plaster";
  readonly upperSkin: "stone" | "plaster";
  readonly isTimberFramed: boolean;
  readonly domeMain: number;
  readonly domeAlt: number;
  readonly domeRib: number;
  readonly trimRow: number;
  readonly metalRow: number;
  readonly shutterRow: number;
  readonly accentRow: number;
  readonly roofPitch: number;
}

export const VERNACULARS: Readonly<Record<MaterialFamily, Vernacular>> = {
  "warm-limestone": {
    id: "warm-limestone",
    stone: "honey",
    roof: "slate",
    wallSkin: "stone",
    upperSkin: "stone",
    isTimberFramed: false,
    domeMain: R.mist,
    domeAlt: R.blue,
    domeRib: R.woods,
    trimRow: R.ochre,
    metalRow: R.gold,
    shutterRow: R.blue,
    accentRow: R.coral,
    roofPitch: 0.96,
  },
  "half-timber-plaster": {
    id: "half-timber-plaster",
    stone: "honey",
    roof: "slate",
    wallSkin: "plaster",
    upperSkin: "plaster",
    isTimberFramed: true,
    domeMain: R.lead,
    domeAlt: R.slate,
    domeRib: R.timber,
    trimRow: R.timber,
    metalRow: R.gold,
    shutterRow: R.canna,
    accentRow: R.clay,
    roofPitch: 1.15,
  },
  "weathered-slate": {
    id: "weathered-slate",
    stone: "silver",
    roof: "slate",
    wallSkin: "stone",
    upperSkin: "stone",
    isTimberFramed: false,
    domeMain: R.slate,
    domeAlt: R.mist,
    domeRib: R.dark,
    trimRow: R.bone,
    metalRow: R.gold,
    shutterRow: R.blue,
    accentRow: R.mist,
    roofPitch: 1.1,
  },
  "terracotta-trim": {
    id: "terracotta-trim",
    stone: "rose",
    roof: "tile",
    wallSkin: "stone",
    upperSkin: "plaster",
    isTimberFramed: false,
    domeMain: R.clay,
    domeAlt: R.rosy,
    domeRib: R.ochre,
    trimRow: R.ochre,
    metalRow: R.gold,
    shutterRow: R.canna,
    accentRow: R.clay,
    roofPitch: 0.82,
  },
};

/** Local CGA architectural scope for a stacked story or attached volume. */
export interface Scope {
  readonly frame: Matrix4;
  readonly size: readonly [w: number, h: number, d: number];
  readonly age: Age;
  readonly care: number;
  readonly vernacular: Vernacular;
  readonly rand: Stream;
}

/** Splits a scope vertically into stacked architectural tiers (`plinth` -> `base` -> `upper` -> `crown`). */
export function splitY(
  scope: Scope,
  tiers: readonly { readonly name: string; readonly h: number }[],
): Record<string, Scope> {
  let y = 0;
  const out: Record<string, Scope> = {};
  for (const { name, h } of tiers) {
    const frame = scope.frame
      .clone()
      .multiply(new Matrix4().makeTranslation(0, y, 0));
    out[name] = {
      ...scope,
      frame,
      size: [scope.size[0], h, scope.size[2]],
      rand: scope.rand.fork(name),
    };
    y += h;
  }
  return out;
}

export type BaySlot = "door" | "window" | "blind" | "buttress";

export interface FacadeBay {
  readonly x: number;
  readonly w: number;
  readonly slot: BaySlot;
}

/** Divides a wall span into evenly spaced architectural bays with guaranteed doorway placement. */
export function splitBays(
  wallWidth: number,
  targetBay: number,
  hasDoor: boolean,
  draw: Draw,
): readonly FacadeBay[] {
  const count = Math.max(1, Math.round(wallWidth / targetBay));
  const bw = wallWidth / count;
  const doorIdx = hasDoor ? Math.floor(count / 2) : -1;
  return Array.from({ length: count }, (_, i) => {
    const x = -wallWidth * 0.5 + (i + 0.5) * bw;
    let slot: BaySlot = "window";
    if (i === doorIdx) slot = "door";
    else {
      const r = draw();
      if (r >= 0.78) slot = r < 0.89 ? "buttress" : "blind";
    }
    return { x, w: bw, slot };
  });
}

export type SlotTag =
  | "body"
  | "wing"
  | "turret"
  | "porch"
  | "stair"
  | "balcony"
  | "door-clear";

/** Axis-aligned footprint reservation in building-local space to prevent attachment overlaps. */
export interface ClaimedBox {
  readonly min: readonly [x: number, y: number, z: number];
  readonly max: readonly [x: number, y: number, z: number];
  readonly tag: SlotTag;
}

function boxesOverlap(a: ClaimedBox, b: ClaimedBox, pad: number): boolean {
  return (
    a.min[0] - pad < b.max[0] &&
    a.max[0] + pad > b.min[0] &&
    a.min[1] < b.max[1] &&
    a.max[1] > b.min[1] &&
    a.min[2] - pad < b.max[2] &&
    a.max[2] + pad > b.min[2]
  );
}

/** Spatial ledger guaranteeing annexes, stair turrets, wings, and door clearances never collide. */
export class SlotLedger {
  readonly #boxes: ClaimedBox[] = [];

  claim(box: ClaimedBox): void {
    this.#boxes.push(box);
  }

  canClaim(box: ClaimedBox, pad = 0.25): boolean {
    return this.#boxes.every((other) => !boxesOverlap(other, box, pad));
  }

  tryClaim(box: ClaimedBox, pad = 0.25): boolean {
    if (!this.canClaim(box, pad)) return false;
    this.#boxes.push(box);
    return true;
  }

  get all(): readonly ClaimedBox[] {
    return this.#boxes;
  }
}

export interface FoundationPlan {
  readonly mode: "flush" | "battered-plinth" | "terraced-retaining";
  /** Meters below local `y = 0` that dressed retaining masonry extends so zero corners float on slopes. */
  readonly sinkDepth: number;
  /** Outward batter ratio (horizontal meters per vertical meter) for grounded stone stance. */
  readonly batter: number;
  /** Downhill unit direction `[dx, dz]`. */
  readonly downhill: readonly [number, number];
  /** Estimated local slope (rise / run). */
  readonly slope: number;
}

/**
 * Computes a deep downward foundation plan from actual terrain height (when supplied)
 * or a conservative steep-hillside slope budget so instanced buildings never float.
 */
export function planFoundation(
  radius: number,
  land: Land | undefined,
  maxExpectedSlope = 0.44,
): FoundationPlan {
  let minY = 0;
  let maxY = 0;
  let gradX = 0;
  let gradZ = 0;
  if (land === undefined) {
    minY = -radius * maxExpectedSlope;
    maxY = radius * maxExpectedSlope;
  } else {
    const samples = 12;
    const centerH = land.height(0, 0);
    for (let i = 0; i < samples; i++) {
      const a = (i / samples) * TAU;
      const x = Math.cos(a) * radius;
      const z = Math.sin(a) * radius;
      const h = land.height(x, z) - centerH;
      if (h < minY) minY = h;
      if (h > maxY) maxY = h;
      gradX += Math.cos(a) * h;
      gradZ += Math.sin(a) * h;
    }
  }
  const slope = (maxY - minY) / Math.max(0.5, 2 * radius);
  const gradLen = Math.hypot(gradX, gradZ) || 1;
  const downhill: readonly [number, number] = [
    -gradX / gradLen,
    -gradZ / gradLen,
  ];
  // Guarantee at least 2.6 m downward retaining masonry on slopes so even 26-30 deg hillsides stay fully buried.
  const sinkDepth = clamp(Math.max(2.6, -minY + 0.95), 2.2, 4.6);
  let mode: FoundationPlan["mode"] = "terraced-retaining";
  if (slope < 0.14) mode = "flush";
  else if (slope < 0.34) mode = "battered-plinth";
  return {
    mode,
    sinkDepth,
    batter: mode === "flush" ? 0.06 : 0.14,
    downhill,
    slope,
  };
}

export interface RetainingPlinthAsked {
  readonly age: Age;
  readonly seed: number;
  readonly shape: "circular" | "octagonal" | "rectilinear";
  readonly radius: number;
  /** Optional width/depth override for rectilinear terrace plinths. */
  readonly width?: number;
  readonly depth?: number;
  readonly height: number;
  readonly steps?: number;
  readonly stone: StoneHue;
  readonly plan: FoundationPlan;
  /** Z-offset for front entry stone stairs (omit if stairs are built elsewhere). */
  readonly stairZ?: number;
  readonly stairWidth?: number;
}

/**
 * Builds a stepped stone plinth plus a deep battered subterranean retaining
 * foundation skirt with dressed ashlar courses and downhill stone piers down
 * to `-plan.sinkDepth`, so the structure seats naturally into steep slopes.
 */
export function buildRetainingPlinth(
  site: Site,
  asked: RetainingPlinthAsked,
): void {
  const {
    age,
    seed,
    shape,
    radius,
    height,
    stone,
    plan,
    stairZ,
    stairWidth = 2.2,
  } = asked;
  const draw = drawsFrom(seed * 67 + 19);
  const sink = plan.sinkDepth;

  if (shape === "rectilinear") {
    const w = asked.width ?? radius * 1.95;
    const d = asked.depth ?? radius * 1.75;
    buildRectilinearPlinth(site, draw, {
      w,
      d,
      height,
      sink,
      batter: plan.batter,
    });
  } else {
    const plinthForm = stonePlinth(
      {
        age,
        seed: seed + 11,
        radius,
        height,
        steps: asked.steps ?? (site.rank >= 2 ? 3 : 2),
        shape,
        stone,
        sink,
        hasApron: true,
      },
      site.parts,
    );
    mountPart(
      {
        paint: site.paint,
        parts: site.parts,
        solids: site.solids,
        lamps: site.lamps,
      },
      plinthForm,
      [0, 0, 0],
      0,
    );
    buildBatteredRetainingSkirt(site, draw, {
      radius,
      sink,
      batter: plan.batter,
      sides: shape === "octagonal" ? 8 : 20,
    });
  }

  if (stairZ !== undefined) {
    // Extend stone stair landing slightly below grade so front steps never float on slopes.
    const stepDrop = Math.max(0.18, Math.min(0.65, plan.slope * 1.2));
    steps(site, frameAt(0, -stepDrop * 0.35, stairZ, 0), {
      wide: stairWidth,
      rise: height + stepDrop * 0.35 + 0.1,
      seed: seed + 29,
      land: 0.72,
    });
    // Solid dressed stone cheek walls and footing block beneath the entry stairs.
    const cheekH = height + sink * 0.72;
    const cheekY = height * 0.5 - sink * 0.36;
    for (const s of SIDES) {
      site
        .joiner()
        .box(
          [s * (stairWidth * 0.5 + 0.18), cheekY, stairZ + 0.72],
          [0.34, cheekH, 1.55],
          site.hue.trim,
          site.hue.tone - 0.04,
        );
    }
    site
      .joiner()
      .box(
        [0, -sink * 0.42, stairZ + 0.75],
        [stairWidth + 0.25, sink * 0.85, 1.65],
        site.hue.main,
        site.hue.tone - 0.14,
      );
  }
}

/** Deep flared retaining apron + dressed stone courses & battered buttress piers below y = 0. */
function buildBatteredRetainingSkirt(
  site: Site,
  draw: Draw,
  spec: {
    readonly radius: number;
    readonly sink: number;
    readonly batter: number;
    readonly sides: number;
  },
): void {
  const { radius, sink, batter, sides } = spec;
  const topR = radius * 1.02;
  const botR = radius + sink * batter;
  const skirt = cylinderOf(topR, botR, sink + 0.12, sides).shifted(
    0,
    -sink * 0.5 - 0.02,
    0,
  );
  site.paint.wood.add(skirt, site.hue.main, site.hue.tone - 0.13);

  // Dressed ashlar retaining courses wrapping the top 1.9 m below grade so exposed slopes show hand-laid stone.
  const courses = Math.min(4, Math.max(2, Math.floor(sink / 0.55)));
  const courseH = Math.min(0.46, (sink * 0.75) / courses);
  const segCount =
    sides === 8 ? 8 : Math.max(10, Math.round((TAU * radius) / 1.15));
  for (let c = 0; c < courses; c++) {
    const y = -0.24 - c * courseH;
    const frac = Math.min(1, -y / sink);
    const r = lerp(topR, botR, frac) + 0.04;
    const segW = (TAU * r) / segCount;
    for (let i = 0; i < segCount; i++) {
      const a = ((i + (c % 2) * 0.5) / segCount) * TAU;
      const pose = frameAt(Math.sin(a) * r, y, Math.cos(a) * r, a);
      block(site, pose, draw, {
        size: [segW * 0.94, courseH - 0.025, 0.34],
        row: i % 3 === 0 ? site.hue.alt : site.hue.main,
        tone: site.hue.tone - 0.08 - frac * 0.08 + wobble(draw, 0.07),
        rough: 0.03,
      });
    }
  }

  // Radial battered stone retaining piers anchoring the skirt visually into steep hills.
  const piers = sides === 8 ? 8 : 6;
  for (let i = 0; i < piers; i++) {
    const a = ((i + 0.5) / piers) * TAU;
    const midR = lerp(topR, botR, 0.5) + 0.12;
    const pose = within(
      frameAt(Math.sin(a) * midR, -sink * 0.48, Math.cos(a) * midR, a),
      new Matrix4().makeRotationX(-Math.atan(batter * 1.15)),
    );
    site
      .joiner(pose)
      .box(
        [0, 0, 0],
        [0.46, sink * 0.96, 0.42],
        site.hue.trim,
        site.hue.tone - 0.09 + wobble(draw, 0.05),
      );
  }
}

/** Stepped rectilinear dressed-stone hillside terrace podium with deep battered retaining walls. */
function buildRectilinearPlinth(
  site: Site,
  draw: Draw,
  spec: {
    readonly w: number;
    readonly d: number;
    readonly height: number;
    readonly sink: number;
    readonly batter: number;
  },
): void {
  const { w, d, height, sink, batter } = spec;
  const spread = sink * batter * 0.85;
  // Deep battered retaining masonry block down to -sink.
  site
    .joiner()
    .box(
      [0, -sink * 0.5, 0],
      [w + spread * 2, sink + 0.16, d + spread * 2],
      site.hue.main,
      site.hue.tone - 0.14,
    );
  // Two stepped terrace ledges above y = 0.
  const tier1H = height * 0.52;
  const tier2H = height - tier1H;
  site
    .joiner()
    .box(
      [0, tier1H * 0.5, 0],
      [w + 0.48, tier1H, d + 0.48],
      site.hue.main,
      site.hue.tone - 0.05,
    );
  site
    .joiner()
    .box(
      [0, tier1H + tier2H * 0.5, 0],
      [w + 0.16, tier2H, d + 0.16],
      site.hue.trim,
      site.hue.tone,
    );
  // Beveled perimeter capstones along the top terrace edge.
  const capY = height + 0.04;
  for (const sz of SIDES) {
    site
      .joiner()
      .box(
        [0, capY, sz * (d * 0.5 + 0.12)],
        [w + 0.42, 0.12, 0.28],
        site.hue.trim,
        site.hue.tone + 0.03,
      );
  }
  for (const sx of SIDES) {
    site
      .joiner()
      .box(
        [sx * (w * 0.5 + 0.12), capY, 0],
        [0.28, 0.12, d + 0.22],
        site.hue.trim,
        site.hue.tone + 0.03,
      );
  }
  // Corner stone retaining bastions descending into the hillside.
  for (const sx of SIDES) {
    for (const sz of SIDES) {
      site
        .joiner()
        .box(
          [sx * (w * 0.5 + 0.14), (height - sink) * 0.5, sz * (d * 0.5 + 0.14)],
          [0.64, height + sink, 0.64],
          site.hue.trim,
          site.hue.tone - 0.07 + wobble(draw, 0.04),
        );
    }
  }
  // Coursed ashlar relief blocks on the downhill retaining skirts.
  const courses = Math.min(4, Math.max(2, Math.floor(sink / 0.55)));
  const ch = Math.min(0.44, (sink * 0.72) / courses);
  for (let c = 0; c < courses; c++) {
    const y = -0.22 - c * ch;
    for (const sz of SIDES) {
      const n = Math.max(4, Math.round(w / 1.15));
      const bw = w / n;
      for (let i = 0; i < n; i++) {
        const x = -w * 0.5 + (i + 0.5) * bw;
        block(
          site,
          frameAt(x, y, sz * (d * 0.5 + spread * 0.5 + 0.12), 0),
          draw,
          {
            size: [bw * 0.94, ch - 0.025, 0.34],
            row: i % 3 === 0 ? site.hue.alt : site.hue.main,
            tone: site.hue.tone - 0.1 + wobble(draw, 0.07),
            rough: 0.03,
          },
        );
      }
    }
  }
  // Grounded terrace solid matching the footprint.
  site.solids.push({
    at: [0, height * 0.5, 0],
    half: [w * 0.5 + 0.18, height * 0.5, d * 0.5 + 0.18],
    turn: 0,
  });
}

/** Picks an item deterministically from a readonly tuple using a draw in [0, 1). */
export function pickAxis<T>(items: readonly T[], draw: Draw): T {
  return items[Math.floor(draw() * items.length) % items.length] as T;
}

/** Deterministic integer hash of a seed offset, used for decorating independent axes cleanly. */
export function axisSeed(seed: number, salt: number): number {
  return (Math.abs((seed * 2654435761 + salt * 1597334677) | 0) % 900_000) + 17;
}

/** Places a dark oak timber frame band & corner posts around a rectangular face. */
export function frameTimberFace(
  site: Site,
  frame: Matrix4,
  spec: {
    readonly width: number;
    readonly lowY: number;
    readonly highY: number;
    readonly bays: number;
    readonly hasBraces?: boolean;
  },
): void {
  const { width, lowY, highY, bays, hasBraces = true } = spec;
  const h = highY - lowY;
  if (h <= 0.4) return;
  const j = site.joiner(frame);
  const midY = (lowY + highY) * 0.5;
  // Top plate, sill plate, and optional mid-rail.
  j.box([0, lowY + 0.08, 0.055], [width + 0.12, 0.16, 0.13], R.timber, -0.02);
  j.box([0, highY - 0.08, 0.055], [width + 0.12, 0.16, 0.13], R.timber, 0.02);
  if (h > 2.6) {
    j.box([0, midY, 0.05], [width + 0.08, 0.14, 0.11], R.timber, -0.01);
  }
  // Vertical posts dividing bays.
  for (let i = 0; i <= bays; i++) {
    const x = (i / bays - 0.5) * (width - 0.14);
    const w = i === 0 || i === bays ? 0.16 : 0.12;
    j.box([x, midY, 0.05], [w, h, 0.12], R.timber, -0.03);
  }
  // Diagonal corner knee braces (storybook half-timber craft).
  if (!hasBraces) return;
  for (const s of SIDES) {
    const edgeX = s * (width * 0.5 - 0.12);
    const inX = s * Math.max(0.15, width * 0.5 - 0.72);
    const a: Vec3 = [edgeX, highY - 0.82, 0.045];
    const b: Vec3 = [inX, highY - 0.14, 0.045];
    j.bar(a, b, 0.1, R.timber, -0.03, 0.08);
  }
}
