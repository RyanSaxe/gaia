// Finds out what is still to be asked for a painted world, in a thread of its own
// (`plan-thread.ts`).

import { Worker } from "node:worker_threads";
import type { Asked, Judged, Says } from "@gaia/plan";
import type { PlanOrder, PlannedCode } from "./plan-thread.ts";

/** Asks about one project (`Asking`). */
export interface Planner {
  nextRound(
    says: Says,
    without: ReadonlySet<string>,
  ): Promise<readonly Asked[]>;
  judgedSoFar(says: Says): Promise<Judged>;
  close(): void;
}

export function startPlanner(module: URL, code: PlannedCode): Planner {
  const thread = new Worker(module, { workerData: code });
  const ordered = <Answer>(order: PlanOrder): Promise<Answer> =>
    new Promise((resolve, reject) => {
      const done = (answer: Answer): void => {
        thread.off("error", reject);
        resolve(answer);
      };
      thread.once("message", done);
      thread.once("error", reject);
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- A worker thread's postMessage takes no target origin.
      thread.postMessage(order);
    });
  return {
    nextRound: (says, without) => ordered({ want: "round", says, without }),
    judgedSoFar: (says) => ordered({ want: "judged", says }),
    close: () => void thread.terminate(),
  };
}
