// Coordinates live gouache portraits of unique world items for the code board,
// caching finished studies per world edition and lighting bucket so revisiting
// a file or stepping back is instantaneous.

import { type StandingLamp, lampsAt } from "@gaia/draw";
import { COUNTRIES, type Country } from "@gaia/palettes";
import type { Blend, Stand } from "@gaia/pieces";
import type { ThingRecord } from "../../../../builder/records.ts";
import type { HourLight } from "../../easel/owner.ts";
import type { Painter } from "../../painter.ts";
import type { ItemRecords } from "../../world/world.ts";
import PortraitWorker from "./worker.ts?worker";
import type {
  FromPortraitWorker,
  HeightPatch,
  ToPortraitWorker,
} from "./worker.ts";

/** What `CodeBoard` needs to hang a unique live painting beside a file's code. */
export interface Portraits {
  /** Whether an entity has a standing thing in the world to paint. */
  has(id: string): boolean;
  /** Paints a live gouache study of that unique item, calling `onFrame` as strokes land. Returns a cancel function. */
  paint(
    id: string,
    onFrame: (picture: ImageBitmap, isDone: boolean) => void,
  ): () => void;
}

export interface StudioOrder {
  readonly painter: Painter;
  readonly hour: () => number;
  readonly light: () => HourLight;
  readonly isCalm: () => boolean;
}

/** Max finished studies cached in GPU memory at once. */
const CACHE_LIMIT = 32;
/** Local height-patch grid side for `Alone`'s hidden ground under a single item. */
const PATCH_GRID = 25;
/** Quantize hour to 15-minute buckets so studies stay fresh as daylight shifts. */
const hourBucket = (hour: number): number => Math.round(hour * 4);
const countryIndex = (country: string): number =>
  Math.max(0, COUNTRIES.indexOf(country as Country));

function sampleHeightPatch(
  floor: (x: number, z: number) => number,
  stand: Stand,
  radius: number,
): HeightPatch {
  const reach = Math.max(8, radius * stand.scale + 8);
  const span = reach * 2;
  const step = span / (PATCH_GRID - 1);
  const x0 = stand.at[0] - reach;
  const z0 = stand.at[2] - reach;
  const heights = new Float32Array(PATCH_GRID * PATCH_GRID);
  for (let j = 0; j < PATCH_GRID; j++) {
    const z = z0 + j * step;
    for (let i = 0; i < PATCH_GRID; i++) {
      heights[j * PATCH_GRID + i] = floor(x0 + i * step, z);
    }
  }
  return { x0, z0, step, size: PATCH_GRID, heights };
}

function worldLamps(painter: Painter): StandingLamp[] {
  const builds = new Map<string, Pick<ThingRecord, "lamps">>();
  for (const shell of painter.world.shells) {
    if (shell.type === "thing") builds.set(shell.build, shell);
  }
  return painter.world.land.things.flatMap(({ build, stand }) => {
    const own = builds.get(build);
    return own ? lampsAt(own.lamps, stand) : [];
  });
}

function paletteAt(painter: Painter, [x, , z]: Stand["at"]): Blend {
  const { a, b, weight } = painter.land.paletteMixAt(x, z);
  return [countryIndex(a), countryIndex(b), weight];
}

interface PendingJob {
  readonly key: string;
  readonly onFrame: (picture: ImageBitmap, isDone: boolean) => void;
  active: boolean;
}

export class CodePortraitStudio implements Portraits {
  readonly #order: StudioOrder;
  readonly #cache = new Map<string, ImageBitmap>();
  readonly #items = new Map<string, Promise<ItemRecords | undefined>>();
  readonly #jobs = new Map<number, PendingJob>();
  #worker: Worker | undefined;
  #worldRef: Painter["world"] | undefined;
  #edition = 0;
  #nextId = 0;

  constructor(order: StudioOrder) {
    this.#order = order;
  }

  /** Pre-warms `Alone` and `Sheet` shaders quietly in the worker once the world is open. */
  warm(): void {
    this.#syncWorld();
  }

  has(id: string): boolean {
    return this.#order.painter.world.hasItem(id);
  }

  paint(
    id: string,
    onFrame: (picture: ImageBitmap, isDone: boolean) => void,
  ): () => void {
    this.#syncWorld();
    const hour = this.#order.hour();
    const key = `${this.#edition}:${id}:${hourBucket(hour)}`;
    const cached = this.#cache.get(key);
    if (cached !== undefined) {
      // Refresh LRU order and paint synchronously.
      this.#cache.delete(key);
      this.#cache.set(key, cached);
      onFrame(cached, true);
      return () => {};
    }
    const jobId = ++this.#nextId;
    const job: PendingJob = { key, onFrame, active: true };
    this.#jobs.set(jobId, job);
    void this.#start(jobId, id, hour, job);
    return () => {
      job.active = false;
      this.#jobs.delete(jobId);
      this.#send({ type: "cancel", id: jobId });
    };
  }

  #syncWorld(): void {
    const { painter } = this.#order;
    if (this.#worldRef === painter.world && this.#worker !== undefined) return;
    this.#worldRef = painter.world;
    this.#edition++;
    this.#items.clear();
    for (const bitmap of this.#cache.values()) bitmap.close();
    this.#cache.clear();
    this.#ensureWorker();
    const { dry, countries, start } = painter.world.land;
    this.#send({
      type: "land",
      dry,
      countries,
      lamps: worldLamps(painter),
      air: paletteAt(painter, [start.x, 0, start.z]),
    });
  }

  #ensureWorker(): void {
    if (this.#worker !== undefined) return;
    const worker = new PortraitWorker();
    worker.addEventListener(
      "message",
      ({ data }: MessageEvent<FromPortraitWorker>) => this.#hear(data),
    );
    worker.addEventListener("error", ({ message }) => {
      console.error(`gaia: code portrait worker failed: ${message}`);
    });
    this.#worker = worker;
  }

  async #start(
    jobId: number,
    entityId: string,
    hour: number,
    job: PendingJob,
  ): Promise<void> {
    const item = await this.#itemOf(entityId);
    if (!job.active || item === undefined) {
      this.#jobs.delete(jobId);
      return;
    }
    const { painter, light, isCalm } = this.#order;
    const colors = item.stand.colors ?? paletteAt(painter, item.stand.at);
    const height = sampleHeightPatch(
      painter.floor,
      item.stand,
      item.thing.radius,
    );
    const { thing, parts, near, yard, stand } = item;
    this.#send({
      type: "paint",
      id: jobId,
      lone: {
        thing,
        parts,
        stand,
        ...(near !== undefined && { near }),
        ...(yard !== undefined && { yard }),
      },
      stand,
      height,
      colors,
      hour,
      tint: light(),
      calm: isCalm(),
    });
  }

  #itemOf(id: string): Promise<ItemRecords | undefined> {
    const had = this.#items.get(id);
    if (had !== undefined) return had;
    const loading = this.#order.painter.world
      .readItem(id)
      .catch((error: unknown) => {
        console.error(`gaia: portrait read failed for ${id}: ${String(error)}`);
        return undefined;
      });
    this.#items.set(id, loading);
    return loading;
  }

  #hear(message: FromPortraitWorker): void {
    const job = this.#jobs.get(message.id);
    if (message.type === "frame") {
      if (job === undefined || !job.active) {
        message.bitmap.close();
        return;
      }
      if (message.isDone) {
        this.#remember(job.key, message.bitmap);
        this.#jobs.delete(message.id);
      }
      job.onFrame(message.bitmap, message.isDone);
      if (!message.isDone) message.bitmap.close();
      return;
    }
    if (message.type === "failed") {
      console.error(`gaia: code portrait failed: ${message.reason}`);
    }
    this.#jobs.delete(message.id);
  }

  #remember(key: string, bitmap: ImageBitmap): void {
    const existing = this.#cache.get(key);
    if (existing !== undefined && existing !== bitmap) existing.close();
    this.#cache.set(key, bitmap);
    while (this.#cache.size > CACHE_LIMIT) {
      const oldest = this.#cache.keys().next().value;
      if (oldest === undefined) break;
      this.#cache.get(oldest)?.close();
      this.#cache.delete(oldest);
    }
  }

  /** Cancels active jobs, releases cached GPU bitmaps, and terminates the portrait worker. */
  drop(): void {
    for (const job of this.#jobs.values()) job.active = false;
    this.#jobs.clear();
    for (const bitmap of this.#cache.values()) bitmap.close();
    this.#cache.clear();
    this.#items.clear();
    this.#worldRef = undefined;
    this.#worker?.terminate();
    this.#worker = undefined;
  }

  #send(message: ToPortraitWorker): void {
    this.#worker?.postMessage(message);
  }
}
