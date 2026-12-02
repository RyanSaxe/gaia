// Bakes worlds off the main thread, so drawing never waits on a bake. A few
// workers compose bands of lattice rows, each taken by whichever worker is
// free, then one finishes the bake while the others compute each sample's
// ground owner. The page gets the world's plan and placements, never its whole
// land (`land.ts`). Each bake's workers end with it, because an idle worker
// keeps some 50 MB of a bake's leftovers until it happens to collect, and a
// phone cannot spare that.

import {
  type ComposedRows,
  GROUND_VITALITY,
  type Ownership,
  type ReliefReport,
  type WorldSpec,
  frameOf,
  ownershipGrid,
} from "@gaia/terrain";
import type { BakeJob, BakeReply } from "./bake-worker.ts";
import type { LandSource } from "./land-chunks.ts";
import { type Placed, type PlaceRequest, groundSites } from "./place.ts";
import BakeWorker from "./bake-worker.ts?worker";

export interface Baked {
  /** The source the land workers bake the land around the person from. The whole world's land stays on the bake's thread. */
  readonly land: LandSource;
  /** The relief over the walkable square, and the wild land's base height, which only the whole world can measure. */
  readonly report: ReliefReport;
  readonly wildBase: number;
  readonly placed: Placed;
  /**
   * The bake's finishing thread, which still has the whole placed world. The
   * page's land adopts it to cut its first chunks at once, and ends it when
   * it no longer needs it.
   */
  readonly whole: Worker;
  /** The ground owner of every part of the land (`ownershipOf`). */
  readonly ownership: Ownership;
}

export interface ComposedBake {
  /** Finishes the bake and places `toPlace` onto the composed rows. Always cleans up extra workers. */
  finish(toPlace: PlaceRequest): Promise<Baked>;
  /** Ends the bake early and terminates its workers if it will no longer be finished. */
  cancel(): void;
}

export interface Baker {
  /** Composes the terrain rows on workers right away so `finish` can run once builds are ready. */
  compose(world: WorldSpec): ComposedBake;
  /** Bakes a world on the workers and places its things on it. Bakes run one after another in request order. */
  bake(world: WorldSpec, toPlace: PlaceRequest): Promise<Baked>;
}

/** Rows per band: small enough to spread over every worker, large enough that messages stay few. */
const BAND = 96;

export function createBaker(
  threads = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 2)),
): Baker {
  const waiting = new Map<
    number,
    { worker: Worker; resolve: (reply: BakeReply) => void }
  >();
  const detach = new WeakMap<Worker, () => void>();
  const onMessage = (e: MessageEvent<BakeReply>): void => {
    const job = waiting.get(e.data.id);
    waiting.delete(e.data.id);
    job?.resolve(e.data);
  };
  let nextId = 0;
  const spawn = (): Worker[] =>
    Array.from({ length: threads }, () => {
      const w = new BakeWorker();
      // A thread that dies, such as from running out of memory, fails its jobs, so the bake fails rather than waiting forever.
      const onError = (e: ErrorEvent): void => {
        e.preventDefault();
        for (const [id, job] of waiting) {
          if (job.worker !== w) continue;
          waiting.delete(id);
          job.resolve({
            id,
            kind: "failed",
            message: `A bake thread stopped: ${e.message}`,
          });
        }
      };
      w.addEventListener("message", onMessage);
      w.addEventListener("error", onError);
      detach.set(w, () => {
        w.removeEventListener("message", onMessage);
        w.removeEventListener("error", onError);
      });
      return w;
    });
  // The first bake's workers start with the page, so that bake begins at once.
  let started: Worker[] | null = spawn();
  const ask = (
    worker: Worker,
    job: BakeJob,
    transfer: Transferable[] = [],
  ): Promise<BakeReply> =>
    new Promise((resolve) => {
      const id = nextId++;
      waiting.set(id, { worker, resolve });
      worker.postMessage({ ...job, id }, transfer);
    });

  /** Computes the land's ground owners in bands of rows over `on`, every worker but the finishing one when there are others. */
  async function own(
    world: WorldSpec,
    toPlace: PlaceRequest,
    on: readonly Worker[],
  ): Promise<Ownership> {
    const sites = groundSites(toPlace.code);
    const land = frameOf(world);
    const grid = ownershipGrid((land.n - 1) * land.spacing);
    const taps = GROUND_VITALITY.taps;
    const owners = new Uint16Array(grid.n * grid.n * taps);
    const shares = new Uint8Array(grid.n * grid.n * taps);
    const rows = Math.ceil(grid.n / on.length);
    await Promise.all(
      on.map(async (w, k) => {
        const k0 = Math.min(grid.n, k * rows);
        const k1 = Math.min(grid.n, k0 + rows);
        if (k1 <= k0) return;
        const reply = await ask(w, {
          kind: "own",
          sites,
          land: {
            size: world.size,
            ...(world.aspect === undefined ? {} : { aspect: world.aspect }),
          },
          grid,
          k0,
          k1,
        });
        if (reply.kind === "failed") throw new Error(reply.message);
        if (reply.kind !== "owned") return;
        owners.set(reply.owners, reply.k0 * grid.n * taps);
        shares.set(reply.shares, reply.k0 * grid.n * taps);
      }),
    );
    return { ...grid, owners, shares };
  }

  interface ComposedState {
    readonly workers: Worker[];
    readonly parts: ComposedRows[];
    readonly composedMs: number;
    readonly t0: number;
  }

  let queue: Promise<unknown> = Promise.resolve();

  async function composeBands(world: WorldSpec): Promise<ComposedState> {
    const workers = started ?? spawn();
    started = null;
    try {
      const { n } = frameOf(world);
      const bands: [number, number][] = [];
      for (let z = 0; z < n; z += BAND) bands.push([z, Math.min(n, z + BAND)]);
      const parts: ComposedRows[] = [];
      let next = 0;
      const t0 = performance.now();
      // Each worker takes the next band as soon as it finishes one.
      await Promise.all(
        workers.map(async (w) => {
          while (next < bands.length) {
            const [z0, z1] = bands[next++] as [number, number];
            const reply = await ask(w, { kind: "compose", world, z0, z1 });
            if (reply.kind === "failed") throw new Error(reply.message);
            if (reply.kind === "composed") parts.push(reply.rows);
          }
        }),
      );
      return {
        workers,
        parts,
        composedMs: Math.round(performance.now() - t0),
        t0,
      };
    } catch (error) {
      for (const w of workers) w.terminate();
      throw error;
    }
  }

  async function finishComposed(
    state: ComposedState,
    world: WorldSpec,
    toPlace: PlaceRequest,
  ): Promise<Baked> {
    const { workers, parts, composedMs, t0 } = state;
    let kept: Worker | null = null;
    try {
      const moved = parts.flatMap((p) => [
        p.raw.buffer,
        p.region.buffer,
        p.coverRegions.buffer,
        p.coverShares.buffer,
      ]);
      const finisher = workers[0] as Worker;
      const [reply, ownership] = await Promise.all([
        ask(finisher, { kind: "finish", world, parts, toPlace }, moved),
        own(world, toPlace, workers.length > 1 ? workers.slice(1) : [finisher]),
      ]);
      if (reply.kind !== "finished") {
        throw new Error(
          reply.kind === "failed"
            ? reply.message
            : "The bake finished without a terrain.",
        );
      }
      kept = finisher;
      // From here on, the page's land handles the finishing thread's messages.
      detach.get(kept)?.();
      return {
        land: reply.land,
        report: reply.report,
        wildBase: reply.wildBase,
        placed: {
          ...reply.placed,
          took: {
            compose: composedMs,
            ...reply.placed.took,
            finished: Math.round(performance.now() - t0),
          },
        },
        whole: finisher,
        ownership,
      };
    } finally {
      for (const w of workers) if (w !== kept) w.terminate();
    }
  }

  const compose = (world: WorldSpec): ComposedBake => {
    let releaseQueue!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseQueue = resolve;
    });
    const prev = queue;
    queue = gate;
    const composed = prev.then(() => composeBands(world));
    let settled = false;
    const close = (): void => {
      if (settled) return;
      settled = true;
      releaseQueue();
    };
    return {
      async finish(toPlace): Promise<Baked> {
        try {
          const state = await composed;
          return await finishComposed(state, world, toPlace);
        } finally {
          close();
        }
      },
      cancel(): void {
        void composed
          .then((state) => {
            for (const w of state.workers) w.terminate();
          })
          .catch(() => undefined)
          .finally(close);
      },
    };
  };

  return {
    compose,
    bake(world, toPlace): Promise<Baked> {
      return compose(world).finish(toPlace);
    },
  };
}
