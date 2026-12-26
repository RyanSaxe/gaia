// Runs builds one after another. All of them use the same scratch, so the next
// one waits until the last has let go of it.

import type {
  BuiltWorld,
  FromBuilder,
  Overview,
  ToBuilder,
} from "./protocol.ts";

type Order = Extract<ToBuilder, { type: "build" }>;
type Tell = (message: FromBuilder) => void;
/** Makes what is ordered, and rejects when it can't or when the signal stops it. */
type Make = (
  order: Order,
  signal: AbortSignal,
  telling: {
    readonly progress: (done: number, total: number) => void;
    readonly laid: (land: Overview) => void;
  },
) => Promise<BuiltWorld>;

export class Builds {
  readonly #make: Make;
  /** The last build that was ordered: what stops it, and when it has ended. */
  #last: {
    readonly id: number;
    readonly stop: AbortController;
    readonly ended: Promise<void>;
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
    const run = async (): Promise<void> => {
      tell(await this.#made(before.ended, order, stop.signal, tell));
    };
    this.#last = { id: order.id, stop, ended: run() };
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
  ): Promise<FromBuilder> {
    const { id } = order;
    try {
      await before;
      const world = await this.#make(order, signal, {
        progress: (done, total) => tell({ type: "progress", id, done, total }),
        laid: (land) => tell({ type: "laid", id, land }),
      });
      return { type: "built", id, world };
    } catch (error) {
      return signal.aborted
        ? { type: "cancelled", id }
        : { type: "failed", id, message: (error as Error).message };
    }
  }
}
