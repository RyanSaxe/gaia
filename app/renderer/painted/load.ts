// Fetches and unpacks files of a painted world away from the page's own thread, so
// that the page keeps drawing.

import { type Sky, readSky } from "@gaia/sky";
import type { WorldRecord } from "../../builder/records.ts";
import { recordsIn } from "../../builder/shelved.ts";
import { nameOfRecord } from "./world/names.ts";

export type Order =
  | { readonly sky: string }
  /** All records of a file, or only those with these names. */
  | { readonly records: string; readonly only?: ReadonlySet<string> };

export type Loaded =
  | { readonly sky: Sky }
  | { readonly records: readonly WorldRecord[] }
  | { readonly error: string };

async function unzipped(address: string): Promise<Uint8Array> {
  const answer = await fetch(address);
  if (!answer.ok || answer.body === null) {
    throw new Error(`${address} answered with ${answer.status}.`);
  }
  const whole = answer.body.pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(whole).arrayBuffer());
}

async function loaded(order: Order): Promise<Loaded> {
  if ("sky" in order) return { sky: readSky(await unzipped(order.sky)) };
  const { records: address, only } = order;
  const records = recordsIn(await unzipped(address));
  if (only === undefined) return { records };
  return { records: records.filter((own) => only.has(nameOfRecord(own))) };
}

/** The memory of all arrays in something, so that it is handed over and not copied. */
function memoryOf(
  value: unknown,
  found = new Set<ArrayBuffer>(),
): Set<ArrayBuffer> {
  if (typeof value !== "object" || value === null) return found;
  if (ArrayBuffer.isView(value)) found.add(value.buffer as ArrayBuffer);
  else for (const one of Object.values(value)) memoryOf(one, found);
  return found;
}

const tell = (answer: Loaded): void =>
  self.postMessage(answer, { transfer: [...memoryOf(answer)] });

self.addEventListener("message", (event: MessageEvent<Order>) => {
  loaded(event.data).then(tell, (error: unknown) =>
    tell({ error: (error as Error).message }),
  );
});
