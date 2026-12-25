// One worker thread of the builder. It makes one piece for each job.

import { parentPort } from "node:worker_threads";
import {
  type Body,
  type StoredBody,
  bodiesOf,
  brushes,
  storeBody,
} from "@gaia/sky";
import type { Answer } from "./pool.ts";

/** Paints one cloud body of a sky. */
export interface CloudJob {
  readonly sky: number;
  readonly body: string;
}

const of = brushes();
const skies = new Map<number, ReadonlyMap<string, Body>>();

function bodyFor({ sky, body: key }: CloudJob): Body {
  let bodies = skies.get(sky);
  if (bodies === undefined) {
    bodies = new Map(bodiesOf(sky).map((body) => [body.key, body]));
    skies.set(sky, bodies);
  }
  const body = bodies.get(key);
  if (body === undefined) {
    throw new Error(`The sky ${sky} has no cloud ${key}.`);
  }
  return body;
}

if (parentPort === null) {
  throw new Error("The builder's thread runs in a worker only.");
}
const port = parentPort;
port.on("message", (job: CloudJob) => {
  let answer: Answer<StoredBody>;
  try {
    answer = { result: storeBody(bodyFor(job), of) };
  } catch (error) {
    answer = { error: (error as Error).message };
  }
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- A worker thread's postMessage takes no target origin.
  port.postMessage(answer);
});
