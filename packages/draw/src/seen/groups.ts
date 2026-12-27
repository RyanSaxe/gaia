// The things of a picture, build by build. The lists are used again for the next
// picture, so that a walk leaves nothing behind for the browser to clear away.

import type { Group } from "../view/seen.ts";
import type { BuildFacts } from "./facts.ts";

class Gathered implements Group {
  readonly build: string;
  readonly kind: string;
  first = 0;
  count = 0;
  readonly things: number[] = [];
  readonly shared: number[] = [];
  nearest = Infinity;
  farthest = 0;
  largest = 0;

  constructor({ name, kind }: BuildFacts) {
    this.build = name;
    this.kind = kind;
  }

  begin(): void {
    this.count = 0;
    this.nearest = Infinity;
    this.farthest = 0;
    this.largest = 0;
  }

  add(thing: number, isShared: boolean): void {
    this.things[this.count] = thing;
    this.shared[this.count] = isShared ? 1 : 0;
    this.count++;
  }

  reckon(off: number, scale: number): void {
    this.nearest = Math.min(this.nearest, off);
    this.farthest = Math.max(this.farthest, off);
    this.largest = Math.max(this.largest, scale);
  }
}

export class Groups {
  readonly #builds: readonly BuildFacts[];
  readonly #all: (Gathered | undefined)[];
  /** Those that have something in view, and those of them that have something to draw. */
  readonly #inView: Gathered[] = [];
  readonly list: Gathered[] = [];

  constructor(builds: readonly BuildFacts[]) {
    this.#builds = builds;
    this.#all = Array.from({ length: builds.length });
  }

  begin(): void {
    for (const group of this.#inView) group.begin();
    this.#inView.length = 0;
    this.list.length = 0;
  }

  /** Has a thing that is in view count for the group of its build, which is given by its number. `off` is how many meters it is from the eye. */
  reckon(build: number, off: number, scale: number): void {
    let group = this.#all[build];
    if (group === undefined) {
      group = new Gathered(this.#builds[build] as BuildFacts);
      this.#all[build] = group;
    }
    if (group.nearest === Infinity) this.#inView.push(group);
    group.reckon(off, scale);
  }

  /** Has a thing drawn that was just reckoned with. */
  add(build: number, thing: number, isShared: boolean): void {
    const group = this.#all[build] as Gathered;
    if (group.count === 0) this.list.push(group);
    group.add(thing, isShared);
  }

  /** Puts the nearest first. */
  sort(): void {
    this.list.sort((a, b) => a.nearest - b.nearest);
  }
}
