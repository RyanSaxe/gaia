// Loads the files of a painted world away from the page's own thread, so the
// page keeps drawing while they are fetched and unpacked.

import { type Sky, readSky } from "@gaia/sky";

export type Loaded = { readonly sky: Sky } | { readonly error: string };

async function skyAt(address: string): Promise<Sky> {
  const answer = await fetch(address);
  if (!answer.ok || answer.body === null) {
    throw new Error(`${address} answered with ${answer.status}.`);
  }
  const unzipped = answer.body.pipeThrough(new DecompressionStream("gzip"));
  return readSky(new Uint8Array(await new Response(unzipped).arrayBuffer()));
}

const tell = (loaded: Loaded, transfer: Transferable[] = []): void =>
  self.postMessage(loaded, { transfer });

self.addEventListener("message", (event: MessageEvent<string>) => {
  skyAt(event.data).then(
    (sky) =>
      tell(
        { sky },
        Object.values(sky.pictures).map((picture) => picture.buffer),
      ),
    (error: unknown) => tell({ error: (error as Error).message }),
  );
});
