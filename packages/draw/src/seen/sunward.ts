// Finds what may throw a shadow into a map. It goes by the box of the map alone, so a
// place gets the same shadows whoever looks at it and when.

import { type Planes, isInside } from "../view/camera.ts";
import type { Piece } from "../view/seen.ts";
import { Groups } from "./groups.ts";
import type { Sight } from "./lookout.ts";
import { PER_PLACE, type Scene } from "./scene.ts";
import { Stands } from "./stands.ts";
import { type Ball, ballRound, isBoxInside } from "./view.ts";

/** Kinds that are too low for a shadow of their own. */
const LOW: ReadonlySet<string> = new Set(["flowers", "rock", "shrub"]);
/** Meters that a ball is wider than what is in it. */
const SPARE = 2;

interface Yard {
  readonly own: Piece;
  readonly ball: Ball;
}

/** Its lists are good until it looks again. */
export class Sunward {
  readonly #scene: Scene;
  readonly #groups: Groups;
  readonly #stands = new Stands();
  readonly #yards: readonly Yard[];
  readonly #pieces: Piece[] = [];

  constructor(scene: Scene) {
    this.#scene = scene;
    this.#groups = new Groups(scene.builds);
    this.#yards = scene.pieces
      .filter(({ kind }) => kind === "yard")
      .map(({ name, kind, bounds }) => ({
        own: { name, kind, middle: 0, edge: 0, isShared: false },
        ball: ballRound(bounds),
      }));
  }

  /** `planes` bound what the sun sees of the map. Nothing is told of distances, because there is no eye. */
  see(planes: Planes): Sight {
    this.#groups.begin();
    for (const { box, fields } of this.#scene.blocks) {
      if (!isBoxInside(planes, box)) continue;
      for (const field of fields) {
        if (!isBoxInside(planes, field.box)) continue;
        for (const thing of field.things) this.#ask(planes, thing);
      }
    }
    this.#stands.lay([this.#groups], this.#scene.castingStands);
    this.#pieces.length = 0;
    for (const { own, ball } of this.#yards) {
      const { x, y, z, radius } = ball;
      if (isInside(planes, x, y, z, radius + SPARE)) this.#pieces.push(own);
    }
    return {
      stands: this.#stands.numbers,
      count: this.#stands.count,
      near: this.#groups.list,
      far: [],
      limbs: [],
      pieces: this.#pieces,
      cells: [],
    };
  }

  #ask(planes: Planes, thing: number): void {
    const { buildOf, builds, places } = this.#scene;
    const build = buildOf[thing] as number;
    if (LOW.has(builds[build]?.kind ?? "")) return;
    const at = (k: number): number => places[thing * PER_PLACE + k] as number;
    const half = at(5) * 0.5;
    const ball = Math.hypot(at(4), half) + SPARE;
    if (!isInside(planes, at(0), at(1) + half, at(2), ball)) return;
    this.#groups.reckon(build, 0, at(3));
    this.#groups.add(build, thing, false);
  }
}
