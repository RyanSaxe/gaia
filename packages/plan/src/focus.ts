// The place of a file or directory begins with its focus: a landmark, a home, or
// the tree or stone that stands in the middle.

import type { Block, Stature } from "./blocks.ts";
import type { CodeFile } from "./model.ts";
import { cents } from "./numbers.ts";
import { type Seeds, chanceIn } from "./seeds.ts";
import type { Standing } from "./thing.ts";
import { type Entity, type Gathering, bornAs } from "./world.ts";

export interface Focus extends Standing {
  readonly gathering: Gathering;
  readonly region: number;
  /** The plot it stands for, by index. */
  readonly plot: number;
  /** Absent for a directory. */
  readonly file?: CodeFile;
}

/** Something finds no ground anywhere, so the land is too narrow for what stands on it. */
export class NoRoom extends Error {
  constructor(id: string) {
    super(`No ground is left for ${id}`);
  }
}

export const statureOf = ({ block }: { readonly block: Block }): Stature =>
  block.body.stature;
export const isHouse = (one: { readonly block: Block }): boolean =>
  statureOf(one) === "walls";

/** Small things differ in size. Houses and stones are built to theirs. */
export function scaleOf(
  entity: Pick<Entity, "id" | "born">,
  block: Block,
  seeds: Seeds,
): number {
  const { stature } = block.body;
  if (stature === "walls" || stature === "hard") return 1;
  const chance = chanceIn(seeds(bornAs(entity)), "scale");
  const scale =
    stature === "crown" ? 0.78 + 0.44 * chance : 0.9 + 0.22 * chance;
  return cents(scale);
}
