// Shared setup, ruin-extinction, foliage sprays, and finishing pipeline for
// working buildings.

import {
  TAU,
  type Stream,
  type Vec3,
  drawsFrom,
  lerp,
  oneOf,
  scale,
  streamOf,
} from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import type { Age, Form, Weight } from "../form.ts";
import type { Land } from "../home/ground.ts";
import { allFacing } from "../home/sheets.ts";
import { wayIn } from "../home/space.ts";
import { planed } from "../landmark/grain.ts";
import { type Roof, Site, seedOf } from "../landmark/site.ts";
import { touch } from "../landmark/touch.ts";
import { gather } from "../landmark/trees.ts";
import { R, SUN } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import { type Paint, type Parts, TINT } from "../paint/paint.ts";
import { spread } from "../paint/touches.ts";
import { normalized } from "../paint/turns.ts";
import {
  type StoneHue,
  budgetFor,
  keepBudget,
  measureForm,
} from "../parts/budget.ts";
import type { Surface } from "../surface.ts";
import type { Matrix4 } from "../three.ts";

export interface BuildingAsked {
  readonly weight: Weight;
  readonly age: Age;
  /** Deterministic random stream (preferred when composed in a world). */
  readonly rand?: Stream;
  /** Numeric seed fallback when a stream is not supplied. */
  readonly seed?: number;
  readonly stone?: StoneHue;
  readonly roof?: Roof;
  readonly build?: "slender" | "stout";
  readonly land?: Land;
}

export interface BuildingDefaults {
  readonly stone: StoneHue;
  readonly roof: Roof;
  readonly build: "slender" | "stout";
}

export interface BuildingContext {
  readonly site: Site;
  readonly draw: Draw;
  readonly seed: number;
}

/** Creates a seeded `Site` with planed wood grain enabled. */
export function openBuilding(
  name: string,
  asked: BuildingAsked,
  defaults: BuildingDefaults,
  parts: Parts,
): BuildingContext {
  const baseRand = asked.rand ?? streamOf(`${name}|${asked.seed ?? 1}`);
  const site = new Site(
    {
      stone: asked.stone ?? defaults.stone,
      roof: asked.roof ?? defaults.roof,
      build: asked.build ?? defaults.build,
      weight: asked.weight,
      age: asked.age,
      rand: baseRand.fork(name),
      ...(asked.land === undefined ? {} : { land: asked.land }),
    },
    parts,
  );
  site.paint.built.grained(planed(site, site.paint.built.draw));
  const draw = site.draws("shape");
  return { site, draw, seed: seedOf(draw) };
}

const GLOW_ROWS = new Set<number>([
  R.lamp,
  R.glass,
  R.glassHigh,
  R.glassLow,
  R.room,
]);

function mapRuinRow(row: number): number {
  if (row === R.lamp || row === R.room) return R.dark;
  if (row === R.glass || row === R.glassHigh || row === R.glassLow) {
    return R.slate;
  }
  return row;
}

/** Replaces glowing night ramps with cold dark/slate in ruins so age 4 never glows. */
function darkenSolidsAndWashes(
  target: Pick<Paint, "wood" | "built" | "washes">,
): void {
  for (let i = 0; i < target.wood.rows.length; i++) {
    const r = target.wood.rows[i] as number;
    if (GLOW_ROWS.has(r)) target.wood.rows[i] = mapRuinRow(r);
  }
  for (let i = 0; i < target.built.rows.length; i++) {
    const r = target.built.rows[i] as number;
    if (GLOW_ROWS.has(r)) target.built.rows[i] = mapRuinRow(r);
  }
  for (let i = 0; i < target.washes.length; i++) {
    const wash = target.washes[i];
    if (wash === undefined) continue;
    if (typeof wash.row === "number" && GLOW_ROWS.has(wash.row)) {
      target.washes[i] = { ...wash, row: mapRuinRow(wash.row) };
    }
  }
}

function darkenPaintForRuin(paint: Paint): void {
  darkenSolidsAndWashes(paint);
  for (const part of paint.movingParts) darkenSolidsAndWashes(part);
  if (paint.placed.length > 0) {
    const updated = paint.placed.map((entry) =>
      entry.row !== undefined && GLOW_ROWS.has(entry.row)
        ? { ...entry, row: mapRuinRow(entry.row) }
        : entry,
    );
    paint.placeAgain(updated);
  }
}

/** Applies stone touches, settles garden & parts within monument budget, and measures the form. */
export function finishBuilding(site: Site, frontZ: number): Form {
  const budget = budgetFor("monument", site.rank);
  touch(site, budget * 0.08);
  for (const one of site.more) gather(site, one);
  const paints = [site.paint, ...site.more];
  if (site.isRuined) {
    site.lamps.length = 0;
    for (const paint of paints) darkenPaintForRuin(paint);
  }
  keepBudget(paints, budget, site.cover.uses);
  site.cover.settle();
  if (site.isRuined) {
    for (const paint of paints) darkenPaintForRuin(paint);
  }
  const size = measureForm(paints);
  const arriveZ = Math.max(frontZ, size.radius + 1.1);
  return {
    paints,
    ...size,
    sink: 1.2,
    solids: site.solids,
    lamps: site.lamps,
    front: { at: [0, 0, arriveZ], turn: 0 },
  };
}

/** Faces a surface away from noon sun so painted lamplight stays even. */
export const unlitFace = (surface: Surface, frame: Matrix4): Surface =>
  allFacing(surface, wayIn(frame.clone().invert(), ...scale(SUN, -1)));

/** Shared overlapping leafy spray part (32 marks <= 64, never a dark sphere). */
export function leafySpray(marks: Marks, draw: Draw): void {
  for (const [x, z] of spread(32, draw)) {
    const y = lerp(-0.32, 0.42, draw());
    const s = lerp(0.15, 0.3, draw());
    marks.add({
      p: [x * 0.68, y, z * 0.68],
      n: normalized([x * 0.7, 0.55 + y * 0.4, z * 0.7]),
      dir: [wobble(draw, 0.9), lerp(-0.4, 0.8, draw()), wobble(draw, 0.9)],
      w: s,
      h: s * 0.82,
      mark: oneOf([MARK.leaves, MARK.birch, MARK.ragged], draw),
      row: TINT,
      tone: lerp(-0.14, 0.12, draw()),
      ao: 0.78 + 0.22 * draw(),
      face: 0.55,
      lift: 0.014,
      flex: 0.008,
      seed: draw(),
    });
  }
}

/** Shared blossom tuft part (16 marks <= 64) for potted conservatory blooms. */
export function bloomSpray(marks: Marks, draw: Draw): void {
  for (const [x, z] of spread(16, draw)) {
    const s = lerp(0.08, 0.16, draw());
    marks.add({
      p: [x * 0.52, lerp(-0.12, 0.26, draw()), z * 0.52],
      n: normalized([x * 0.5, 0.85, z * 0.5]),
      dir: [wobble(draw, 1), 0.3, wobble(draw, 1)],
      w: s,
      h: s * 0.9,
      mark: MARK.petal,
      row: TINT,
      tone: wobble(draw, 0.14),
      ao: 0.88 + 0.12 * draw(),
      face: 0.75,
      lift: 0.012,
      flex: 0.006,
      seed: draw(),
    });
  }
}

/** Places a layered, airy foliage mound from overlapping leaf strokes (never a solid sphere). */
export function placeBotanicalCluster(
  site: Site,
  center: Vec3,
  radius: number,
  seed: number,
  options: {
    readonly row?: number | undefined;
    readonly bloom?: number | undefined;
    readonly layers?: number | undefined;
  } = {},
): void {
  const { row = R.leaf, bloom, layers = 3 } = options;
  const draw = drawsFrom(seed * 41 + 7);
  for (let i = 0; i < layers; i++) {
    const a = (i / Math.max(1, layers)) * TAU + draw() * 0.8;
    const dist = i === 0 ? 0 : radius * lerp(0.28, 0.52, draw());
    const dy = i === 0 ? radius * 0.32 : radius * lerp(0.06, 0.28, draw());
    site.paint.part("buildings-a/leaf-spray", (seed + i) % 8, leafySpray, {
      bag: "leaves",
      p: [
        center[0] + Math.cos(a) * dist,
        center[1] + dy,
        center[2] + Math.sin(a) * dist,
      ],
      turn: draw() * TAU,
      size: radius * lerp(0.75, 1.05, draw()),
      row: i % 2 === 0 ? row : R.crown,
      tone: lerp(-0.08, 0.08, draw()),
    });
  }
  if (bloom !== undefined && !site.isRuined) {
    site.paint.part("buildings-a/bloom-spray", seed % 6, bloomSpray, {
      bag: "bloom",
      p: [center[0], center[1] + radius * 0.48, center[2]],
      turn: draw() * TAU,
      size: radius * 0.82,
      row: bloom,
      tone: wobble(draw, 0.08),
    });
  }
}

/** Scatters grass & weed blades at the base of a structure when aging. */
export function scatterBaseWeeds(
  site: Site,
  radius: number,
  count: number,
  seed: number,
): void {
  const draw = drawsFrom(seed * 29 + 11);
  for (let i = 0; i < count; i++) {
    const a = draw() * TAU;
    const d = radius * lerp(0.88, 1.32, draw());
    const tall = lerp(0.12, 0.28, draw());
    site.paint.bags.leaves.add({
      p: [Math.sin(a) * d, tall * 0.65, Math.cos(a) * d],
      n: UP,
      dir: [wobble(draw, 0.6), 1, wobble(draw, 0.6)],
      w: tall,
      h: tall * 0.22,
      mark: MARK.streak,
      row: draw() < 0.55 ? R.lawn : R.moss,
      tone: -0.08 + wobble(draw, 0.1),
      face: 0.85,
      flex: 0.015,
      seed: draw(),
    });
  }
}
