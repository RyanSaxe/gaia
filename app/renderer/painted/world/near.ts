// What is only drawn near by, and so comes and goes with the person: the marks of trees
// as they were painted, and finer clumps. Without it everything is still drawn, only
// coarser. So nothing here is ever waited for, and nothing changes while somebody looks
// at it.
//
// Each item is away, coming, here in the page's memory, or held on the graphics chip,
// and only this file moves it from one to the next. One that couldn't be read or held
// is lost, and nobody asks for it again.

import type { Camera } from "@gaia/draw";
import type { WorldRecord } from "../../../builder/records.ts";
import { nameOfRecord } from "./names.ts";
import { type Place, type Spot, isInSight, offFrom } from "./sight.ts";

export interface Item {
  /** The name of its record (`names.ts`). */
  readonly name: string;
  /** The file it lies in. */
  readonly file: string;
  readonly bytes: number;
  /** Where it stands. One without any place is only there for those that need it. */
  readonly places: readonly Spot[];
  /** Meters that it reaches round each place. */
  readonly wide: number;
  /** Meters up to which it makes a difference. */
  readonly until: number;
  /** The names of others that have to be held before it, and until it has gone. */
  readonly needs: readonly string[];
}

export interface NearOptions {
  /** Bytes that all of it may take on the chip. */
  readonly most: number;
  /** Reads the records with these names from a file, all of them or none. */
  readonly read: (
    file: string,
    names: ReadonlySet<string>,
  ) => Promise<readonly WorldRecord[]>;
  /** Puts a record on the chip, and says how many bytes it takes there. */
  readonly hold: (record: WorldRecord) => number;
  readonly release: (name: string) => void;
  /** Is told of whatever is lost. */
  readonly lost: (names: readonly string[], error: Error) => void;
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
/** Files that are read at once. Each is unpacked whole, whatever is asked of it. */
const AT_ONCE = 4;

/** Meters from a place to the nearest of an item's. */
export const nearestOf = ({ places }: Item, place: Place): number =>
  places.reduce((least, at) => Math.min(least, offFrom(at, place)), Infinity);

const byDistance = (a: Entry, b: Entry): number => a.off - b.off;

export class Near {
  readonly #options: NearOptions;
  /** Those that need others come before them. */
  readonly #entries: readonly Entry[];
  readonly #byName: ReadonlyMap<string, Entry>;
  readonly #reading = new Set<string>();
  /** Those that are here, with their records. */
  readonly #here = new Map<Entry, WorldRecord>();
  #bytes = 0;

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

  /** Asks for what is needed round some places soon, and lets go of the rest, as far as `camera` doesn't see it. */
  follow(places: readonly Place[], camera?: Camera): void {
    this.#choose(places);
    for (const entry of this.#entries) {
      if (!entry.isWanted) this.#letGo(entry, camera);
    }
    this.#ask();
  }

  /** Chooses the nearest, as long as there is room. What is farther off than one that doesn't fit is not chosen either. */
  #choose(places: readonly Place[]): void {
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
    let room = this.#options.most;
    for (const entry of near.toSorted(byDistance)) {
      const fresh = [entry, ...entry.needs].filter((own) => !own.isWanted);
      room -= fresh.reduce((sum, { item }) => sum + item.bytes, 0);
      if (room < 0) return;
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
    entry.is = "away";
    for (const needed of entry.needs) needed.users--;
  }

  #ask(): void {
    const missing = this.#entries.filter(
      ({ is, isWanted }) => is === "away" && isWanted,
    );
    for (const { item, is } of missing.toSorted(byDistance)) {
      if (this.#reading.size >= AT_ONCE) return;
      // It may have been asked for together with a nearer one.
      if (is === "away" && !this.#reading.has(item.file)) {
        void this.#read(item.file);
      }
    }
  }

  /** What is worth taking from a file while it is unpacked: all that is wanted, and what is so near that it would stay. */
  #worthTaking(file: string): readonly Entry[] {
    return this.#entries.filter(
      ({ is, isWanted, item, off }) =>
        item.file === file &&
        is === "away" &&
        (isWanted || off < item.until + AHEAD + KEPT),
    );
  }

  async #read(file: string): Promise<void> {
    this.#reading.add(file);
    const entries = this.#worthTaking(file);
    for (const entry of entries) entry.is = "coming";
    const names = new Set(entries.map(({ item }) => item.name));
    try {
      for (const [name, record] of await this.#records(file, names)) {
        const entry = this.#byName.get(name) as Entry;
        entry.is = entry.isWanted ? "here" : "away";
        if (entry.isWanted) this.#here.set(entry, record);
      }
    } catch (error) {
      for (const entry of entries) entry.is = "lost";
      this.#options.lost([...names], error as Error);
    }
    this.#reading.delete(file);
    this.#ask();
  }

  async #records(
    file: string,
    names: ReadonlySet<string>,
  ): Promise<readonly (readonly [name: string, record: WorldRecord])[]> {
    const records = await this.#options.read(file, names);
    return records.map((record) => [nameOfRecord(record), record]);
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
    return (
      entry.needs.every(({ is }) => is === "held") &&
      this.#bytes + entry.item.bytes <= this.#options.most &&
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
      this.#options.lost([item.name], error as Error);
      return;
    }
    entry.is = "held";
    this.#bytes += entry.bytes;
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
