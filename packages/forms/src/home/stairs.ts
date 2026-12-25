import { wobble } from "../beds/chance.ts";
import type { Vec3 } from "@gaia/numbers";
import { drawsFrom } from "@gaia/numbers";
import type { Block } from "../form.ts";
import { R } from "../paint/light.ts";
import type { Matrix4 } from "../three.ts";
import type { Porch } from "./draft.ts";
import type { Tread } from "./ground.ts";
import type { Site } from "./site.ts";
import { placeIn } from "./space.ts";

/** How high the floor lies behind the door. */
export const deckOf = ({ isHut }: Site): number => (isHut ? 0.07 : 0.16);

/** Steps that are painted already, in a frame whose z points down them. */
interface Flight {
  readonly frame: Matrix4;
  /** Where the last one ends, how high it is, and half its width. */
  readonly z: number;
  readonly top: number;
  readonly half: number;
  readonly many: number;
  /** The porch they lead down from, whose floor carries a walker too. */
  readonly porch?: Porch | undefined;
}

/** A step that goes down to the ground, and how deep its foot is. */
interface Step extends Tread {
  readonly foot: number;
}

/** The steps of a home. Where the ground lies lower than the last painted one, they go on down to it, forward and round the side where it falls. */
export class Stairs {
  readonly #site: Site;
  readonly #steps: Step[] = [];

  constructor(site: Site) {
    this.#site = site;
  }

  /** The lowest ground about the end of a step. */
  #low(frame: Matrix4, z: number, half: number): number {
    const at = (x: number, s: number): number => {
      const p = placeIn(frame, x, 0, s);
      return this.#site.ground.at(p[0], p[2]);
    };
    return Math.min(
      at(-half, z + 0.12),
      at(0, z + 0.12),
      at(half, z + 0.12),
      at(-half - 0.12, z - 0.25),
      at(half + 0.12, z - 0.25),
    );
  }

  #step(frame: Matrix4, y: number, half: number, to: number): Step {
    const foot = Math.min(this.#low(frame, to, half), 0) - 0.4;
    return { frame, y, half, to, foot };
  }

  /** Goes on down from steps that are painted already, if the ground is lower. */
  lead({ frame, z, top, half, many, porch }: Flight): void {
    const { ground, carries } = this.#site;
    const down: Step[] = [];
    for (let k = 1; k < 24; k++) {
      const low = this.#low(frame, z + 0.28 * (k - 1), half + 0.2 * (k - 1));
      if (top - 0.17 * (k - 1) - low <= 0.24) break;
      down.push(
        this.#step(frame, top - 0.17 * k, half + 0.2 * k, z + 0.28 * k),
      );
    }
    if (down.length === 0) return;
    this.#steps.push(...down);
    // The first ones carry a walker too, and so does the floor of the porch.
    for (let k = 0; k < many; k++) {
      const step = this.#step(
        frame,
        top + 0.14 * k,
        half - 0.07 * k,
        z - 0.28 * k,
      );
      carries.push(solidOf(step));
    }
    if (porch !== undefined) carries.push(floorOf(porch, deckOf(this.#site)));
    ground.raise(down);
  }

  /** The steps before the door, or before the porch at `z`. */
  toDoor(z: number, wide: number, porch?: Porch): void {
    const site = this.#site;
    const { door } = site.plan;
    const draw = drawsFrom(site.seed + 141);
    const deck = deckOf(site);
    const many = site.isHut ? 1 : 3;
    const joiner = site.joiner();
    for (let k = 0; k < many; k++) {
      const top = deck - 0.03 - k * 0.14;
      joiner.box(
        [door.x + wobble(draw, 0.05), (top - 1.2) / 2, z + 0.2 + k * 0.28],
        [wide + k * 0.14, top + 1.2, 0.36],
        R.stone,
        0.04 + wobble(draw, 0.06),
      );
    }
    this.lead({
      frame: joiner.frame.clone().setPosition(door.x, 0, z),
      z: 0.38 + (many - 1) * 0.28,
      top: deck - 0.03 - (many - 1) * 0.14,
      half: wide / 2 + (many - 1) * 0.07,
      many,
      porch,
    });
  }

  /** Paints the steps that go on down to the ground. */
  descend(): void {
    const site = this.#site;
    const draw = drawsFrom(site.seed + 142);
    for (const step of this.#steps) {
      const { frame, y, half, to, foot } = step;
      site
        .joiner(frame)
        .box(
          [wobble(draw, 0.05), (y + foot) / 2, to / 2],
          [half * 2, y - foot, to],
          R.stone,
          0.04 + wobble(draw, 0.06),
        );
      site.carries.push(solidOf(step));
    }
  }
}

function solidOf({ frame, y, half, to, foot }: Step): Block {
  const p = placeIn(frame, 0, 0, to / 2);
  const { elements: e } = frame;
  return {
    at: [p[0], (y + foot) / 2, p[2]],
    half: [half, (y - foot) / 2, to / 2],
    turn: Math.atan2(e[8], e[0]),
  };
}

function floorOf({ x0, x1, back, front }: Porch, deck: number): Block {
  const half: Vec3 = [(x1 - x0) / 2, 0.7, (front - back) / 2];
  return { at: [(x0 + x1) / 2, deck - 0.7, (back + front) / 2], half, turn: 0 };
}
