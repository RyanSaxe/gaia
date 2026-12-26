// What differs between the land that is there and the next one, and whether somebody would
// see it.

import { type Camera, Lookout } from "@gaia/draw";
import { isSame } from "../same.ts";
import type { Next } from "./next.ts";
import { type Place, isInSight } from "./sight.ts";
import { type Tinted, tintedIn } from "./tints.ts";

/** Meters from the eye within which something may throw a shadow into the picture. */
const NEAR = 70;

type Standing = Pick<Next, "land" | "scene">;

/** What one of both lands has and the other hasn't, or not just so. */
interface Own {
  readonly lookout: Lookout;
  readonly names: ReadonlySet<string>;
  /** Things, by their numbers in this land. */
  readonly things: ReadonlySet<number>;
  readonly places: readonly Place[];
}

function ownOf(
  { land, scene }: Standing,
  other: Standing,
  names: ReadonlySet<string>,
): Own {
  const known = new Map(other.land.things.map((thing) => [thing.id, thing]));
  const moved = land.things.flatMap((thing, number) => {
    const isThere = isSame(known.get(thing.id), thing);
    return isThere ? [] : [{ number, at: thing.stand.at }];
  });
  return {
    lookout: new Lookout(scene),
    names,
    things: new Set(moved.map(({ number }) => number)),
    places: moved.map(({ at: [x, , z] }) => ({ x, z })),
  };
}

/** Whether one of the first `count` numbers of a list is among some things. */
function isAnyOf(
  things: ReadonlySet<number>,
  list: ArrayLike<number>,
  count: number,
): boolean {
  for (let i = 0; i < count; i++) {
    if (things.has(list[i] as number)) return true;
  }
  return false;
}

function shows(
  { lookout, names, things, places }: Own,
  camera: Camera,
): boolean {
  const [x, , z] = camera.eye.at;
  if (places.some((at) => Math.hypot(at.x - x, at.z - z) < NEAR)) return true;
  const sight = lookout.see(camera);
  return (
    sight.pieces.some(({ name }) => names.has(name)) ||
    sight.cells.some(({ i, j }) => names.has(`cell ${i},${j}`)) ||
    [sight.near, sight.far, sight.limbs]
      .flat()
      .some(
        ({ build, things: seen, count }) =>
          names.has(build) || isAnyOf(things, seen, count),
      )
  );
}

export class Differing {
  readonly #owns: readonly Own[];
  /** Nothing if the colors differ wherever one looks. */
  readonly #tinted: readonly Tinted[] | undefined;

  private constructor(owns: readonly Own[], tinted?: readonly Tinted[]) {
    this.#owns = owns;
    this.#tinted = tinted;
  }

  /** Compares both, with a `rest` now and then for whoever walks meanwhile. */
  static async between(
    was: Standing,
    next: Pick<Next, "coming" | "land" | "leaving" | "scene">,
    rest: () => Promise<void>,
  ): Promise<Differing> {
    const tinted = tintedIn(was.land, next.land);
    await rest();
    const leaving = ownOf(was, next, next.leaving);
    await rest();
    return new Differing([leaving, ownOf(next, was, next.coming)], tinted);
  }

  /** Whether somebody with such an eye would see any of it. */
  isSeenBy(camera: Camera): boolean {
    return (
      this.#tinted === undefined ||
      this.#tinted.some(({ spot, wide }) =>
        isInSight(camera, [spot], Infinity, wide),
      ) ||
      this.#owns.some((own) => shows(own, camera))
    );
  }
}
