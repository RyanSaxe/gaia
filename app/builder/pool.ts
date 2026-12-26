// Shares jobs out among worker threads. A thread takes its next job when it has
// finished the last, so long and short jobs even out. Results are taken in the
// order of the jobs, so what is made of them does not depend on who was faster.
// Only a job that stands apart is taken whenever it is done.

import { Worker } from "node:worker_threads";
import type { Crowd } from "./crowd.ts";

/** What a pool's thread answers for each job. */
export type Answer<Result> =
  | { readonly result: Result }
  | { readonly error: string };

/** A piece of work for a thread. */
export interface Job<Result = unknown> {
  /** Jobs further up the list whose results have to be taken before this one starts. */
  readonly after?: readonly Job[];
  /** What the thread is sent. It is asked for when the job starts, so it may hold what earlier jobs gave. */
  readonly order: () => unknown;
  readonly take: (result: Result) => void | Promise<void>;
  /** Its result is taken as soon as it is there, and nothing waits for it. For a long job whose place among the others makes no difference. */
  readonly isApart?: boolean;
  /** About how long it takes against others. 1 if left out. */
  readonly effort?: number;
}

/** So a list may hold jobs with different results. */
export const job = <Result>(own: Job<Result>): Job => own as Job;

export const effortOf = (jobs: readonly Job[]): number =>
  jobs.reduce((sum, { effort = 1 }) => sum + effort, 0);

export interface PoolOptions {
  /** The thread's module. It answers every message, an order, with an `Answer`. */
  readonly module: URL;
  /** What every thread is given when it starts (`workerData`). */
  readonly data?: unknown;
  readonly threads: number;
  /** Says how many of them may work, as it goes. Left out, all do. */
  readonly crowd?: Crowd;
  readonly signal: AbortSignal;
  /** Called whenever a thread has finished a job, with the effort of all that are finished. */
  readonly progress: (done: number) => void;
}

/** So many jobs a thread may start past the first one whose result is not taken yet. Their results have to be held. */
const AHEAD = 4;

class Run {
  readonly #jobs: readonly Job[];
  readonly #options: PoolOptions;
  /** Where the last job stands that each one waits for, or -1. */
  readonly #waits: readonly number[];
  readonly #open: number[];
  readonly #idle: Worker[] = [];
  readonly #results = new Map<number, unknown>();
  readonly #threads = new Set<Worker>();
  /** Those that were let go before the end. */
  readonly #leaving: Promise<unknown>[] = [];
  #taken = 0;
  /** How many jobs that stand apart are not taken yet. */
  #apart: number;
  #finished = 0;
  #isTaking = false;
  #taking = Promise.resolve();
  #isOver = false;
  #end: () => void = () => {};
  #fail: (reason: unknown) => void = () => {};

  constructor(jobs: readonly Job[], options: PoolOptions) {
    this.#jobs = jobs;
    this.#options = options;
    this.#open = [...jobs.keys()];
    this.#apart = jobs.filter(({ isApart }) => isApart).length;
    const places = new Map(jobs.map((own, i) => [own, i]));
    this.#waits = jobs.map(({ after = [] }) =>
      Math.max(-1, ...after.map((other) => places.get(other) ?? NaN)),
    );
    const isWrong = this.#waits.some((last, i) => !(last < i));
    if (isWrong) throw new Error("A job waits for one that comes after it.");
  }

  async done(): Promise<void> {
    const { threads, crowd, signal } = this.#options;
    const first = Math.min(crowd?.first ?? threads, this.#jobs.length);
    try {
      await new Promise<void>((resolve, reject) => {
        this.#end = resolve;
        this.#fail = reject;
        signal.addEventListener("abort", () => reject(signal.reason as Error));
        if (this.#jobs.length === 0) resolve();
        for (let n = 0; n < first; n++) this.#add();
        crowd?.begin();
        this.#share();
      });
    } finally {
      this.#isOver = true;
      crowd?.stop();
      const left = [...this.#threads].map((thread) => thread.terminate());
      await Promise.all([...left, ...this.#leaving]);
      await this.#taking;
    }
  }

  #add(): void {
    const { module, data } = this.#options;
    const thread = new Worker(module, { workerData: data });
    this.#threads.add(thread);
    this.#idle.push(thread);
    thread.once("error", this.#fail);
  }

  /** A thread has done its job. It waits for the next, unless there are too many. */
  #release(thread: Worker): void {
    const working = this.#threads.size;
    const may = this.#options.crowd?.after(working) ?? working;
    if (may < working) {
      this.#threads.delete(thread);
      this.#leaving.push(thread.terminate());
      return;
    }
    this.#idle.push(thread);
    if (may > working && this.#open.length > 0) this.#add();
  }

  /** The first job that nothing holds up. */
  #next(): number | undefined {
    const most = this.#taken + AHEAD * this.#threads.size;
    const at = this.#open.findIndex(
      (i) => i < most && (this.#waits[i] as number) < this.#taken,
    );
    return at < 0 ? undefined : this.#open.splice(at, 1)[0];
  }

  /** Gives every idle thread a job, as far as there are any. */
  #share(): void {
    try {
      this.#order();
    } catch (error) {
      this.#fail(error);
    }
  }

  #order(): void {
    while (this.#idle.length > 0) {
      const i = this.#next();
      if (i === undefined) return;
      const thread = this.#idle.pop() as Worker;
      thread.once("message", (answer: Answer<unknown>) => {
        if ("error" in answer) {
          this.#fail(new Error(answer.error));
          return;
        }
        const own = this.#jobs[i] as Job;
        if (own.isApart) void this.#takeApart(own, answer.result);
        else this.#results.set(i, answer.result);
        this.#finished += own.effort ?? 1;
        this.#options.progress(this.#finished);
        this.#release(thread);
        this.#share();
        if (!this.#isTaking) this.#taking = this.#take();
      });
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- A worker thread's postMessage takes no target origin.
      thread.postMessage((this.#jobs[i] as Job).order());
    }
  }

  /** Whether nobody has to wait any longer for the first job whose result is not taken. */
  #isNextDone(): boolean {
    const isApart = this.#jobs[this.#taken]?.isApart === true;
    return isApart || this.#results.has(this.#taken);
  }

  async #takeApart(own: Job, result: unknown): Promise<void> {
    try {
      await own.take(result);
      this.#apart--;
      this.#endIfDone();
    } catch (error) {
      this.#fail(error);
    }
  }

  #endIfDone(): void {
    if (this.#taken === this.#jobs.length && this.#apart === 0) this.#end();
  }

  /** Takes all results whose turn has come, unless the run is over. */
  async #take(): Promise<void> {
    this.#isTaking = true;
    try {
      while (!this.#isOver && this.#isNextDone()) {
        const i = this.#taken;
        const own = this.#jobs[i] as Job;
        if (!own.isApart) {
          const result = this.#results.get(i);
          this.#results.delete(i);
          await own.take(result);
        }
        this.#taken++;
        this.#share();
      }
      this.#endIfDone();
    } catch (error) {
      this.#fail(error);
    } finally {
      this.#isTaking = false;
    }
  }
}

/** Runs every job. The first that fails ends the run, and so does the signal. Afterward no thread is left and nothing more is taken. */
export async function runJobs(
  jobs: readonly Job[],
  options: PoolOptions,
): Promise<void> {
  options.signal.throwIfAborted();
  await new Run(jobs, options).done();
}
