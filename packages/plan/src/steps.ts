// Cuts the scores of code into the words that blocks and judges know.

import {
  type Block,
  IMPORTANCE,
  type Importance,
  QUALITY,
  type Quality,
} from "./blocks.ts";
import type { Entity } from "./world.ts";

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
/** The same in the words a judge reads. */
export const careOf = (e: Pick<Entity, "quality">): string =>
  CARE[qualityOf(e)];

export const sizeOf = (
  block: Block,
  e: Pick<Entity, "importance">,
  scale: number,
): { readonly foot: number; readonly reach: number } => ({
  foot: byImportance(block.body.foot, e) * scale,
  reach: byImportance(block.body.reach, e) * scale,
});
