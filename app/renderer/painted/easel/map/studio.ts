// Where the map of a finished world is painted: a worker, since its steps take seconds.
// It is told of the land, says from where the picture for the map is to be taken, and
// gets that picture.

import { type LandPlan, type LandTables, landWith } from "@gaia/land";
import { sunAt } from "@gaia/sky";
import type { PictureStrip } from "../../picture.ts";
import { nearWater } from "./dryland.ts";
import type { Eye } from "./eye.ts";
import { remembered } from "./heights.ts";
import { type WrittenName, placeNames, writeNames } from "./names.ts";
import { type Scene, type Views, paintMap } from "./painting.ts";
import type { Pixels } from "./pixels.ts";
import type { Crown } from "./shade.ts";
import { HOUR, viewpoint } from "./viewpoint.ts";

/** How dry the land is, seen from above: `n` points a row over `span` meters round the middle, 0 green to 255 failed. */
interface DryMap {
  readonly n: number;
  readonly span: number;
  readonly data: Uint8Array;
}

/** What a map shows. */
export interface MapWorld {
  readonly plan: LandPlan;
  readonly tables: LandTables;
  readonly dry: DryMap;
  readonly crowns: readonly Crown[];
}

/** The size of a map in pixels. */
type Size = Pick<Pixels, "height" | "width">;

export type ToStudio =
  | { readonly type: "world"; readonly world: MapWorld; readonly size: Size }
  | { readonly type: "strip"; readonly strip: PictureStrip }
  /** All strips of both views are there. */
  | { readonly type: "paint" };

/** A map that is done, as a file. A bitmap would be lost with the worker that made it. */
export interface Painted {
  readonly file: Blob;
  readonly names: readonly WrittenName[];
}
export type FromStudio =
  /** There is none for a world without any building. */
  | { readonly type: "eye"; readonly eye: Eye | undefined }
  | { readonly type: "painted"; readonly painted: Painted }
  | { readonly type: "failed"; readonly reason: string };

/** How well the file keeps the painting, 0 to 1. */
const QUALITY = 0.86;

/** The point nearest to a place says how dry it is. Past the map all is green. */
const drynessIn =
  ({ n, span, data }: DryMap): Scene["dryness"] =>
  (x, z) => {
    const [i, j] = [x, z].map((v) => Math.floor((v / span + 0.5) * n)) as [
      number,
      number,
    ];
    if (Math.min(i, j) < 0 || Math.max(i, j) >= n) return 0;
    return (data[j * n + i] as number) / 255;
  };

/** The scene of a map. The land's coarse heights do, since one sees it from hundreds of meters away. */
function sceneOf(
  { plan, tables, dry, crowns }: MapWorld,
  form: number,
): Scene | undefined {
  const height = remembered(landWith(plan, tables).rough, plan.size);
  const eye = viewpoint(plan, height, form);
  return (
    eye && {
      eye,
      placed: plan.placed,
      crowns,
      sun: sunAt(HOUR),
      height,
      dryness: drynessIn(dry),
      isWet: nearWater(plan.ground),
    }
  );
}

/** Lays pixels on a canvas and writes the names over them. */
async function finished(
  { width, height, data }: Pixels,
  names: readonly WrittenName[],
): Promise<Painted> {
  const canvas = new OffscreenCanvas(width, height);
  const c = canvas.getContext("2d") as OffscreenCanvasRenderingContext2D;
  const pixels = data as Uint8ClampedArray<ArrayBuffer>;
  c.putImageData(new ImageData(pixels, width, height), 0, 0);
  writeNames(c, names);
  const file = await canvas.convertToBlob({
    type: "image/webp",
    quality: QUALITY,
  });
  return { file, names };
}

/** Paints one map. */
class Studio {
  readonly #world: MapWorld;
  readonly #scene: Scene | undefined;
  readonly #views: Views;

  constructor(world: MapWorld, { width, height }: Size) {
    this.#world = world;
    this.#scene = sceneOf(world, width / height);
    const empty = (): Pixels => ({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
    });
    this.#views = { full: empty(), bare: empty() };
  }

  get eye(): Eye | undefined {
    return this.#scene?.eye;
  }
  take({ isBare, top, width, data }: PictureStrip): void {
    const { full, bare } = this.#views;
    (isBare ? bare : full).data.set(data, top * width * 4);
  }
  async paint(): Promise<Painted> {
    if (this.#scene === undefined) {
      throw new Error("There is nothing to paint.");
    }
    const { height, eye } = this.#scene;
    const { full } = this.#views;
    paintMap(this.#views, this.#scene);
    return finished(full, placeNames(this.#world.plan, height, eye, full));
  }
}

/** The end of the channel in the worker. */
interface Port {
  postMessage(message: FromStudio): void;
  addEventListener(
    type: "message",
    listener: (event: { readonly data: ToStudio }) => void,
  ): void;
}

export function serveStudio(port: Port): void {
  let studio: Studio | undefined;
  const hear = async (message: ToStudio): Promise<FromStudio | undefined> => {
    if (message.type === "world") {
      studio = new Studio(message.world, message.size);
      return { type: "eye", eye: studio.eye };
    }
    if (studio === undefined) throw new Error("No map was begun.");
    if (message.type === "paint") {
      return { type: "painted", painted: await studio.paint() };
    }
    studio.take(message.strip);
    return undefined;
  };
  port.addEventListener("message", ({ data }) => {
    hear(data).then(
      (answer) => {
        if (answer !== undefined) port.postMessage(answer);
      },
      ({ message }: Error) =>
        port.postMessage({ type: "failed", reason: message }),
    );
  });
}
