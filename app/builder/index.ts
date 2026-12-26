// The builder, a utility process beside the world service. Main hands it a
// MessagePort to the service, which orders worlds over it (`protocol.ts`).

import { availableParallelism, getPriority, setPriority } from "node:os";
import type { MessagePortMain } from "electron";
import { buildWorld } from "./build.ts";
import type { FromBuilder, ToBuilder } from "./protocol.ts";

/** The niceness of the builder, so a person's other work goes first. */
const NICE = 10;
// A process may only make itself nicer, and Electron or whoever started the app may already have made it so.
if (getPriority() < NICE) setPriority(NICE);

/** Two cores stay free for the page and the rest of the computer. */
const THREADS = Math.max(1, availableParallelism() - 2);

/** The build that runs, and what stops it. */
let running: { readonly id: number; readonly stop: AbortController } | null =
  null;

async function build(
  order: Extract<ToBuilder, { type: "build" }>,
  tell: (message: FromBuilder) => void,
): Promise<void> {
  running?.stop.abort();
  const { id, plan, folder } = order;
  const stop = new AbortController();
  running = { id, stop };
  try {
    const world = await buildWorld(plan, {
      folder,
      module: new URL("./builder-thread.js", import.meta.url),
      threads: THREADS,
      signal: stop.signal,
      progress: (done, total) => tell({ type: "progress", id, done, total }),
    });
    tell({ type: "built", id, world });
  } catch (error) {
    tell(
      stop.signal.aborted
        ? { type: "cancelled", id }
        : { type: "failed", id, message: (error as Error).message },
    );
  } finally {
    if (running?.id === id) running = null;
  }
}

function serve(port: MessagePortMain): void {
  port.on("message", (event) => {
    const message = event.data as ToBuilder;
    if (message.type === "build") {
      void build(message, (answer) => port.postMessage(answer));
    } else if (running?.id === message.id) {
      running.stop.abort();
    }
  });
  port.start();
}

process.parentPort.on("message", (event) => {
  const [port] = event.ports;
  if (port !== undefined) serve(port);
});
