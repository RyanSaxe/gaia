// A built world as the page has it: loaded from its files, handed to those who draw it,
// and kept within a limit while the person walks.

import type { Camera, Scene } from "@gaia/draw";
import type {
  LandRecord,
  NearRecord,
  PartsRecord,
  ThingRecord,
  WorldRecord,
  YardRecord,
} from "../../../builder/records.ts";
import type { Heights } from "./heights.ts";
import type { Shell } from "./known.ts";
import { clumpBytes, itemsOf } from "./items.ts";
import type { Lying } from "./lying.ts";
import { nameOf } from "./names.ts";
import { Near } from "./near.ts";
import { Next } from "./next.ts";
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

/** A single world item's complete geometry records, read on demand for a portrait study. */
export interface ItemRecords {
  readonly thing: ThingRecord;
  readonly near?: NearRecord["bags"];
  readonly yard?: YardRecord;
  readonly stand: LandRecord["things"][number]["stand"];
  readonly parts: PartsRecord;
}

export interface WorldOptions extends OpeningOptions {
  /** Is told once when a file can't be read any more while somebody walks, and once more if that is so after `mend`. All that was there stays. */
  readonly broken: (error: BrokenWorld) => void;
  /** Bytes for all that comes and goes. */
  readonly most?: number;
}

export class World {
  readonly land: LandRecord;
  readonly heights: Heights;
  /** Where everything is. A `Lookout` tells what can be seen of it. */
  readonly scene: Scene;
  readonly #near: Near;
  readonly #opened: Opened;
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

  private constructor(own: Opened, options: WorldOptions) {
    const { land, lie, gathered, scene, drawers } = own;
    const { heights, cells } = gathered;
    this.land = land;
    this.heights = heights;
    this.#opened = own;
    this.#options = options;
    this.scene = scene;
    const { marks, clumps } = itemsOf(land, cells, lie);
    const most = options.most ?? NEAR_MOST;
    const { clumpRoom } = drawers;
    const mostClumps =
      clumpRoom === undefined
        ? most
        : Math.min(most, Math.floor(clumpRoom * 0.9));
    drawers.makeRoom(Math.min(mostClumps, clumpBytes(clumps, land.plan.size)));
    const { hold, release } = drawers;
    this.#near = new Near([...marks, ...clumps], {
      most,
      mostClumps,
      read: (lying): Promise<WorldRecord> => this.#read(lying),
      hold,
      release,
      lost: (name, error): void => this.#lost(name, error),
      clock: options.pace.clock,
    });
  }

  /** Loads all that has to be there before anybody sees the world. It throws a `BrokenWorld` when a file can't be read. */
  static async open(options: WorldOptions): Promise<World> {
    return new World(await opened(options), options);
  }

  /** Bytes that the world takes on the chip. */
  get bytes(): number {
    return this.#opened.gathered.bytes + this.#near.bytes;
  }

  /** What is known of all that lies on the chip, but for what comes and goes. */
  get shells(): Iterable<Shell> {
    return this.#opened.gathered.shells;
  }

  /** Whether an entity has a standing thing in this world. */
  hasItem(id: string): boolean {
    return this.land.things.some((entry) => entry.id === id);
  }

  /** Reads the full geometry records of a single standing thing on demand. */
  async readItem(id: string): Promise<ItemRecords | undefined> {
    const entry = this.land.things.find((own) => own.id === id);
    if (entry === undefined) return undefined;
    const { lie, parts } = this.#opened;
    const thingLying = lie.find(nameOf.thing({ build: entry.build }));
    if (thingLying === undefined) return undefined;
    const nearLying = lie.find(nameOf.near({ build: entry.build }));
    const yardLying = lie.find(nameOf.yard({ id }));
    const [thing, near, yard] = await Promise.all([
      this.#read(thingLying),
      nearLying ? this.#read(nearLying) : undefined,
      yardLying ? this.#read(yardLying) : undefined,
    ]);
    if (thing.type !== "thing") return undefined;
    return {
      thing,
      ...(near?.type === "near" && { near: near.bags }),
      ...(yard?.type === "yard" && { yard }),
      stand: entry.stand,
      parts,
    };
  }

  /** Reads all that another world has and this one hasn't, while somebody goes on walking here. */
  next(files: readonly string[]): Promise<Next> {
    return Next.read(this.#opened, { ...this.#options, files });
  }

  /** Has another world lie on the chip in the place of this one, step by step. From the first step on nobody may draw this one or ask for any of it. */
  *turnTo(next: Next): Generator<void, World> {
    this.#isLeft = true;
    const own = yield* next.swap(this.#opened);
    const world = new World(own, { ...this.#options, files: next.files });
    this.#near.handOver(world.#near, (name) => next.isSame(name));
    return world;
  }

  async #read({ address, stretch }: Lying): Promise<WorldRecord> {
    try {
      const [record] = await this.#options.read(address, [stretch]);
      if (record === undefined) throw new Error("Nothing lies there.");
      return record;
    } catch (error) {
      throw new BrokenWorld(address, error);
    }
  }

  #lost(name: string, error: Error): void {
    // Files of a world that was left may be gone.
    if (this.#isLeft) return;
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
