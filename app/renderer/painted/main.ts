// The page of the painted world, behind `GAIA_WORLD=painted`. It asks the world
// service for the world, and loads its files once the builder has made them.
// Nothing is drawn yet: scripted checks read what has arrived from
// `window.__painted`, and the page says only why a world did not open. The code
// that stands in the world goes to a worker (`board/code`).

import type { Sky } from "@gaia/sky";
import type { PaintedWorld } from "../../world-service/protocol.ts";
import { worldService } from "../service.ts";
import { Library } from "./board/code/library.ts";
import CodeWorker from "./board/code/worker.ts?worker";
import type { Loaded } from "./load.ts";
import LoadWorker from "./load.ts?worker";

function loadSky(address: string): Promise<Sky> {
  const worker = new LoadWorker();
  return new Promise<Sky>((resolve, reject) => {
    worker.addEventListener("message", (event: MessageEvent<Loaded>) => {
      if ("error" in event.data) reject(new Error(event.data.error));
      else resolve(event.data.sky);
    });
    worker.addEventListener("error", (event) =>
      reject(new Error(event.message)),
    );
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- A worker's postMessage takes no target origin.
    worker.postMessage(address);
  }).finally(() => worker.terminate());
}

const code = new Library(new CodeWorker());

/** The share of the world's pieces that are made, from 0 to 1. */
let made = 0;

const built = new Promise<PaintedWorld>((resolve, reject) => {
  const service = worldService();
  if (service === null) {
    reject(new Error("The painted world opens in the app only."));
    return;
  }
  service.on((message) => {
    if (message.type === "world.building") made = message.done / message.total;
    if (message.type === "world.built") resolve(message.world);
    if (message.type === "world.code") code.bring(message.code);
    if (message.type === "world.codeless") code.bringNone(message.message);
    if (message.type === "world.start") {
      reject(
        new Error("No codebase is open. Choose one with File > Open Folder."),
      );
    }
    if (message.type === "world.failed") reject(new Error(message.message));
  });
  service.send({ type: "world.open" });
});
const sky = built.then(({ files }) => loadSky(files.sky));
sky.catch((error: Error) => {
  document.body.textContent = error.message;
});

declare global {
  interface Window {
    __painted: {
      readonly made: () => number;
      /** Resolves with the sky once the page holds it, and rejects when the world can't be built or loaded. */
      readonly sky: Promise<Sky>;
      readonly code: Library;
    };
  }
}
Reflect.set(window, "__painted", {
  made: (): number => made,
  sky,
  code,
} satisfies Window["__painted"]);
