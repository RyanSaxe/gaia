// Shares jobs out among worker threads. A thread takes its next job when it has
// finished the last, so long and short jobs even out.

import { Worker } from "node:worker_threads";

/** What a pool's thread answers for each job. */
export type Answer<Result> =
  | { readonly result: Result }
  | { readonly error: string };

export interface PoolOptions {
  /** The thread's module. It answers every message, a job, with an `Answer`. */
  readonly module: URL;
  readonly threads: number;
  readonly signal: AbortSignal;
  /** Called after each finished job with how many are done. */
  readonly progress: (done: number) => void;
}

/**
 * Runs every job and returns the results in the order of the jobs. The first job
 * that fails ends the run, and so does the signal. No thread outlives the run.
 */
export async function runJobs<Result>(
  jobs: readonly unknown[],
  { module, threads, signal, progress }: PoolOptions,
): Promise<Result[]> {
  signal.throwIfAborted();
  const results = new Map<number, Result>();
  const waiting = [...jobs.entries()];
  const running: Worker[] = [];
  try {
    await new Promise<void>((resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason as Error));
      const work = (thread: Worker): void => {
        const next = waiting.shift();
        if (next === undefined) {
          if (results.size === jobs.length) resolve();
          return;
        }
        const [i, job] = next;
        thread.once("message", (answer: Answer<Result>) => {
          if ("error" in answer) {
            reject(new Error(answer.error));
            return;
          }
          results.set(i, answer.result);
          progress(results.size);
          work(thread);
        });
        // oxlint-disable-next-line unicorn/require-post-message-target-origin -- A worker thread's postMessage takes no target origin.
        thread.postMessage(job);
      };
      for (let n = 0; n < Math.min(threads, jobs.length); n++) {
        const thread = new Worker(module);
        running.push(thread);
        thread.once("error", reject);
        work(thread);
      }
    });
  } finally {
    await Promise.all(running.map((thread) => thread.terminate()));
  }
  return jobs.map((_, i) => results.get(i) as Result);
}
