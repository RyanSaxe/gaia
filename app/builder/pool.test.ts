import { describe, expect, it } from "vitest";
import { runJobs } from "./pool.ts";

/** A thread that answers a number with its double, after a longer time for a smaller one. It refuses a negative number and never answers 0. */
const module = new URL(
  `data:text/javascript,${encodeURIComponent(`
    import { parentPort } from "node:worker_threads";
    parentPort.on("message", (n) => {
      if (n < 0) parentPort.postMessage({ error: "too small: " + n });
      if (n > 0) setTimeout(() => parentPort.postMessage({ result: n * 2 }), 20 / n);
    });
  `)}`,
);

const run = (
  jobs: readonly number[],
  signal: AbortSignal,
  progress: (done: number) => void = () => {},
): Promise<number[]> =>
  runJobs<number>(jobs, { module, threads: 3, signal, progress });

describe("jobs shared out among threads", () => {
  it("come back in their own order, whichever ends first, and each is told", async () => {
    const told: number[] = [];
    const results = await run(
      [1, 2, 3, 4, 5],
      new AbortController().signal,
      (done) => told.push(done),
    );
    expect(results).toEqual([2, 4, 6, 8, 10]);
    expect(told).toEqual([1, 2, 3, 4, 5]);
  });

  it("end with the first that fails, and say why", async () => {
    await expect(run([1, -7, 0], new AbortController().signal)).rejects.toThrow(
      "too small: -7",
    );
  });

  it("end when they are stopped", async () => {
    const stop = new AbortController();
    const stopped = run([0, 1], stop.signal, () =>
      stop.abort(new Error("stopped")),
    );
    await expect(stopped).rejects.toThrow("stopped");
  });
});
