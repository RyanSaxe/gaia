// Has files read by threads of their own, a few at once.

import type { Sky } from "@gaia/sky";
import type { WorldRecord } from "../../../builder/records.ts";
import type { Loaded, Order } from "../load.ts";
import type { Stretch } from "./lying.ts";

interface Asked {
  readonly order: Order;
  readonly resolve: (loaded: Loaded) => void;
  readonly reject: (error: Error) => void;
}

/** Threads at the most. Each unpacks up to 48 MB at a time. */
const THREADS = 4;

export class Reader {
  readonly #start: () => Worker;
  readonly #idle: Worker[] = [];
  readonly #all = new Set<Worker>();
  readonly #waiting: Asked[] = [];
  readonly #most: number;

  /** `start` starts a thread of `load.ts`. */
  constructor(start: () => Worker, cores: number) {
    this.#start = start;
    this.#most = Math.min(THREADS, Math.max(1, cores - 2));
  }

  async sky(address: string): Promise<Sky> {
    const loaded = await this.#ask({ sky: address });
    if ("sky" in loaded) return loaded.sky;
    throw new Error(`There is no sky in ${address}.`);
  }

  /** The records of a file, or of some stretches of it that are zipped by themselves. */
  async records(
    address: string,
    stretches?: readonly Stretch[],
  ): Promise<readonly WorldRecord[]> {
    const loaded = await this.#ask({
      records: address,
      ...(stretches && { stretches }),
    });
    if ("records" in loaded) return loaded.records;
    throw new Error(`There are no records in ${address}.`);
  }

  #ask(order: Order): Promise<Loaded> {
    return new Promise((resolve, reject) => {
      this.#waiting.push({ order, resolve, reject });
      this.#next();
    });
  }

  #next(): void {
    if (this.#waiting.length === 0) return;
    const worker = this.#idle.pop() ?? this.#fresh();
    if (worker === undefined) return;
    const { order, resolve, reject } = this.#waiting.shift() as Asked;
    const listening = new AbortController();
    const { signal } = listening;
    const done = (isUsable: boolean): void => {
      listening.abort();
      if (isUsable) this.#idle.push(worker);
      else this.#end(worker);
      this.#next();
    };
    worker.addEventListener(
      "message",
      ({ data }: MessageEvent<Loaded>) => {
        done(true);
        if ("error" in data) reject(new Error(data.error));
        else resolve(data);
      },
      { signal },
    );
    worker.addEventListener(
      "error",
      ({ message }) => {
        done(false);
        reject(new Error(message));
      },
      { signal },
    );
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- A worker's postMessage takes no target origin.
    worker.postMessage(order);
  }

  #fresh(): Worker | undefined {
    if (this.#all.size >= this.#most) return undefined;
    const worker = this.#start();
    this.#all.add(worker);
    return worker;
  }

  #end(worker: Worker): void {
    worker.terminate();
    this.#all.delete(worker);
  }

  /** Ends all threads. What is still asked for never comes. */
  drop(): void {
    this.#waiting.length = 0;
    this.#idle.length = 0;
    for (const worker of this.#all) this.#end(worker);
  }
}
