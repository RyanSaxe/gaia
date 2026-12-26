import { setTimeout as sleep } from "node:timers/promises";
import { describe, expect, it } from "vitest";
import { Crowd, type Memory } from "./crowd.ts";
import { type Job, effortOf, job, runJobs } from "./pool.ts";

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
  jobs: readonly Job[],
  signal: AbortSignal,
  progress: (done: number) => void = () => {},
): Promise<void> => runJobs(jobs, { module, threads: 3, signal, progress });

/** Jobs that double these numbers, and the list their results go to. */
function doubling(numbers: readonly number[]): {
  readonly jobs: readonly Job[];
  readonly taken: number[];
} {
  const taken: number[] = [];
  const jobs = numbers.map((n) =>
    job<number>({
      order: () => n,
      take: (twice) => void taken.push(twice),
    }),
  );
  return { jobs, taken };
}

const never = (): AbortSignal => new AbortController().signal;

describe("jobs shared out among threads", () => {
  it("are taken in their own order, whichever ends first, and each is told", async () => {
    const { jobs, taken } = doubling([1, 2, 3, 4, 5]);
    const told: number[] = [];
    await run(jobs, never(), (done) => told.push(done));
    expect(taken).toEqual([2, 4, 6, 8, 10]);
    expect(told).toEqual([1, 2, 3, 4, 5]);
  });

  it("tell how much of the work is done, and not how many of them", async () => {
    const jobs = [1, 5, 2].map((effort) =>
      job<number>({ effort, order: () => effort, take: () => {} }),
    );
    const told: number[] = [];
    await run(jobs, never(), (done) => told.push(done));
    expect(told).toHaveLength(3);
    expect(told.at(-1)).toBe(effortOf(jobs));
    expect(told).toEqual(told.toSorted((a, b) => a - b));
  });

  it("may be made from what others gave", async () => {
    const { jobs, taken } = doubling([1, 2]);
    const sum = job<number>({
      after: jobs,
      order: () => taken.reduce((a, b) => a + b),
      take: (twice) => void taken.push(twice),
    });
    await run([...jobs, sum], never());
    expect(taken).toEqual([2, 4, 12]);
  });

  it("do not run far ahead of one that takes long", async () => {
    const started: number[] = [];
    const stop = new AbortController();
    const jobs = Array.from({ length: 100 }, (_, i) =>
      job({
        order: () => {
          started.push(i);
          return i;
        },
        take: () => {},
      }),
    );
    // The first job never ends.
    setTimeout(() => stop.abort(new Error("stopped")), 1000);
    await expect(run(jobs, stop.signal)).rejects.toThrow("stopped");
    expect(started.length).toBeGreaterThan(3);
    expect(started.length).toBeLessThan(50);
  });

  it("wait for none that stands apart, but the run does", async () => {
    const { jobs, taken } = doubling([9, 8, 7]);
    const apart = job<number>({
      isApart: true,
      order: () => 1,
      take: async (twice) => {
        // It lasts until all others are taken, and forever if they wait for it.
        while (taken.length < jobs.length) await sleep(1);
        taken.push(twice);
      },
    });
    await run([apart, ...jobs], never());
    expect(taken).toEqual([18, 16, 14, 2]);
  });

  it("are all done, in order, when threads come and go", async () => {
    let looks = 0;
    // Too much is held at first, and then hardly anything.
    const all = 2 ** 40;
    const crowd = new Crowd({
      offered: 5,
      look: (): Memory => ({
        held: looks++ < 3 ? all / 2 : 1,
        free: all,
        all,
      }),
    });
    const numbers = Array.from({ length: 200 }, (_, i) => (i % 7) + 1);
    const { jobs, taken } = doubling(numbers);
    const looking = setInterval(() => crowd.look(), 1);
    const options = { module, threads: 5, crowd, signal: never() };
    await runJobs(jobs, { ...options, progress: () => {} });
    clearInterval(looking);
    expect(taken).toEqual(numbers.map((n) => 2 * n));
    expect(looks).toBeGreaterThan(3);
  });

  it("end with the first that fails, and say why", async () => {
    const { jobs } = doubling([1, -7, 0]);
    await expect(run(jobs, never())).rejects.toThrow("too small: -7");
  });

  it("write nothing more once they are stopped in the middle of taking", async () => {
    const stop = new AbortController();
    const written: number[] = [];
    const jobs = [1, 1, 1, 1].map((n, i) =>
      job<number>({
        order: () => n,
        take: async () => {
          if (i === 0) {
            await sleep(100);
            stop.abort(new Error("stopped"));
          }
          await sleep(10);
          written.push(i);
        },
      }),
    );
    await expect(run(jobs, stop.signal)).rejects.toThrow("stopped");
    const atEnd = [...written];
    await sleep(100);
    expect(atEnd).toEqual([0]);
    expect(written).toEqual(atEnd);
  });

  it("fail when one of them cannot be ordered", async () => {
    const broken = job({
      order: () => {
        throw new Error("no order");
      },
      take: () => {},
    });
    const { jobs } = doubling([1]);
    await expect(
      run([...jobs, { ...broken, after: jobs }], never()),
    ).rejects.toThrow("no order");
  });

  it("end when they are stopped", async () => {
    const stop = new AbortController();
    const { jobs } = doubling([0, 1]);
    const stopped = run(jobs, stop.signal);
    stop.abort(new Error("stopped"));
    await expect(stopped).rejects.toThrow("stopped");
  });
});
