// What is only drawn near by, and so comes and goes with the person: the marks of trees
// as they were painted, and finer clumps. Without it everything is still drawn, only
// coarser. So nothing here is ever waited for, and nothing changes while somebody looks
// at it.
//
// Each item is away, coming, here in the page's memory, or held on the graphics chip,
// and only this file moves it from one to the next. One that couldn't be read or held
// is lost, and nobody asks for it again until its world is mended.

import type { Camera } from "@gaia/draw";
import type { WorldRecord } from "../../../builder/records.ts";
import type { Lying } from "./lying.ts";
import { type Place, type Spot, isInSight, offFrom } from "./sight.ts";

export interface Item extends Lying {
  /** Where it stands. One without any place is only there for those that need it. */
  readonly places: readonly Spot[];
  /** Meters that it reaches round each place. */
  readonly wide: number;
  /** Meters up to which it makes a difference. */
  readonly until: number;
  /** The names of others that have to be held before it, and until it has gone. */
  readonly needs: readonly string[];
  /** Whether its marks lie in the shared clump picture, which has a limit of its own. */
  readonly isClump?: boolean;
}

export interface NearOptions {
  /** Bytes that all of it may take on the chip. */
  readonly most: number;
  /** Bytes that clumps alone may take on the chip, if less than `most`. */
  readonly mostClumps?: number;
  readonly read: (lying: Lying) => Promise<WorldRecord>;
  /** Puts a record on the chip, and says how many bytes it takes there. */
  readonly hold: (record: WorldRecord) => number;
  readonly release: (name: string) => void;
  /** Is told of whatever is lost. */
  readonly lost: (name: string, error: Error) => void;
  readonly clock: () => number;
}

interface Entry {
  readonly item: Item;
  readonly needs: Entry[];
  is: "away" | "coming" | "here" | "held" | "lost";
  isWanted: boolean;
  /** Meters to whoever is nearest. */
  off: number;
  /** Bytes on the chip. */
  bytes: number;
  /** How many that are held need it. */
  users: number;
}

/** Meters beyond where something makes a difference from which it is asked for. A person runs 9 meters in a second, so it has some seconds to come. */
export const AHEAD = 30;
/** Meters beyond that up to which it stays, so that nobody who walks to and fro has it read again and again. */
const KEPT = 30;
/** Records that are read at once, so that no thread that unpacks them has to wait. */
const AT_ONCE = 8;

/** Meters from a place to the nearest of an item's. */
export const nearestOf = ({ places }: Item, place: Place): number =>
  places.reduce((least, at) => Math.min(least, offFrom(at, place)), Infinity);

const byDistance = (a: Entry, b: Entry): number => a.off - b.off;
const bytesSum = (list: readonly Entry[]): number =>
  list.reduce((sum, { item }) => sum + item.bytes, 0);
const clumpBytesSum = (list: readonly Entry[]): number =>
  list.reduce((sum, { item }) => sum + (item.isClump ? item.bytes : 0), 0);

export class Near {
  readonly #options: NearOptions;
  /** Those that need others come before them. */
  readonly #entries: readonly Entry[];
  readonly #byName: ReadonlyMap<string, Entry>;
  /** How many are coming. */
  #coming = 0;
  /** Those that are here, with their records. */
  readonly #here = new Map<Entry, WorldRecord>();
  #bytes = 0;
  #clumpBytes = 0;

  constructor(items: readonly Item[], options: NearOptions) {
    this.#options = options;
    const sorted = items.toSorted((a, b) => b.needs.length - a.needs.length);
    this.#entries = sorted.map((item) => ({
      item,
      needs: [],
      is: "away",
      isWanted: false,
      off: Infinity,
      bytes: 0,
      users: 0,
    }));
    this.#byName = new Map(this.#entries.map((own) => [own.item.name, own]));
    for (const { item, needs } of this.#entries) {
      for (const name of item.needs) {
        const needed = this.#byName.get(name);
        if (!needed) throw new Error(`${item.name} needs ${name}.`);
        needs.push(needed);
      }
    }
  }

  /** Bytes on the chip. */
  get bytes(): number {
    return this.#bytes;
  }

  /** Hands over what lies on the chip to those of the next world, as far as it is the same there, and gives back the rest. From then on nothing here belongs to these any more. */
  handOver(next: Near, isSame: (name: string) => boolean): void {
    this.#here.clear();
    for (const entry of this.#entries) {
      const { item, is, bytes } = entry;
      entry.is = "lost";
      if (is !== "held") continue;
      const own = next.#byName.get(item.name);
      if (own && [item.name, ...own.item.needs].every(isSame)) {
        own.is = "held";
        own.bytes = bytes;
        next.#bytes += bytes;
        if (own.item.isClump) next.#clumpBytes += bytes;
        for (const needed of own.needs) needed.users++;
      } else {
        this.#options.release(item.name);
      }
    }
    this.#bytes = 0;
    this.#clumpBytes = 0;
  }

  /** Asks again for what was lost, as soon as it is needed. */
  mend(): void {
    for (const entry of this.#entries) {
      if (entry.is === "lost") entry.is = "away";
    }
  }

  /** Asks for what is needed round some places soon, and lets go of the rest, as far as `camera` doesn't see it. */
  follow(places: readonly Place[], camera?: Camera): void {
    this.#choose(places);
    for (const entry of this.#entries) {
      if (!entry.isWanted) this.#letGo(entry, camera);
    }
    this.#ask();
  }

  /** Finds every entry within reach of `places` and updates its distance. */
  #withinReach(places: readonly Place[]): Entry[] {
    const near: Entry[] = [];
    for (const entry of this.#entries) {
      const { item, is } = entry;
      entry.isWanted = false;
      entry.off = Infinity;
      for (const place of places) {
        entry.off = Math.min(entry.off, nearestOf(item, place));
      }
      const from = item.until + AHEAD;
      const to = is === "away" ? from : from + KEPT;
      if (entry.off < to && is !== "lost") near.push(entry);
    }
    return near;
  }

  /** Chooses the nearest, as long as there is room. What is farther off than one that doesn't fit is not chosen either. */
  #choose(places: readonly Place[]): void {
    let room = this.#options.most;
    let clumpRoom = this.#options.mostClumps ?? this.#options.most;
    let clumpsFull = false;
    for (const entry of this.#withinReach(places).toSorted(byDistance)) {
      const fresh = [entry, ...entry.needs].filter((own) => !own.isWanted);
      const add = bytesSum(fresh);
      if (room - add < 0) return;
      const addClumps = clumpBytesSum(fresh);
      if (addClumps > 0) {
        if (clumpsFull || clumpRoom - addClumps < 0) {
          clumpsFull = true;
          continue;
        }
        clumpRoom -= addClumps;
      }
      room -= add;
      for (const own of fresh) {
        own.isWanted = true;
        own.off = Math.min(own.off, entry.off);
      }
    }
  }

  #isSeen({ item }: Entry, camera: Camera | undefined): boolean {
    const { places, until, wide } = item;
    return camera !== undefined && isInSight(camera, places, until, wide);
  }

  #letGo(entry: Entry, camera: Camera | undefined): void {
    if (this.#here.delete(entry)) entry.is = "away";
    if (entry.is !== "held" || entry.users > 0) return;
    if (this.#isSeen(entry, camera)) return;
    this.#options.release(entry.item.name);
    this.#bytes -= entry.bytes;
    if (entry.item.isClump) this.#clumpBytes -= entry.bytes;
    entry.is = "away";
    for (const needed of entry.needs) needed.users--;
  }

  #ask(): void {
    const missing = this.#entries.filter(
      ({ is, isWanted }) => is === "away" && isWanted,
    );
    const free = AT_ONCE - this.#coming;
    for (const entry of missing.toSorted(byDistance).slice(0, free)) {
      void this.#read(entry);
    }
  }

  async #read(entry: Entry): Promise<void> {
    const { item } = entry;
    entry.is = "coming";
    this.#coming++;
    try {
      const record = await this.#options.read(item);
      entry.is = entry.isWanted ? "here" : "away";
      if (entry.isWanted) this.#here.set(entry, record);
    } catch (error) {
      entry.is = "lost";
      this.#options.lost(item.name, error as Error);
    }
    this.#coming--;
    this.#ask();
  }

  /** Puts what has come on the chip, the nearest first, for so many milliseconds but at least one. What `camera` would see change waits. */
  take(ms: number, camera?: Camera): void {
    if (this.#here.size === 0) return;
    const until = this.#options.clock() + ms;
    // One that others need is as near as they are, and has to come before them.
    const here = [...this.#here].toSorted(
      ([a], [b]) => byDistance(a, b) || a.needs.length - b.needs.length,
    );
    for (const [entry, record] of here) {
      if (!this.#canHold(entry, camera)) continue;
      this.#hold(entry, record);
      if (this.#options.clock() >= until) return;
    }
  }

  #canHold(entry: Entry, camera: Camera | undefined): boolean {
    const mostClumps = this.#options.mostClumps ?? this.#options.most;
    return (
      entry.needs.every(({ is }) => is === "held") &&
      this.#bytes + entry.item.bytes <= this.#options.most &&
      (!entry.item.isClump ||
        this.#clumpBytes + entry.item.bytes <= mostClumps) &&
      !this.#isSeen(entry, camera)
    );
  }

  #hold(entry: Entry, record: WorldRecord): void {
    const { item, needs } = entry;
    this.#here.delete(entry);
    try {
      entry.bytes = this.#options.hold(record);
    } catch (error) {
      entry.is = "lost";
      this.#options.lost(item.name, error as Error);
      return;
    }
    entry.is = "held";
    this.#bytes += entry.bytes;
    if (item.isClump) this.#clumpBytes += entry.bytes;
    for (const needed of needs) needed.users++;
  }

  /** Whether something is still to come that makes a difference to whoever stands at a place. What `camera` would see change doesn't count, because it has to wait. */
  lacks(place: Place, camera?: Camera): boolean {
    return this.#entries.some(
      (entry) =>
        entry.isWanted &&
        entry.is !== "held" &&
        entry.is !== "lost" &&
        !entry.needs.some(({ is }) => is === "lost") &&
        nearestOf(entry.item, place) <= entry.item.until &&
        !this.#isSeen(entry, camera),
    );
  }
}
