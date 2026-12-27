// Runs builds one after another, and what is painted ahead of one. All of them use the
// same scratch, so the next one waits until the last has let go of it.

import type {
  BuiltWorld,
  FromBuilder,
  Overview,
  ToBuilder,
} from "./protocol.ts";
import { NoRoom } from "./limits.ts";
import { codeOf } from "./processes.ts";
import { Watched } from "./watched.ts";

type Order = Extract<ToBuilder, { type: "build" }>;
type Tell = (message: FromBuilder) => void;
/** Makes what is ordered, and rejects when it can't or when the signal stops it. */
type Make = (
  order: Order,
  signal: AbortSignal,
  telling: {
    readonly progress: (done: number, total: number) => void;
    readonly laid: (land: Overview) => void;
    readonly watched: Watched;
  },
) => Promise<BuiltWorld>;

export class Builds {
  readonly #make: Make;
  /** What was ordered last: what stops it, and when it has ended. */
  #last: {
    readonly id: number;
    readonly stop: AbortController;
    readonly ended: Promise<void>;
    readonly watched?: Watched;
  };

  /** `ready` is what the first build has to wait for. */
  constructor(make: Make, ready: Promise<void>) {
    this.#make = make;
    this.#last = { id: -1, stop: new AbortController(), ended: ready };
  }

  /** Stops the last build and begins this one after it. */
  start(order: Order, tell: Tell): void {
    const before = this.#last;
    before.stop.abort();
    const stop = new AbortController();
    const { id } = order;
    const watched = new Watched((thing) => tell({ type: "thing", id, thing }));
    const run = async (): Promise<void> => {
      tell(await this.#made(before.ended, order, stop.signal, tell, watched));
    };
    this.#last = { id, stop, ended: run(), watched };
  }

  /** Does some work that makes the next build shorter, and that the next build stops. */
  ahead(id: number, work: (signal: AbortSignal) => Promise<void>): void {
    const before = this.#last;
    before.stop.abort();
    const stop = new AbortController();
    const run = async (): Promise<void> => {
      try {
        await before.ended;
        await work(stop.signal);
      } catch (error) {
        // The build does the same work once more, and says what is wrong with it.
        if (!stop.signal.aborted) {
          console.error("gaia: could not work ahead of a build:", error);
        }
      }
    };
    this.#last = { id, stop, ended: run() };
  }

  watch(id: number, things: readonly string[]): void {
    if (this.#last.id === id) this.#last.watched?.want(things);
  }

  cancel(id: number): void {
    if (this.#last.id === id) this.#last.stop.abort();
  }

  /** Gives the message that ends a build. */
  async #made(
    before: Promise<void>,
    order: Order,
    signal: AbortSignal,
    tell: Tell,
    watched: Watched,
  ): Promise<FromBuilder> {
    const { id } = order;
    try {
      await before;
      const world = await this.#make(order, signal, {
        progress: (done, total) => tell({ type: "progress", id, done, total }),
        laid: (land) => tell({ type: "laid", id, land }),
        watched,
      });
      return { type: "built", id, world };
    } catch (error) {
      if (signal.aborted) return { type: "cancelled", id };
      const isFull = error instanceof NoRoom || codeOf(error) === "ENOSPC";
      const { message } = error as Error;
      return { type: "failed", id, message, ...(isFull && { why: "room" }) };
    }
  }
}
