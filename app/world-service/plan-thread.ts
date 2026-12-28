// A worker thread of the world service that lays out a world to find out what is
// still to be asked for it. That takes seconds for a large codebase, in which the
// service has to stay awake for its page.

import { parentPort, workerData } from "node:worker_threads";
import { type Asking, CATALOG, judgedSoFar, nextRound } from "@gaia/plan";

/** A project's code, optional Rust architectural brief, and where its land lay before. */
export type PlannedCode = Pick<Asking, "graph" | "memory" | "brief">;

export type PlanOrder =
  | ({ readonly want: "round" } & Pick<Asking, "says" | "without">)
  | ({ readonly want: "judged" } & Pick<Asking, "says">);

if (parentPort === null) {
  throw new Error("The plan's thread runs in a worker only.");
}
const port = parentPort;
const code = { ...(workerData as PlannedCode), catalog: CATALOG };
port.on("message", (order: PlanOrder) => {
  port.postMessage(
    order.want === "round"
      ? nextRound({ ...code, ...order })
      : judgedSoFar({ ...code, ...order }),
  );
});
