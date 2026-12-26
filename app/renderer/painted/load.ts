// Fetches and unpacks files of a painted world away from the page's own thread, so
// that the page keeps drawing.

import { type Sky, readSky } from "@gaia/sky";
import type { WorldRecord } from "../../builder/records.ts";
import { recordsIn } from "../../builder/shelved.ts";
import type { Stretch } from "./world/lying.ts";

export type Order =
  | { readonly sky: string }
  /** The records of a file, or of some stretches of it that are zipped by themselves, the first ones first. */
  | { readonly records: string; readonly stretches?: readonly Stretch[] };

export type Loaded =
  | { readonly sky: Sky }
  | { readonly records: readonly WorldRecord[] }
  | { readonly error: string };

async function fetched(address: string, how?: RequestInit): Promise<Blob> {
  const answer = await fetch(address, how);
  if (!answer.ok) {
    throw new Error(`${address} answered with ${answer.status}.`);
  }
  return answer.blob();
}

async function unzipped(zipped: Blob): Promise<Uint8Array> {
  const whole = zipped.stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(whole).arrayBuffer());
}

/** Reads some stretches of a file, with all that lies between the first and the last. */
async function cut(
  address: string,
  stretches: readonly Stretch[],
): Promise<readonly WorldRecord[]> {
  const from = Math.min(...stretches.map((own) => own.from));
  const to = Math.max(...stretches.map((own) => own.from + own.length));
  const headers = { Range: `bytes=${from}-${to - 1}` };
  const bytes = await fetched(address, { headers });
  const records: WorldRecord[] = [];
  for (const { from: start, length } of stretches) {
    const own = bytes.slice(start - from, start - from + length);
    records.push(...recordsIn(await unzipped(own)));
  }
  return records;
}

async function loaded(order: Order): Promise<Loaded> {
  if ("sky" in order) {
    return { sky: readSky(await unzipped(await fetched(order.sky))) };
  }
  const { records: address, stretches } = order;
  if (stretches) return { records: await cut(address, stretches) };
  return { records: recordsIn(await unzipped(await fetched(address))) };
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
