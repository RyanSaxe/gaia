// The page of the painted world, behind `GAIA_WORLD=painted`. It asks the world
// service for the world, and loads its files once the builder has made them.
// Nothing is drawn yet: scripted checks read what has arrived from
// `window.__painted`, and the page says only why a world did not open.

import type { Sky } from "@gaia/sky";
import type { PaintedWorld } from "../../world-service/protocol.ts";
import { worldService } from "../service.ts";
import LoadWorker from "./load.ts?worker";
import { Reader } from "./world/reader.ts";

const reader = new Reader(
  () => new LoadWorker(),
  navigator.hardwareConcurrency,
);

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
    if (message.type === "world.start") {
      reject(
        new Error("No codebase is open. Choose one with File > Open Folder."),
      );
    }
    if (message.type === "world.failed") reject(new Error(message.message));
  });
  service.send({ type: "world.open" });
});
const sky = built.then(({ files }) => reader.sky(files.sky));
sky.catch((error: Error) => {
  document.body.textContent = error.message;
});

declare global {
  interface Window {
    __painted: {
      readonly made: () => number;
      /** Resolves with the sky once the page holds it, and rejects when the world can't be built or loaded. */
      readonly sky: Promise<Sky>;
    };
  }
}
Reflect.set(window, "__painted", {
  made: (): number => made,
  sky,
} satisfies Window["__painted"]);
