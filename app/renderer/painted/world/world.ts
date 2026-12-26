// A built world as the page has it: loaded from its files, handed to those who draw it,
// and kept within a limit while the person walks.

import { type Camera, Scene } from "@gaia/draw";
import {
  CELL,
  type LandRecord,
  type WorldRecord,
} from "../../../builder/records.ts";
import type { Heights } from "./heights.ts";
import { clumpBytes, itemsOf } from "./items.ts";
import { Near, type Stretch } from "./near.ts";
import {
  BrokenWorld,
  type Opened,
  type OpeningOptions,
  opened,
} from "./opening.ts";
import type { Place } from "./sight.ts";

/** Bytes on the chip for all that comes and goes. What is seen from afar is always there and comes on top. */
export const NEAR_MOST = 800 * 2 ** 20;
/** Milliseconds between two looks at what is near. */
const EVERY = 100;
/** Meters from a goal at which somebody has arrived there. */
const ARRIVED = 50;

export interface WorldOptions extends Omit<OpeningOptions, "read"> {
  /** The addresses of the files, as the world service names them. */
  readonly files: readonly string[];
  /** Reads the records of a file, or of a stretch of it that is zipped by itself. */
  readonly read: (
    address: string,
    stretch?: Stretch,
  ) => Promise<readonly WorldRecord[]>;
  /** Is told once when a file can't be read any more while somebody walks, and once more if that is so after `mend`. All that was there stays. */
  readonly broken: (error: BrokenWorld) => void;
  /** Bytes for all that comes and goes. */
  readonly most?: number;
}

/** The addresses by the names of the files. A file may come in several parts. */
function partsOf(files: readonly string[]): ReadonlyMap<string, string[]> {
  const parts = new Map<string, string[]>();
  for (const address of files) {
    const file = address.slice(address.lastIndexOf("/") + 1);
    const name = file.slice(0, file.indexOf("."));
    const own = parts.get(name) ?? [];
    parts.set(name, own);
    own.push(address);
  }
  return parts;
}

/** The address of the file with a number, which its name says. */
const addressIn = (files: readonly string[], number: number): string =>
  files.find((address) => address.endsWith(`/close.${number}.bin`)) ??
  `close.${number}.bin`;

export class World {
  readonly land: LandRecord;
  readonly heights: Heights;
  /** Where everything is. A `Lookout` tells what can be seen of it. */
  readonly scene: Scene;
  readonly #near: Near;
  readonly #afar: number;
  readonly #options: WorldOptions;
  #isBroken = false;
  #isLeft = false;
  /** Who walks in it. Until somebody does, everything may change. */
  #camera: Camera | undefined;
  /** Where somebody is going to be. It is kept until they are there. */
  #goal: Place | undefined;
  /** The place that was asked for last. */
  #asked: Place | undefined;
  #looked = -Infinity;

  private constructor(
    { land, cells, facts, heights, drawers, bytes }: Opened,
    options: WorldOptions,
  ) {
    this.land = land;
    this.heights = heights;
    this.#afar = bytes;
    this.#options = options;
    this.scene = new Scene({
      ...facts.known,
      size: land.plan.size,
      cell: CELL,
      height: heights.at,
      things: land.things,
    });
    const { marks, clumps } = itemsOf(land, cells);
    const most = options.most ?? NEAR_MOST;
    drawers.makeRoom(Math.min(most, clumpBytes(clumps, land.plan.size)));
    const close = partsOf(options.files).get("close") ?? [];
    const { hold, release } = drawers;
    this.#near = new Near([...marks, ...clumps], {
      most,
      read: (stretch): Promise<WorldRecord> =>
        this.#read(addressIn(close, stretch.file), stretch),
      hold,
      release,
      lost: (name, error): void => this.#lost(name, error),
      clock: options.pace.clock,
    });
  }

  /** Loads all that has to be there before anybody sees the world. It throws a `BrokenWorld` when a file can't be read. */
  static async open(options: WorldOptions): Promise<World> {
    const parts = partsOf(options.files);
    const [first = [], land = []] = [parts.get("first"), parts.get("land")];
    return new World(await opened({ first, land }, options), options);
  }

  /** Bytes that the world takes on the chip. */
  get bytes(): number {
    return this.#afar + this.#near.bytes;
  }

  async #read(address: string, stretch: Stretch): Promise<WorldRecord> {
    try {
      const [record] = await this.#options.read(address, stretch);
      if (record === undefined) throw new Error("Nothing lies there.");
      return record;
    } catch (error) {
      throw new BrokenWorld(address, error);
    }
  }

  #lost(name: string, error: Error): void {
    if (!(error instanceof BrokenWorld)) {
      console.error(`gaia: lost ${name}: ${error.message}`);
    } else if (!this.#isBroken) {
      this.#isBroken = true;
      this.#options.broken(error);
    }
  }

  /** The files were made anew and lie where they were. What couldn't be read comes now, where nobody sees it change. */
  mend(): void {
    this.#isBroken = false;
    this.#near.mend();
  }

  /** Has near things come and go round whoever looks through `camera`, for about so many milliseconds. It is called before every picture. */
  follow(camera: Camera, ms: number): void {
    this.#camera = camera;
    const [x, , z] = camera.eye.at;
    const goal = this.#goal;
    if (goal && Math.hypot(x - goal.x, z - goal.z) < ARRIVED) {
      this.#goal = undefined;
    }
    this.#work(ms);
  }

  /** Ends all waiting and reading, and gives back what came with the person. The rest goes with those who draw. */
  leave(): void {
    this.#isLeft = true;
    this.#near.follow([]);
  }

  #work(ms: number): void {
    const now = this.#options.pace.clock();
    if (now - this.#looked >= EVERY) {
      this.#looked = now;
      this.#near.follow(this.#places, this.#camera);
    }
    this.#near.take(ms, this.#camera);
  }

  get #places(): readonly Place[] {
    const places: Place[] = this.#goal ? [this.#goal] : [];
    if (this.#camera) {
      const [x, , z] = this.#camera.eye.at;
      places.push({ x, z });
    }
    return places;
  }

  /** Nobody goes anywhere: what was asked for is given up. */
  stay(): void {
    this.#goal = undefined;
    this.#asked = undefined;
  }

  /** Waits until all is there that makes a difference to somebody at a place, and works on it for so many milliseconds at a time. It says false when another place was asked for meanwhile, or the world was left. */
  async ready(place: Place, ms: number): Promise<boolean> {
    this.#goal = place;
    this.#asked = place;
    this.#looked = -Infinity;
    this.#work(ms);
    while (this.#near.lacks(place, this.#camera)) {
      await this.#options.pace.rest();
      if (this.#isLeft || this.#asked !== place) return false;
      this.#work(ms);
    }
    return true;
  }
}
