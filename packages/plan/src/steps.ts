// Cuts the scores of code into the words that blocks and judges know.

import {
  type Block,
  IMPORTANCE,
  type Importance,
  QUALITY,
  type Quality,
} from "./blocks.ts";
import type { Entity, Placed } from "./world.ts";

const stepOf = <T>(
  words: readonly T[],
  limits: readonly number[],
  x: number,
): T => words[limits.filter((limit) => x >= limit).length] as T;

export const importanceOf = (e: Pick<Entity, "importance">): Importance =>
  stepOf(IMPORTANCE, [0.2, 0.4, 0.58, 0.78], e.importance);

/** Where an entity's importance stands among the five steps, from 0. */
export const importanceStep = (e: Pick<Entity, "importance">): number =>
  IMPORTANCE.indexOf(importanceOf(e));

/** What a list by importance, from trivial to vital, says of an entity. */
export const byImportance = (
  of: readonly number[],
  e: Pick<Entity, "importance">,
): number => of[importanceStep(e)] as number;

/** How well something is kept, as the word that is part of its build's name. */
export const qualityOf = (e: Pick<Entity, "quality">): Quality =>
  stepOf(QUALITY, [0.38, 0.55, 0.7, 0.85], e.quality);

const CARE: Readonly<Record<Quality, string>> = {
  ruined: "nobody has looked after it for long",
  failing: "badly neglected",
  tired: "a little neglected",
  sound: "well kept",
  thriving: "kept with great care",
};
/** The same in the words a judge reads, who isn't told how something is kept that nobody has judged. */
export const careOf = (
  e: Pick<Entity, "quality" | "judged">,
): { readonly care?: string } =>
  e.judged.quality === null ? {} : { care: CARE[qualityOf(e)] };

export const sizeOf = (
  block: Block,
  e: Pick<Entity, "importance">,
  scale: number,
): { readonly foot: number; readonly reach: number } => ({
  foot: byImportance(block.body.foot, e) * scale,
  reach: byImportance(block.body.reach, e) * scale,
});

/** How whole a thing of this quality looks, 0 ruined to 1. Sound code stays bright and whole; weak pockets below 0.60 drop cleanly toward weathered and ruined ground. */
export const wholeness = (quality: number): number =>
  1 - Math.min(1, Math.max(0, (0.85 - quality) / 0.37)) ** 1.75;

/** The state a thing is in, cut from how whole it looks, so it always agrees with the land it stands on. A judge was told of its quality by other limits (`qualityOf`), which are part of its seed. */
const stateOf = (e: Pick<Entity, "quality">): Quality =>
  stepOf(QUALITY, [0.001, 0.25, 0.81, 1], wholeness(e.quality));

/** What a thing is built from. Things with the same name share one build. */
export interface Build {
  readonly name: string;
  /** It stays the same while the thing decays, so a thing never turns into another. */
  readonly seed: string;
  /** Steps from 0: from trivial to vital, and from thriving to ruined. */
  readonly weight: number;
  readonly age: number;
}

export function buildOf({ entity, build }: Placed): Build {
  const state = stateOf(entity);
  return {
    name: build.split("|").with(2, state).join("|"),
    seed: build,
    weight: importanceStep(entity),
    age: QUALITY.length - 1 - QUALITY.indexOf(state),
  };
}
