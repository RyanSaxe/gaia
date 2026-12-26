// In which form a thing is drawn at some distance: by its parts, by clumps of its own,
// or by those of its cell. Around the distance at which one takes over from another
// both are drawn.

import { EASE } from "../../seen/takeover.ts";
import type { Cell, Group } from "../../view/seen.ts";
import { STILL } from "../../view/stand.ts";
import type { Country } from "../patch.ts";
import type { Sizes } from "../sizes.ts";
import { type Chooser, GONE } from "./chooser.ts";
import type { Moment } from "./kept.ts";
import type { HeldRun, HeldUses } from "./uses.ts";

/** What has to be known of a build to draw its parts. */
export interface ThingForm {
  readonly kind: string;
  readonly radius: number;
  readonly height: number;
  readonly drape: number;
  /** Meters from which it is drawn by clumps of its own, if it has some. */
  readonly clumpsFrom: number;
}

export interface HeldThing extends ThingForm {
  readonly uses: HeldUses;
  /** The thickest of its soft marks, in meters. */
  readonly softStem: number;
}

/** Leans as a whole. */
const NO_DRAPE = 1000;
/** Pixels that a soft mark has when it is gone. */
const SOFT_GONE = 0.8;

/** Kinds that a cell takes over all at once, since they have the same clumps before. Of all else it takes over mark by mark, by distance. */
export const isWhole = (kind: string): boolean =>
  kind === "tree" || kind === "flowers";

/** Trees that stand side by side change one after the other, or a front of change would run through a wood ahead of the walker. */
const ownCut = (from: number, x: number, z: number): number => {
  const chance = Math.abs(
    (Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1,
  );
  return from * (0.94 + 0.12 * chance);
};

export const softStemOf = ({ runs }: HeldUses): number =>
  runs.reduce(
    (most, { look, stem }) => (look.isSoft ? Math.max(most, stem) : most),
    0,
  );

/** Whether any soft mark of a lot of things may be large enough to be seen. */
export function mayBeSoft(
  { radius, height, softStem }: HeldThing,
  { nearest, largest }: Group,
  { sizes: { film, stainsLeave } }: Moment,
): boolean {
  const away = nearest - (radius + height) * largest - 2;
  return away <= (softStem * largest * film) / (stainsLeave * GONE);
}

/** Meters from where a soft run can't be seen. */
function softUntil(run: HeldRun, scale: number, sizes: Sizes): number {
  const { film, stainsLeave } = sizes;
  const bySize = run.radius * scale * (film / SOFT_GONE);
  return Math.min(bySize, (run.stem * scale * film) / (stainsLeave * GONE));
}

/** One stand of a thing. */
export interface Standing {
  readonly thing: HeldThing;
  readonly stands: Float32Array;
  readonly at: number;
}

/** Each stand has a distance of its own, or turning the head would change others of its build. */
interface Distance {
  readonly away: number;
  /** How far the thing reaches from where it stands. */
  readonly reach: number;
  readonly scale: number;
  readonly isShaded: boolean;
}

function distanceTo(
  chooser: Chooser,
  { eye: [x, y, z], shaded }: Moment,
  { thing, stands, at }: Standing,
): Distance {
  const scale = stands[at + 3] as number;
  const reach = (thing.radius + thing.height) * scale;
  const away = Math.hypot(
    (stands[at] as number) - x,
    (stands[at + 1] as number) - y,
    (stands[at + 2] as number) - z,
  );
  const isShaded = chooser.under(away - reach - 2, shaded);
  return { away, reach, scale, isShaded };
}

/** Adds the soft marks of a thing. Its cell draws all else. */
export function addSoft(
  chooser: Chooser,
  now: Moment,
  standing: Standing,
): void {
  const { thing, stands, at } = standing;
  const { away, reach, scale, isShaded } = distanceTo(chooser, now, standing);
  const { drape, uses } = thing;
  const leave = now.sizes.stainsLeave;
  for (const run of uses.runs) {
    if (!run.look.isSoft) continue;
    const until = softUntil(run, scale, now.sizes);
    if (!chooser.under(Math.max(1, away - reach), until)) continue;
    const how = { drape, isShaded, leave, near: 0, cut: 0, crown: 0 };
    chooser.add(uses, run, stands, at, how);
  }
}

/** Adds a thing by its parts, by the clumps that stand for them from some way off, or by both while one takes over. Below zero `cut` says from where its cell does. */
export function addThing(
  chooser: Chooser,
  now: Moment,
  standing: Standing,
  clumps: HeldUses | undefined,
  cut: number,
): void {
  const { thing, stands, at } = standing;
  const distance = distanceTo(chooser, now, standing);
  if (!clumps) {
    addParts(chooser, now, standing, distance, { cut, isFar: false });
    return;
  }
  const { away, reach } = distance;
  const [x, z] = [stands[at] as number, stands[at + 2] as number];
  const from = ownCut(thing.clumpsFrom, x, z);
  const isNear = chooser.under(away + reach, from * EASE.from);
  const isFar = !chooser.under(away - reach, from * EASE.to);
  const parts = { cut: isNear ? cut : -from, isFar };
  addParts(chooser, now, standing, distance, parts);
  if (isNear) return;
  for (const run of clumps.runs) {
    chooser.add(clumps, run, stands, at, {
      drape: thing.drape,
      isShaded: distance.isShaded,
      near: 0,
      leave: 0,
      cut: isFar ? 0 : from,
      crown: run.look.bag === "canopy" ? now.sizes.crown.clumps : 0,
    });
  }
}

function addParts(
  chooser: Chooser,
  { sizes }: Moment,
  { thing, stands, at }: Standing,
  { isShaded }: Distance,
  { cut, isFar }: { readonly cut: number; readonly isFar: boolean },
): void {
  const { drape, uses, kind } = thing;
  const crown = kind === "tree" ? sizes.crown.parts : 0;
  const all = { drape, isShaded, near: 0, crown };
  for (const run of uses.runs) {
    // Clumps have no soft marks.
    if (run.look.isSoft) {
      const how = { ...all, leave: sizes.stainsLeave, cut: 0 };
      chooser.add(uses, run, stands, at, how);
    } else if (!isFar) {
      chooser.add(uses, run, stands, at, { ...all, leave: 0, cut });
    }
  }
}

/** One run of a piece in the world's own meters. */
export interface StillRun {
  readonly uses: HeldUses;
  readonly run: HeldRun;
  readonly country: Country | undefined;
  /** Meters over the ground to the edge of the piece. */
  readonly away: number;
  readonly isCover: boolean;
  /** Below zero the meters from where its cell draws it. */
  readonly cut: number;
}

export function addStill(
  chooser: Chooser,
  now: Moment,
  { uses, run, country, away, isCover, cut }: StillRun,
): void {
  const { isSoft, bag } = run.look;
  const { stainsLeave, cover } = now.sizes;
  const [x, y, z, r] = run.ball;
  const [ex, ey, ez] = now.eye;
  const near = Math.max(0.5, Math.hypot(x - ex, y - ey, z - ez) - r);
  if (isSoft && !chooser.under(near, softUntil(run, 1, now.sizes))) return;
  const blades = isCover ? cover.leave : 0;
  // All flowers of a bunch leave with the patch that they paint together.
  const hard = bag === "bloom" ? -blades : blades;
  chooser.add(uses, run, STILL, 0, {
    drape: NO_DRAPE,
    isShaded: chooser.under(away, now.shaded),
    leave: isSoft ? stainsLeave : hard,
    near: 0,
    country,
    cut: isSoft ? 0 : cut,
    crown: 0,
  });
}

/** One run of the clumps of a cell, which stands where the world has its zero. */
export function addJoined(
  chooser: Chooser,
  now: Moment,
  {
    uses,
    run,
    stand,
  }: Pick<StillRun, "run" | "uses"> & { readonly stand: Float32Array },
  { edge, isEarly }: Cell,
  early: number,
): void {
  const { isFollowing, look } = run;
  const near = isEarly ? early * EASE.from : Math.max(1, edge);
  const crown = look.bag === "canopy" ? now.sizes.crown.clumps : 0;
  chooser.add(uses, run, stand, 0, {
    drape: NO_DRAPE,
    isShaded: chooser.under(near, now.shaded),
    leave: 0,
    near,
    cut: isFollowing ? early : 0,
    crown: isFollowing ? 1 : crown,
  });
}
