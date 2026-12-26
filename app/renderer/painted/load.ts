// Fetches and unpacks files of a painted world away from the page's own thread, so
// that the page keeps drawing.

import { type Sky, readSky } from "@gaia/sky";
import type { WorldRecord } from "../../builder/records.ts";
import { recordsIn } from "../../builder/shelved.ts";
import type { Stretch } from "./world/near.ts";

export type Order =
  | { readonly sky: string }
  /** The records of a file, or of a stretch of it that is zipped by itself. */
  | { readonly records: string; readonly stretch?: Stretch };

export type Loaded =
  | { readonly sky: Sky }
  | { readonly records: readonly WorldRecord[] }
  | { readonly error: string };

const askingFor = ({ from, length }: Stretch): RequestInit => ({
  headers: { Range: `bytes=${from}-${from + length - 1}` },
});

async function unzipped(
  address: string,
  stretch?: Stretch,
): Promise<Uint8Array> {
  const answer = await fetch(address, stretch && askingFor(stretch));
  if (!answer.ok || answer.body === null) {
    throw new Error(`${address} answered with ${answer.status}.`);
  }
  const whole = answer.body.pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(whole).arrayBuffer());
}

async function loaded(order: Order): Promise<Loaded> {
  if ("sky" in order) return { sky: readSky(await unzipped(order.sky)) };
  const { records: address, stretch } = order;
  return { records: recordsIn(await unzipped(address, stretch)) };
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
