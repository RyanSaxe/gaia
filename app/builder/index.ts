// The builder, a utility process beside the world service. Main hands it a
// MessagePort to the service, which orders worlds over it (`protocol.ts`).

import { availableParallelism, getPriority, setPriority } from "node:os";
import { join } from "node:path";
import type { MessagePortMain } from "electron";
import { buildWorld, findWorld, lastWorld, paintAhead, tidy } from "./build.ts";
import { Builds } from "./builds.ts";
import { hasteBy } from "./haste.ts";
import { codeVersion } from "./names.ts";
import type { BuiltWorld, Finding, ToBuilder } from "./protocol.ts";
import { clearLeftovers } from "./scratch.ts";
import { Shown } from "./uses.ts";

/** The niceness of the builder, so a person's other work goes first. */
const NICE = 10;
// A process may only make itself nicer, and Electron or whoever started the app may already have made it so.
if (getPriority() < NICE) setPriority(NICE);

/** Two cores stay free for the page and the rest of the computer, and more where threads ask for speed (`haste.ts`). A build takes fewer if its memory asks for it (`limits.ts`). */
const THREADS = Math.max(1, availableParallelism() - 2);
/** While a person walks. */
const FEW = Math.max(1, Math.floor(availableParallelism() / 4));

const dataDir = process.env.GAIA_DATA_DIR;
if (dataDir === undefined) {
  throw new Error("GAIA_DATA_DIR names no folder to build worlds in.");
}
const shown = new Shown();
const version = codeVersion(new URL(import.meta.url));
const module = new URL("./builder-thread.js", import.meta.url);
const haste = hasteBy(process.env.GAIA_HASTE);

const builds = new Builds(
  async ({ world, worlds, broken, inBackground }, signal, telling) => {
    const isAwaited = inBackground !== true;
    const asking = isAwaited ? await haste : undefined;
    const built = await buildWorld(world, {
      worlds,
      ...(broken !== undefined && { broken }),
      dataDir,
      version: await version,
      module,
      threads: asking?.threads ?? (isAwaited ? THREADS : FEW),
      ...(asking && { haste: asking.library }),
      signal,
      ...telling,
    });
    await use(join(worlds, built.name), inBackground);
    return built;
  },
  Promise.all([version, clearLeftovers(dataDir)]).then(() => {}),
);

const paintSky = ({ id, sky }: Extract<ToBuilder, { type: "sky" }>): void =>
  builds.ahead(id, async (signal) => {
    const threads = { module, threads: THREADS, signal };
    await paintAhead(sky, { dataDir, version: await version, ...threads });
  });

/** The page gets a world. In the background it shows another until it has taken this one over. */
async function use(folder: string, inBackground = false): Promise<void> {
  if (inBackground) await shown.add(folder);
  else await shown.only(folder);
  await tidy(dataDir as string, folder);
}

/** Gives a finished world to the page, if `look` finds one. */
async function found(
  look: () => Promise<BuiltWorld | undefined>,
  worlds: string,
  inBackground?: boolean,
): Promise<BuiltWorld | null> {
  try {
    const world = await look();
    if (world === undefined) return null;
    await use(join(worlds, world.name), inBackground);
    return world;
  } catch (error) {
    // The service goes on as if there were none.
    console.error("gaia: could not look for a finished world:", error);
    return null;
  }
}

const find = (finding: Finding): Promise<BuiltWorld | null> =>
  found(
    async () => findWorld(finding, await version),
    finding.worlds,
    finding.inBackground,
  );

type Last = Extract<ToBuilder, { type: "last" }>;
const last = ({ worlds, except }: Last): Promise<BuiltWorld | null> =>
  found(async () => lastWorld(worlds, await version, except), worlds);

async function show(folder: string): Promise<void> {
  try {
    await use(folder);
  } catch (error) {
    // It may be gone by now, and the page will notice.
    console.error(`gaia: could not mark ${folder} as shown:`, error);
  }
}

function serve(port: MessagePortMain): void {
  const answer = async (
    id: number,
    world: Promise<BuiltWorld | null>,
  ): Promise<void> =>
    port.postMessage({ type: "found", id, world: await world });
  port.on("message", (event) => {
    const message = event.data as ToBuilder;
    switch (message.type) {
      case "build":
        builds.start(message, (told) => port.postMessage(told));
        break;
      case "sky":
        paintSky(message);
        break;
      case "find":
        void answer(message.id, find(message));
        break;
      case "last":
        void answer(message.id, last(message));
        break;
      case "watch":
        builds.watch(message.id, message.things);
        break;
      case "cancel":
        builds.cancel(message.id);
        break;
      case "shown":
        void show(join(message.worlds, message.name));
        break;
    }
  });
  port.start();
}

process.parentPort.on("message", (event) => {
  const [port] = event.ports;
  if (port !== undefined) serve(port);
});
