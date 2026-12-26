// The change from the world that somebody walks in to the next, as after a commit. Nobody
// ever sees the land change. So the next world is read quietly, and put in the place of
// the other only while the land isn't drawn: at the start of a jump, behind an open page
// if nothing that changes is in view there, or while nobody sees the window. If none of
// that happens, it waits.
//
// This is the only file that knows how far a change has come.

import { type Camera, Lookout } from "@gaia/draw";
import type { PaintedWorld } from "../../world-service/protocol.ts";
import type { NextLand, Painter } from "./painter.ts";
import { isSame } from "./same.ts";
import type { Next } from "./world/next.ts";
import { BrokenWorld } from "./world/opening.ts";
import type { Place } from "./world/sight.ts";

/** Meters from the eye within which something may throw a shadow into the picture. */
const NEAR = 70;
/** Milliseconds at a time for what comes near somebody, while nobody sees the window. */
const READYING = 20;

/** What the page itself makes of a world, beside its painter. */
export interface Readied {
  /** Has all of the page take the new land, right after the painter has. */
  readonly settle: () => void;
}

export interface ChangeOptions {
  readonly painter: Painter;
  /** Makes what the page needs of a world that was read, while somebody still walks in the other. */
  readonly ready: (next: Next, world: PaintedWorld) => Promise<Readied>;
  /** Is told of a file that can't be read. */
  readonly broken: (error: BrokenWorld) => void;
  /** The page shows this world now, and reads no file of the other any more. */
  readonly shown: (world: string) => void;
  /** Where somebody stands. */
  readonly here: () => Place;
  /** Whether nobody sees the window. */
  readonly isHidden: () => boolean;
  readonly clock: () => number;
}

type State =
  | { readonly is: "settled" }
  | { readonly is: "reading"; readonly world: PaintedWorld }
  | {
      readonly is: "waiting";
      readonly world: PaintedWorld;
      readonly next: NextLand;
      readonly readied: Readied;
    }
  | {
      readonly is: "changing";
      readonly world: PaintedWorld;
      readonly readied: Readied;
      readonly steps: Generator<void, void>;
    };

const SETTLED: State = { is: "settled" };

export class Change {
  readonly #options: ChangeOptions;
  /** The name of the world that is shown. */
  #shown: string;
  #state: State = SETTLED;
  /** Where somebody was asked about last, and whether they would see it. */
  #asked: { readonly eye: Camera["eye"]; readonly isSeen: boolean } | undefined;

  constructor(shown: string, options: ChangeOptions) {
    this.#shown = shown;
    this.#options = options;
  }

  /** The world service has a world for the page. It has the name of the one that is shown if that was mended, and else the newest counts. */
  offer(world: PaintedWorld): void {
    if (world.world === this.#shown) {
      this.#options.painter.world.mend();
      return;
    }
    // One that is halfway on the chip has to come first. The service waits until it is shown before it offers another.
    if (this.#state.is === "changing") this.finish();
    void this.#read(world);
  }

  async #read(world: PaintedWorld): Promise<void> {
    const { painter, ready, broken, isHidden } = this.#options;
    const own: State = { is: "reading", world };
    this.#state = own;
    this.#asked = undefined;
    try {
      const next = await painter.next(world.files.land);
      const readied = await ready(next.world, world);
      if (this.#state !== own) return;
      this.#state = { is: "waiting", world, next, readied };
      // It was hidden before the world came, so nothing else will say so.
      if (isHidden()) this.unseen();
    } catch (error) {
      if (this.#state !== own) return;
      // Whoever walks stays where they are.
      this.#state = SETTLED;
      if (error instanceof BrokenWorld) broken(error);
      else console.error("gaia: could not change to the next world:", error);
    }
  }

  /** Whether somebody with such an eye, before whom the picture of the land stands still, would see a difference. */
  isSeenBy(camera: Camera): boolean {
    if (this.#state.is !== "waiting") return false;
    if (!isSame(this.#asked?.eye, camera.eye)) {
      const { painter } = this.#options;
      const isSeen = differs(painter.world, this.#state.next.world, camera);
      this.#asked = { eye: camera.eye, isSeen };
    }
    return this.#asked?.isSeen === true;
  }

  /** Goes on for so many milliseconds, where nobody sees the land. True when there is nothing left to do. */
  goOn(ms: number): boolean {
    const { painter, clock } = this.#options;
    if (this.#state.is === "waiting") {
      const { world, next, readied } = this.#state;
      const steps = painter.turnTo(next);
      this.#state = { is: "changing", world, readied, steps };
    }
    if (this.#state.is !== "changing") return true;
    const { steps, readied, world } = this.#state;
    const until = clock() + ms;
    while (steps.next().done !== true) {
      if (clock() >= until) return false;
    }
    this.#state = SETTLED;
    this.#shown = world.world;
    readied.settle();
    this.#options.shown(world.world);
    return true;
  }

  /** Nobody sees the window just now. All is done at once, and what stands near somebody comes back while that is so. */
  unseen(): void {
    const { painter, here } = this.#options;
    if (this.#state.is === "settled" || this.#state.is === "reading") return;
    this.goOn(Infinity);
    void painter.world.ready(here(), READYING);
  }

  /** Ends what was begun, however long it takes. It comes before the land is drawn. */
  finish(): void {
    if (this.#state.is === "changing") this.goOn(Infinity);
  }
}

type Standing = Pick<Next, "land" | "scene">;

/** The things that one land has and the other hasn't, or not just so, by their numbers there. */
function movedIn(own: Standing, other: Standing): ReadonlySet<number> {
  const known = new Map(other.land.things.map((thing) => [thing.id, thing]));
  const moved = own.land.things.flatMap((thing, number) => {
    const there = known.get(thing.id);
    return isSame(there, thing) ? [] : [number];
  });
  return new Set(moved);
}

/** Whether a camera sees anything in a land that has one of these names or numbers, or might see its shadow. */
function shows(
  { land, scene }: Standing,
  camera: Camera,
  names: ReadonlySet<string>,
  moved: ReadonlySet<number>,
): boolean {
  const [x, , z] = camera.eye.at;
  const isNear = [...moved].some((number) => {
    const at = land.things[number]?.stand.at;
    return at !== undefined && Math.hypot(at[0] - x, at[2] - z) < NEAR;
  });
  if (isNear) return true;
  const sight = new Lookout(scene).see(camera);
  return (
    sight.pieces.some(({ name }) => names.has(name)) ||
    sight.cells.some(({ i, j }) => names.has(`cell ${i},${j}`)) ||
    [sight.near, sight.far, sight.limbs]
      .flat()
      .some(
        ({ build, things, count }) =>
          names.has(build) ||
          Array.from({ length: count }, (_, i) => things[i] as number).some(
            (number) => moved.has(number),
          ),
      )
  );
}

function differs(was: Standing, next: Next, camera: Camera): boolean {
  // The colors of the countries and what is failing lie over all of the land.
  const isTinted =
    !isSame(was.land.dry, next.land.dry) ||
    !isSame(was.land.countries, next.land.countries);
  return (
    isTinted ||
    shows(was, camera, next.leaving, movedIn(was, next)) ||
    shows(next, camera, next.coming, movedIn(next, was))
  );
}
