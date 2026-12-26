// The builder, a utility process beside the world service. Main hands it a
// MessagePort to the service, which orders worlds over it (`protocol.ts`).

import { availableParallelism, getPriority, setPriority } from "node:os";
import type { MessagePortMain } from "electron";
import { buildWorld } from "./build.ts";
import { Builds } from "./builds.ts";
import { codeVersion } from "./names.ts";
import type { ToBuilder } from "./protocol.ts";
import { clearLeftovers } from "./scratch.ts";

/** The niceness of the builder, so a person's other work goes first. */
const NICE = 10;
// A process may only make itself nicer, and Electron or whoever started the app may already have made it so.
if (getPriority() < NICE) setPriority(NICE);

/** Two cores stay free for the page and the rest of the computer. A build takes fewer if its memory asks for it (`limits.ts`). */
const THREADS = Math.max(1, availableParallelism() - 2);

const dataDir = process.env.GAIA_DATA_DIR;
if (dataDir === undefined) {
  throw new Error("GAIA_DATA_DIR names no folder to build worlds in.");
}
const version = codeVersion(new URL(import.meta.url));

const builds = new Builds(
  async ({ world, folder }, signal, telling) =>
    buildWorld(world, {
      folder,
      dataDir,
      version: await version,
      module: new URL("./builder-thread.js", import.meta.url),
      threads: THREADS,
      signal,
      ...telling,
    }),
  Promise.all([version, clearLeftovers(dataDir)]).then(() => {}),
);

function serve(port: MessagePortMain): void {
  port.on("message", (event) => {
    const message = event.data as ToBuilder;
    if (message.type === "cancel") builds.cancel(message.id);
    else builds.start(message, (answer) => port.postMessage(answer));
  });
  port.start();
}

process.parentPort.on("message", (event) => {
  const [port] = event.ports;
  if (port !== undefined) serve(port);
});
