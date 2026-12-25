// One thread of several that ask for the same squares at the same moment. It tells
// what it read of each, right after it was first given it.

import { type LandPlan, type Measured, landOf } from "@gaia/land";
import { parentPort, workerData } from "node:worker_threads";
import { type Square, readOf } from "./reading.ts";

interface Asked {
  readonly plan: LandPlan;
  readonly held: Measured;
  readonly squares: readonly Square[];
  /** How many threads are still on their way to the start. */
  readonly waiting: Int32Array;
}

const { plan, held, squares, waiting } = workerData as Asked;
const land = landOf(plan, held);
if (Atomics.sub(waiting, 0, 1) === 1) Atomics.notify(waiting, 0);
for (;;) {
  const left = Atomics.load(waiting, 0);
  if (left === 0) break;
  Atomics.wait(waiting, 0, left);
}
// oxlint-disable-next-line unicorn/require-post-message-target-origin -- A worker thread's postMessage takes no target origin.
parentPort?.postMessage(squares.map((square) => readOf(land, square)));
