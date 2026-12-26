// Makes the first map ready, so that neither the page nor the painter stands still.

import type { Laid } from "../../easel/first/laid.ts";
import { type ReadyMap, landOf, readyMap } from "./ready.ts";

export interface ToMapper {
  readonly laid: Laid;
  /** The width of the canvas by its height. */
  readonly form: number;
}
/** Nothing for a world without any building. */
export type FromMapper = ReadyMap | null;

self.addEventListener("message", ({ data }: MessageEvent<ToMapper>) => {
  const map: FromMapper = readyMap(data.laid, data.form) ?? null;
  self.postMessage(map, { transfer: map === null ? [] : landOf(map) });
});
