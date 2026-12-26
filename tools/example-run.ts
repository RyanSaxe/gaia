// Runs inside Electron for `example.ts`: starts the builder as the app has it, hands it
// the example over a port as the world service does, and keeps only the finished world.

import { EventEmitter } from "node:events";
import { mkdir, readdir, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { CATALOG, judgedSoFar } from "@gaia/plan";
import { skySeedOf } from "@gaia/sky";
import type {
  BuiltWorld,
  FromBuilder,
  ToBuilder,
} from "../app/builder/protocol.ts";
import { readExample } from "../app/example/read.ts";
import { worldsOf } from "../app/world-service/world-files.ts";

const [, , folder, dataDir, builder] = process.argv;
if (folder === undefined || dataDir === undefined || builder === undefined) {
  throw new Error("Usage: example-run FOLDER SCRATCH BUILDER");
}

/** So many times it says how far it is. */
const STEPS = 10;
let said = 0;
function progress(done: number, total: number): void {
  const step = Math.floor((STEPS * done) / total);
  if (step <= said) return;
  said = step;
  console.log(`example: ${Math.round((100 * step) / STEPS)}%`);
}

/** Has the builder make one world. */
function built(order: ToBuilder): Promise<BuiltWorld> {
  return new Promise((resolve, reject) => {
    const port = Object.assign(new EventEmitter(), {
      start: (): void => {},
      postMessage(told: FromBuilder): void {
        if (told.type === "progress") progress(told.done, told.total);
        if (told.type === "built") resolve(told.world);
        if (told.type === "failed") reject(new Error(told.message));
      },
    });
    parent.emit("message", { ports: [port] });
    port.emit("message", { data: order });
  });
}

const parent = new EventEmitter();
Object.assign(process, { parentPort: parent });
process.env.GAIA_DATA_DIR = dataDir;
await import(pathToFileURL(builder).href);

const { graph, says } = await readExample(folder);
const { open } = judgedSoFar({ graph, says, catalog: CATALOG });
if (open.length > 0) {
  // Someone who changes what is asked can't have Jev judge the example for it.
  console.warn(
    `example: ${open.length} requests were never answered, so the world is guessed there.`,
  );
}
const worlds = worldsOf(dataDir, graph.projectId);
const sky = skySeedOf(graph.projectId);
const { name } = await built({
  type: "build",
  id: 1,
  world: { sky, graph, says, isComplete: false },
  worlds,
});
const place = join(worldsOf(folder, graph.projectId), name);
await mkdir(dirname(place), { recursive: true });
await rename(join(worlds, name), place);
// The builder marks a world that is shown.
for (const file of await readdir(place)) {
  if (file.startsWith("shown.")) await rm(join(place, file));
}
process.exit();
