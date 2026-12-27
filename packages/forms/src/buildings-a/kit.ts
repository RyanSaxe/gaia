// Shared compositional architectural kit for working and civic buildings:
// seed-driven material vernaculars, arched/gabled roof dormers, stepped stone
// chimneys with terracotta pots, varied entry porches, lean-to wings, and
// Kiki-style mossy eave garlands.

import { clamp, drawsFrom, lerp, oneOf } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { cylinderOf, turnedOf } from "../bodies.ts";
import { frameAt, placeIn, within } from "../home/space.ts";
import { SIDES, type Side } from "../home/volumes.ts";
import { block } from "../landmark/courses.ts";
import { garland } from "../landmark/garland.ts";
import { steps } from "../landmark/ground.ts";
import { glaze, lantern } from "../landmark/openings.ts";
import { ROOFS, roofOver } from "../landmark/roofs.ts";
import { flatOf, sheetOf } from "../landmark/sheet.ts";
import type { Roof, Site } from "../landmark/site.ts";
import { stack } from "../landmark/things.ts";
import { raise } from "../landmark/walls.ts";
import { R } from "../paint/light.ts";
import type { StoneHue } from "../parts/budget.ts";
import type { Matrix4 } from "../three.ts";
import type { BuildingAsked, BuildingDefaults } from "./common.ts";

export type PorchStyle = "gabled-timber" | "stone-arch" | "cat-slide";
export type DormerStyle = "gabled" | "arched";
export type WingStyle = "woodshed" | "glazed-bay" | "stone-annex";

export interface PaletteOptions {
  readonly stones?: readonly StoneHue[];
  readonly roofs?: readonly Roof[];
  readonly builds?: readonly ("slender" | "stout")[];
}

const ALL_STONES: readonly StoneHue[] = ["honey", "silver", "chalk", "rose"];
const ALL_ROOFS: readonly Roof[] = ["tile", "slate", "thatch"];
const ALL_BUILDS: readonly ("slender" | "stout")[] = ["stout", "slender"];

/**
 * Deterministically picks cohesive stone, roof, and build defaults from the
 * building's seed whenever the caller leaves them unspecified, ensuring that
 * neighboring structures of the same kind read as distinct handcrafted builds.
 */
export function pickBuildingDefaults(
  name: string,
  asked: BuildingAsked,
  options: PaletteOptions = {},
): BuildingDefaults {
  const stones = options.stones ?? ALL_STONES;
  const roofs = options.roofs ?? ALL_ROOFS;
  const builds = options.builds ?? ALL_BUILDS;
  const seed =
    asked.rand === undefined
      ? (asked.seed ?? 1) * 97 + name.length * 31
      : Math.floor(asked.rand.fork(`${name}-style`).next() * 1_000_000);
  const draw = drawsFrom(seed + 17);
  return {
    stone: asked.stone ?? oneOf(stones, draw),
    roof: asked.roof ?? oneOf(roofs, draw),
    build: asked.build ?? oneOf(builds, draw),
  };
}

export interface DormerAsked {
  /** Which roof slope hosts the dormer (-1 left, +1 right). */
  readonly side: Side;
  /** Center position along the ridge (z). */
  readonly z: number;
  /** Horizontal distance from ridge where the dormer face sits. */
  readonly faceX: number;
  /** Function returning roof height at horizontal offset |x|. */
  readonly roofY: (x: number) => number;
  readonly width?: number;
  readonly height?: number;
  readonly style?: DormerStyle;
  readonly seed: number;
  readonly shutter?: number;
}

function dormerRoofHood(
  site: Site,
  faceFrame: Matrix4,
  geom: {
    readonly width: number;
    readonly height: number;
    readonly peakDelta: number;
    readonly depth: number;
    readonly style: DormerStyle;
    readonly seed: number;
  },
): void {
  const { width, height, peakDelta, depth, style, seed } = geom;
  const j = site.joiner(faceFrame);
  const halfW = width * 0.5 + 0.24;
  const frontZ = 0.22;
  const backZ = -depth - 0.12;
  const span = frontZ - backZ;
  for (const s of SIDES) {
    const sheet = sheetOf(faceFrame, {
      at: (t, v) => {
        const k = 1 - v;
        const y =
          style === "arched"
            ? height + Math.cos((k * Math.PI) / 2) * peakDelta
            : lerp(height + peakDelta + 0.04, height - 0.06, k);
        return [
          s * halfW * k,
          y,
          s > 0 ? lerp(frontZ, backZ, t) : lerp(backZ, frontZ, t),
        ];
      },
      low: 0,
      high: 1,
      long: () => span,
      isClosed: false,
      find: ([x, , zz]) => [
        clamp((s > 0 ? frontZ - zz : zz - backZ) / span),
        1 - clamp(Math.abs(x) / halfW),
      ],
    });
    roofOver(site, sheet, seed + 21 + s, { green: 0.32 + 0.2 * site.wild });
    j.bar(
      [0, height + peakDelta + 0.04, frontZ],
      [s * halfW, height - 0.06, frontZ],
      0.1,
      R.timber,
      0.03,
      0.06,
    );
  }
  if (site.wild > 0.2) {
    garland(
      site,
      [
        placeIn(faceFrame, -halfW * 0.9, height - 0.04, frontZ + 0.04),
        placeIn(faceFrame, 0, height + peakDelta + 0.04, frontZ + 0.04),
        placeIn(faceFrame, halfW * 0.9, height - 0.04, frontZ + 0.04),
      ],
      seed + 37,
      { per: 85, drop: 0.22, bare: 0.35, size: 0.065 },
    );
  }
}

/**
 * Tucks a storybook gabled or arched eyebrow dormer into a pitched roof slope,
 * complete with glazed casement, window flower box, timber trim, and mossy hood.
 */
export function addRoofDormer(site: Site, asked: DormerAsked): void {
  if (site.isRuined) return;
  const {
    side,
    z,
    faceX,
    roofY,
    width = 1.08,
    height = 1.12,
    style = "gabled",
    seed,
    shutter = R.canna,
  } = asked;
  const draw = drawsFrom(seed + 3);
  const sillY = roofY(faceX) + 0.08;
  const peakDelta = style === "arched" ? width * 0.44 : width * 0.52;
  const depth = faceX - Math.max(0.24, faceX - 1.15) + 0.25;
  const faceFrame = frameAt(side * faceX, sillY, z, (side * Math.PI) / 2);

  const frontSheet = flatOf(
    faceFrame,
    width,
    -0.35,
    height + peakDelta,
    seed + 5,
  );
  const opening = {
    t: 0.5,
    v: 0.14,
    w: width * 0.56,
    h: Math.min(height * 0.78, style === "arched" ? 0.92 : 0.86),
    isArched: style === "arched",
    kind: "window" as const,
  };
  raise(site, frontSheet, seed + 9, {
    openings: [opening],
    top: (t) => {
      const k = Math.abs(t - 0.5) * 2;
      return style === "arched"
        ? height + Math.sqrt(Math.max(0, 1 - k * k)) * peakDelta
        : lerp(height + peakDelta, height, k);
    },
    isClean: true,
    thick: 0.18,
    hasInside: false,
    skin: "plaster",
    ivy: 0.14 + 0.2 * site.wild,
    course: 0.22,
    long: 0.42,
    cell: 0.26,
    base: -2,
  });
  glaze(site, frontSheet.frameAt(0.5, opening.v), opening, draw, {
    deep: 0.1,
    isLit: true,
    hasBox: site.isTended,
    shutter: draw() < 0.7 ? shutter : undefined,
    hasStone: false,
  });

  const j = site.joiner(faceFrame);
  for (const s of SIDES) {
    j.box(
      [s * (width * 0.5 - 0.04), height * 0.42, -depth * 0.46],
      [0.14, height + 0.55, depth * 0.95],
      site.hue.plaster,
      -0.05,
    );
    j.bar(
      [s * (width * 0.48), -0.25, 0.04],
      [s * (width * 0.48), height, 0.04],
      0.09,
      R.timber,
      -0.02,
    );
  }
  j.box([0, 0.02, 0.05], [width + 0.14, 0.1, 0.12], R.timber, 0.02);
  dormerRoofHood(site, faceFrame, {
    width,
    height,
    peakDelta,
    depth,
    style,
    seed,
  });
}

export interface ChimneyAsked {
  /** Base width of the stone chimney breast. */
  readonly width: number;
  /** Height of the chimney cap above y = 0. */
  readonly topY: number;
  /** Number of terracotta chimney pots (1..3). */
  readonly pots?: number;
  readonly seed: number;
  /** Whether to build a broad tapered stone breast rising from -1.35 m. */
  readonly hasBreast?: boolean;
}

const POT_PROFILE: readonly (readonly [number, number])[] = [
  [0.12, 0],
  [0.115, 0.12],
  [0.095, 0.44],
  [0.122, 0.5],
  [0.105, 0.56],
  [0.085, 0.56],
];

/**
 * Builds a stepped fieldstone chimney stack crowned with turned terracotta
 * chimney pots and optional exterior hearth breast anchored below ground.
 */
export function addStoneChimneyStack(
  site: Site,
  frame: Matrix4,
  asked: ChimneyAsked,
): void {
  const { width, topY, pots = 2, seed, hasBreast = true } = asked;
  const draw = drawsFrom(seed + 13);
  const j = site.joiner(frame);
  const actualTop = site.isRuined ? topY * 0.78 : topY;
  if (hasBreast) {
    const breastH = Math.min(actualTop * 0.52, 2.8);
    j.box(
      [0, (breastH - 1.35) * 0.5, 0],
      [width * 1.48, breastH + 1.35, width * 1.18],
      site.hue.main,
      -0.08,
    );
    for (const s of SIDES) {
      block(
        site,
        within(frame, frameAt(s * width * 0.58, breastH + 0.14, 0, 0)),
        draw,
        {
          size: [width * 0.36, 0.32, width * 1.12],
          row: site.hue.trim,
          tone: 0.02,
          rough: 0.025,
        },
      );
    }
  }
  stack(site, frame, {
    w: width,
    y: [hasBreast ? Math.min(actualTop * 0.48, 2.5) : 1.2, actualTop],
    seed: seed + 29,
  });
  if (site.isRuined) return;
  const potCount = clamp(pots, 1, 3);
  for (let i = 0; i < potCount; i++) {
    const offset =
      potCount === 1
        ? 0
        : lerp(-width * 0.28, width * 0.28, i / (potCount - 1));
    const pot = turnedOf(POT_PROFILE, 10)
      .scaled(1, lerp(0.88, 1.18, draw()), 1)
      .shifted(offset, actualTop + 0.12, wobble(draw, 0.04));
    site.carver(frame).add(pot, R.clay, -0.02 + wobble(draw, 0.08));
  }
}

export interface EntryPorchAsked {
  readonly style: PorchStyle;
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  readonly seed: number;
  /** Optional warm porch lantern (automatically suppressed in ruin). */
  readonly hasLantern?: boolean;
}

function stoneArchPorch(
  site: Site,
  frame: Matrix4,
  asked: EntryPorchAsked,
): void {
  const { width, depth, height, seed, hasLantern = true } = asked;
  const peak = height + width * 0.34;
  const archSheet = flatOf(
    within(frame, frameAt(0, 0, depth, 0)),
    width + 0.45,
    -1.35,
    peak,
    seed + 61,
  );
  raise(site, archSheet, seed + 63, {
    openings: [
      {
        t: 0.5,
        v: 0.06,
        w: width * 0.62,
        h: height * 0.88,
        isArched: true,
        kind: "bare",
      },
    ],
    top: (t) => lerp(peak, height, Math.abs(t - 0.5) * 2),
    isClean: true,
    hasEnds: true,
    thick: depth + 0.18,
    hasInside: false,
    skin: "stone",
    ivy: 0.28 + 0.35 * site.wild,
    course: 0.28,
    long: 0.52,
    cell: 0.26,
    foot: 0.9,
  });
  for (const s of SIDES) {
    const sheet = sheetOf(frame, {
      at: (t, v) => [
        s * (width * 0.5 + 0.36) * (1 - v),
        lerp(height - 0.04, peak + 0.06, v),
        s > 0 ? lerp(depth + 0.26, -0.15, t) : lerp(-0.15, depth + 0.26, t),
      ],
      low: 0,
      high: 1,
      long: () => depth + 0.41,
      isClosed: false,
      find: ([x, , z]) => [
        clamp((s > 0 ? depth + 0.26 - z : z + 0.15) / (depth + 0.41)),
        1 - clamp(Math.abs(x) / (width * 0.5 + 0.36)),
      ],
    });
    if (!site.isRuined) {
      roofOver(site, sheet, seed + 71 + s, { green: 0.32 + 0.2 * site.wild });
    }
    const postWorld = placeIn(frame, s * (width * 0.44), 0, depth * 0.85);
    site.post(postWorld[0], postWorld[2], 0.24, height);
  }
  if (hasLantern && !site.isRuined) {
    lantern(
      site,
      within(frame, frameAt(width * 0.42, height * 0.72, depth + 0.12, 0)),
      true,
    );
  }
}

function catSlidePorch(
  site: Site,
  frame: Matrix4,
  asked: EntryPorchAsked,
  draw: Draw,
): void {
  const { width, depth, height, seed, hasLantern = true } = asked;
  const j = site.joiner(frame);
  const extSide: Side = draw() < 0.5 ? -1 : 1;
  const xMin = extSide < 0 ? -width * 0.92 : -width * 0.52;
  const xMax = extSide > 0 ? width * 0.92 : width * 0.52;
  const backY = height + 0.62;
  const frontY = height - 0.14;
  for (const px of [xMin + 0.14, xMax - 0.14]) {
    j.bar([px, -0.6, depth], [px, frontY, depth], 0.14, R.timber, -0.04);
    j.bar(
      [px, frontY - 0.52, depth],
      [px, frontY - 0.04, depth * 0.52],
      0.09,
      R.timber,
      -0.02,
    );
    const pw = placeIn(frame, px, 0, depth);
    site.post(pw[0], pw[2], 0.16, frontY);
  }
  j.bar([xMin, frontY, depth], [xMax, frontY, depth], 0.14, R.timber, 0.01);
  if (!site.isRuined) {
    const sheet = sheetOf(frame, {
      at: (t, v) => [
        lerp(xMin - 0.24, xMax + 0.24, t),
        lerp(frontY - 0.1, backY, v),
        lerp(depth + 0.32, -0.1, v),
      ],
      low: 0,
      high: 1,
      long: () => xMax - xMin + 0.48,
      isClosed: false,
      find: ([x, , z]) => [
        clamp((x - (xMin - 0.24)) / (xMax - xMin + 0.48)),
        clamp((depth + 0.32 - z) / (depth + 0.42)),
      ],
    });
    roofOver(site, sheet, seed + 81, { green: 0.34 + 0.2 * site.wild });
  }
  const nookX = extSide * width * 0.66;
  j.box([nookX, 0.46, depth * 0.42], [0.95, 0.07, 0.36], R.timber, 0.03);
  for (const s of SIDES) {
    j.box(
      [nookX + s * 0.36, 0.22, depth * 0.42],
      [0.08, 0.44, 0.32],
      R.timber,
      -0.06,
    );
  }
  if (hasLantern && !site.isRuined) {
    lantern(
      site,
      within(
        frame,
        frameAt(extSide * width * 0.48, frontY - 0.26, depth + 0.08, 0),
      ),
      true,
    );
  }
}

function gabledTimberPorch(
  site: Site,
  frame: Matrix4,
  asked: EntryPorchAsked,
): void {
  const { width, depth, height, seed, hasLantern = true } = asked;
  const j = site.joiner(frame);
  const peak = height + width * 0.38;
  for (const s of SIDES) {
    const px = s * (width * 0.48);
    j.box(
      [px, 0.15, depth * 0.55],
      [0.28, 1.35, depth * 0.9],
      site.hue.main,
      -0.06,
    );
    j.bar([px, 0.65, depth], [px, height, depth], 0.14, R.timber, -0.03);
    j.bar(
      [px, height - 0.48, depth],
      [px - s * 0.44, height - 0.04, depth],
      0.09,
      R.timber,
      0,
    );
    j.bar([px, height, 0], [px, height, depth + 0.18], 0.12, R.timber, -0.03);
    const pw = placeIn(frame, px, 0, depth);
    site.post(pw[0], pw[2], 0.2, height);
  }
  j.box([0, height, depth], [width + 0.24, 0.14, 0.14], R.timber, 0.02);
  if (site.isRuined) return;
  for (const s of SIDES) {
    const sheet = sheetOf(frame, {
      at: (t, v) => [
        s * (width * 0.62) * (1 - v),
        lerp(height - 0.08, peak, v),
        s > 0 ? lerp(depth + 0.3, -0.12, t) : lerp(-0.12, depth + 0.3, t),
      ],
      low: 0,
      high: 1,
      long: () => depth + 0.42,
      isClosed: false,
      find: ([x, , z]) => [
        clamp((s > 0 ? depth + 0.3 - z : z + 0.12) / (depth + 0.42)),
        1 - clamp(Math.abs(x) / (width * 0.62)),
      ],
    });
    roofOver(site, sheet, seed + 91 + s, { green: 0.3 + 0.2 * site.wild });
    j.bar(
      [0, peak + 0.02, depth + 0.26],
      [s * width * 0.62, height - 0.08, depth + 0.26],
      0.11,
      R.timber,
      0.04,
      0.07,
    );
  }
  garland(
    site,
    [
      placeIn(frame, -width * 0.56, height - 0.04, depth + 0.28),
      placeIn(frame, 0, peak + 0.02, depth + 0.28),
      placeIn(frame, width * 0.56, height - 0.04, depth + 0.28),
    ],
    seed + 97,
    { per: 90, drop: 0.34, bare: 0.3, size: 0.07 },
  );
  if (hasLantern) {
    lantern(
      site,
      within(frame, frameAt(width * 0.48, height - 0.32, depth + 0.06, 0)),
      true,
    );
  }
}

/**
 * Adds one of three Ghibli entry porches (gabled timber, recessed stone arch,
 * or asymmetric cat-slide awning with tucked bench) grounded deep on stone
 * steps so facades gain real shadow pockets and silhouette variety.
 */
export function addEntryPorch(
  site: Site,
  frame: Matrix4,
  asked: EntryPorchAsked,
): void {
  const draw = drawsFrom(asked.seed + 41);
  steps(site, within(frame, frameAt(0, 0, asked.depth * 0.55, 0)), {
    wide: asked.width + 0.45,
    rise: 0.3,
    seed: asked.seed + 51,
    land: asked.depth * 0.72,
  });
  if (asked.style === "stone-arch") {
    stoneArchPorch(site, frame, asked);
    return;
  }
  if (asked.style === "cat-slide") {
    catSlidePorch(site, frame, asked, draw);
    return;
  }
  gabledTimberPorch(site, frame, asked);
}

export interface LeanToWingAsked {
  /** Which flank receives the wing (-1 left, +1 right). */
  readonly side: Side;
  /** Wall X coordinate where the wing attaches. */
  readonly attachX: number;
  readonly z: number;
  readonly width: number;
  readonly length: number;
  readonly eaveInY: number;
  readonly eaveOutY: number;
  readonly style: WingStyle;
  readonly seed: number;
}

function buildWoodshedBody(
  site: Site,
  asked: LeanToWingAsked,
  midX: number,
  xOut: number,
  draw: Draw,
): void {
  const { side, z, width, length, eaveOutY } = asked;
  const j = site.joiner();
  for (let i = 0; i < 3; i++) {
    const pz = z + lerp(-length * 0.44, length * 0.44, i / 2);
    j.bar([xOut, -0.8, pz], [xOut, eaveOutY, pz], 0.14, R.timber, -0.04);
    j.bar(
      [xOut, eaveOutY - 0.48, pz],
      [xOut - side * 0.45, eaveOutY - 0.04, pz],
      0.085,
      R.timber,
      -0.02,
    );
    site.post(xOut, pz, 0.18, eaveOutY);
  }
  j.bar(
    [xOut, eaveOutY, z - length * 0.48],
    [xOut, eaveOutY, z + length * 0.48],
    0.13,
    R.timber,
    0,
  );
  const layers = site.isRuined ? 2 : 5;
  const cols = Math.max(4, Math.round(length / 0.24));
  for (let r = 0; r < layers; r++) {
    for (let c = 0; c < cols; c++) {
      if (site.isRuined && draw() < 0.35) continue;
      const lz = z + lerp(-length * 0.38, length * 0.38, c / (cols - 1));
      const log = cylinderOf(0.075, 0.082, width * 0.62, 7)
        .turnedZ(Math.PI / 2)
        .shifted(midX, 0.12 + r * 0.17, lz);
      site.paint.wood.add(
        log,
        r % 2 === 0 ? R.bark : R.timber,
        -0.05 + wobble(draw, 0.08),
      );
    }
  }
}

function buildEnclosedWingBody(
  site: Site,
  asked: LeanToWingAsked,
  midX: number,
  xOut: number,
  draw: Draw,
): void {
  const { side, z, width, length, eaveInY, eaveOutY, style, seed } = asked;
  const isGlazed = style === "glazed-bay";
  const outerFrame = frameAt(xOut, 0, z, (side * Math.PI) / 2);
  const outerSheet = flatOf(outerFrame, length, -1.35, eaveOutY, seed + 111);
  const openings = isGlazed
    ? [
        {
          t: 0.32,
          v: 0.82,
          w: Math.min(0.88, length * 0.28),
          h: Math.max(0.85, eaveOutY - 1.15),
          isArched: false,
          kind: "window" as const,
        },
        {
          t: 0.68,
          v: 0.82,
          w: Math.min(0.88, length * 0.28),
          h: Math.max(0.85, eaveOutY - 1.15),
          isArched: false,
          kind: "window" as const,
        },
      ]
    : [
        {
          t: 0.5,
          v: 0.95,
          w: 0.62,
          h: 0.86,
          isArched: true,
          kind: "window" as const,
        },
      ];
  raise(site, outerSheet, seed + 113, {
    openings,
    isClean: true,
    thick: 0.28,
    hasInside: false,
    skin: isGlazed ? "plaster" : "stone",
    ivy: 0.22 + 0.35 * site.wild,
    course: 0.26,
    long: 0.5,
    cell: 0.3,
    foot: 0.9,
  });
  for (const o of openings) {
    glaze(site, outerSheet.frameAt(o.t, o.v), o, draw, {
      deep: 0.12,
      isLit: true,
      hasBox: site.isTended,
      shutter: isGlazed ? undefined : R.canna,
      hasStone: !isGlazed,
    });
  }
  for (const sz of SIDES) {
    const endFrame = frameAt(
      midX,
      0,
      z + sz * length * 0.5,
      sz > 0 ? 0 : Math.PI,
    );
    const endSheet = flatOf(endFrame, width, -1.35, eaveInY, seed + 120 + sz);
    raise(site, endSheet, seed + 123 + sz, {
      top: (t) => lerp(eaveInY, eaveOutY, side * sz > 0 ? t : 1 - t),
      isClean: true,
      thick: 0.26,
      hasInside: false,
      skin: isGlazed ? "plaster" : "stone",
      ivy: 0.2 + 0.28 * site.wild,
      course: 0.26,
      long: 0.48,
      cell: 0.3,
      foot: 0.9,
    });
  }
  site.solids.push({
    at: [midX, eaveOutY * 0.5, z],
    half: [width * 0.52, eaveOutY * 0.55, length * 0.52],
    turn: 0,
  });
}

function buildLeanToRoof(
  site: Site,
  asked: LeanToWingAsked,
  xIn: number,
  xOut: number,
): void {
  const { side, z, width, length, eaveInY, eaveOutY, seed } = asked;
  const overX = 0.34;
  const overZ = 0.26;
  const long = Math.hypot(width + overX, eaveInY - eaveOutY);
  if (!site.isRuined) {
    const sheet = sheetOf(frameAt(0, 0, 0, 0), {
      at: (t, v) => {
        const k = clamp(v / long);
        return [
          lerp(xOut + side * overX, xIn, k),
          lerp(eaveOutY - 0.12, eaveInY + 0.04, k),
          side > 0
            ? lerp(z + length * 0.5 + overZ, z - length * 0.5 - overZ, t)
            : lerp(z - length * 0.5 - overZ, z + length * 0.5 + overZ, t),
        ];
      },
      low: 0,
      high: long,
      long: () => length + overZ * 2,
      isClosed: false,
      find: ([x, , zz]) => [
        clamp(0.5 - (side * (zz - z)) / (length + overZ * 2)),
        clamp(
          (Math.abs(xOut + side * overX - x) / (width + overX)) * long,
          0,
          long,
        ),
      ],
    });
    roofOver(site, sheet, seed + 131, { green: 0.32 + 0.24 * site.wild });
    garland(
      site,
      [
        [xOut + side * (overX + 0.02), eaveOutY - 0.12, z - length * 0.5],
        [xOut + side * (overX + 0.02), eaveOutY - 0.12, z + length * 0.5],
      ],
      seed + 137,
      { per: 85, drop: 0.32, bare: 0.28, size: 0.072 },
    );
  }
  const j = site.joiner();
  const rafters = Math.max(4, Math.round(length / 0.72));
  for (let i = 0; i <= rafters; i++) {
    const rz = z + lerp(-length * 0.48, length * 0.48, i / rafters);
    j.bar(
      [xOut + side * 0.28, eaveOutY - 0.18, rz],
      [xIn, eaveInY - 0.08, rz],
      0.085,
      R.timber,
      -0.06,
      0.1,
    );
  }
}

/**
 * Adds an asymmetric side wing (open firewood shed, glazed garden studio bay,
 * or stone-walled lean-to annex) anchored deep into slopes (`-1.4 m`).
 */
export function addLeanToWing(site: Site, asked: LeanToWingAsked): void {
  const { side, attachX, z, width, length, style, seed } = asked;
  const draw = drawsFrom(seed + 101);
  const xIn = side * attachX;
  const xOut = side * (attachX + width);
  const midX = (xIn + xOut) * 0.5;
  site
    .joiner()
    .box(
      [midX, -0.68, z],
      [width + 0.24, 1.44, length + 0.24],
      site.hue.main,
      -0.12,
    );
  if (style === "woodshed") {
    buildWoodshedBody(site, asked, midX, xOut, draw);
  } else {
    buildEnclosedWingBody(site, asked, midX, xOut, draw);
  }
  buildLeanToRoof(site, asked, xIn, xOut);
}

/** Picks a warm shutter ramp harmonizing with the building's roof and stone. */
export function pickShutterRow(roof: Roof, draw: Draw): number {
  if (roof === "slate") return oneOf([R.blue, R.canna, R.clay], draw);
  if (roof === "thatch") return oneOf([R.canna, R.blue, R.timber], draw);
  return oneOf([R.canna, R.blue, R.clay, R.timber], draw);
}

/** Adds subtle ridge-end wooden finial spires on steep gable roofs. */
export function addGableFinials(
  site: Site,
  ridgeY: number,
  halfL: number,
  row = ROOFS[site.roof].row,
): void {
  if (site.isRuined) return;
  const j = site.joiner();
  for (const sz of SIDES) {
    const z = sz * (halfL - 0.06);
    j.bar([0, ridgeY - 0.05, z], [0, ridgeY + 0.56, z], 0.065, R.timber, 0.02);
    site
      .carver()
      .add(
        cylinderOf(0.02, 0.09, 0.24, 8).shifted(0, ridgeY + 0.58, z),
        row,
        0.04,
      );
  }
}
