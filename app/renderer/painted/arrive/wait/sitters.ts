// Lets the large houses of a world sit for the painter as soon as each is built.

import type { WorldService } from "../../../service.ts";
import type { Laid } from "../../easel/first/laid.ts";
import type { PortraitsFor } from "../arrival.ts";
import type { FromSitter, ToSitter } from "./sitter.ts";
import SitterWorker from "./sitter.ts?worker";

/** Asks the builder for large things and shows how each looks. It ends with the signal. */
export const sittersOf =
  (
    service: Pick<WorldService, "on" | "send">,
    laid: Laid,
    signal: AbortSignal,
  ): PortraitsFor =>
  (things, view, show) => {
    if (signal.aborted) return;
    const worker = new SitterWorker();
    const send = (message: ToSitter, given: Transferable[] = []): void =>
      worker.postMessage(message, given);
    const stop = service.on((message) => {
      if (message.type !== "world.thing") return;
      const { thing } = message;
      send({ type: "thing", thing }, [thing.file.buffer as ArrayBuffer]);
    });
    const waiting = new Set(things);
    worker.addEventListener("message", ({ data }: MessageEvent<FromSitter>) => {
      waiting.delete(data.id);
      show(data.id, data.posed);
    });
    const end = (): void => {
      stop();
      worker.terminate();
    };
    // Without pictures he paints them like the small ones.
    worker.addEventListener("error", ({ message }) => {
      console.error(`gaia: no house can sit for the painter: ${message}`);
      end();
      for (const id of waiting) show(id);
    });
    signal.addEventListener("abort", end, { once: true });
    send({ type: "land", laid, view });
    service.send({ type: "world.watch", things });
  };
