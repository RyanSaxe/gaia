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
import { Near } from "./near.ts";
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
  /** Reads the records of a file, or only those with these names. */
  readonly read: (
    address: string,
    only?: ReadonlySet<string>,
  ) => Promise<readonly WorldRecord[]>;
  /** Is told once when a file can't be read any more while somebody walks. All that was there stays. */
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
    const items = itemsOf(land, cells);
    const most = options.most ?? NEAR_MOST;
    drawers.makeRoom(Math.min(most, clumpBytes(items, land.plan.size)));
    const parts = partsOf(options.files);
    const { hold, release } = drawers;
    this.#near = new Near(items, {
      most,
      read: (file, names): Promise<readonly WorldRecord[]> =>
        this.#read(parts.get(file) ?? [], names),
      hold,
      release,
      lost: (names, error): void => this.#lost(names, error),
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

  async #read(
    addresses: readonly string[],
    names: ReadonlySet<string>,
  ): Promise<readonly WorldRecord[]> {
    const records: WorldRecord[] = [];
    for (const address of addresses) {
      try {
        records.push(...(await this.#options.read(address, names)));
      } catch (error) {
        throw new BrokenWorld(address, error);
      }
    }
    if (records.length < names.size) {
      throw new BrokenWorld(addresses.at(-1) ?? "", "Some of it is missing.");
    }
    return records;
  }

  #lost(names: readonly string[], error: Error): void {
    console.error(`gaia: lost ${names.join(", ")}: ${error.message}`);
    if (!(error instanceof BrokenWorld) || this.#isBroken) return;
    this.#isBroken = true;
    this.#options.broken(error);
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
