// A worker that lays out the bundled showcase snapshot (`laySnapshot`), so
// the page keeps drawing the wait screen meanwhile. It posts the divided land
// outlines first so the sheet starts drawing borders and washes while the full
// layout runs.

import { outlinesOf } from "@gaia/terrain";
import { type CodeWorld, landOf } from "@gaia/world";
import type { Opening } from "../../world-service/protocol.ts";
import { laySnapshot } from "./snapshot.ts";
import {
  type Snapshot,
  snapshotFacts,
  snapshotGraphOf,
} from "./snapshot-facts.ts";

export type LayoutRequest = { readonly why: string; readonly of: Snapshot };
export type LayoutReply =
  | { readonly land: Extract<Opening, { readonly stage: "land" }> }
  | { readonly world: CodeWorld; readonly summary: string }
  | { readonly failed: string };

interface WorkerScope {
  addEventListener(
    type: "message",
    listener: (e: MessageEvent<LayoutRequest>) => void,
  ): void;
  postMessage(message: LayoutReply, transfer?: Transferable[]): void;
}

const scope = globalThis as unknown as WorkerScope;
scope.addEventListener("message", (e): void => {
  try {
    const facts = snapshotFacts(e.data.of);
    const divided = landOf(facts, snapshotGraphOf(e.data.of));
    const outlines = outlinesOf(divided);
    scope.postMessage(
      {
        land: {
          stage: "land",
          name: facts.repository.name,
          size: divided.size,
          ...(divided.aspect === undefined ? {} : { aspect: divided.aspect }),
          areas: outlines.areas,
          patches: divided.patches,
          lots: [],
        },
      },
      [],
    );
  } catch {
    // Fall through to `laySnapshot`, which reports the layout failure cleanly.
  }
  laySnapshot(e.data.why, e.data.of).then(
    (laid) => scope.postMessage(laid, []),
    (error: unknown) =>
      scope.postMessage(
        {
          failed: error instanceof Error ? error.message : String(error),
        },
        [],
      ),
  );
});
