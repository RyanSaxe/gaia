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
  nearest = 0;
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

  add(thing: number, off: number, scale: number, isShared: boolean): void {
    this.things[this.count] = thing;
    this.shared[this.count] = isShared ? 1 : 0;
    this.count++;
    this.nearest = Math.min(this.nearest, off);
    this.farthest = Math.max(this.farthest, off);
    this.largest = Math.max(this.largest, scale);
  }
}

export class Groups {
  readonly #builds: readonly BuildFacts[];
  readonly #all: (Gathered | undefined)[];
  /** The groups of this picture. */
  readonly list: Gathered[] = [];

  constructor(builds: readonly BuildFacts[]) {
    this.#builds = builds;
    this.#all = Array.from({ length: builds.length });
  }

  begin(): void {
    for (const group of this.list) group.begin();
    this.list.length = 0;
  }

  /** Puts a thing into the group of its build, which is given by its number. `off` is how many meters it is from the eye. */
  add(
    build: number,
    thing: number,
    off: number,
    scale: number,
    isShared: boolean,
  ): void {
    const group = (this.#all[build] ??= new Gathered(
      this.#builds[build] as BuildFacts,
    ));
    if (group.count === 0) {
      group.begin();
      this.list.push(group);
    }
    group.add(thing, off, scale, isShared);
  }

  /** Puts the nearest first. */
  sort(): void {
    this.list.sort((a, b) => a.nearest - b.nearest);
  }
}
