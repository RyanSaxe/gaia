// The maps of a finished world. Each is painted once, in the form that fills the window
// best, and lies beside the world's files from then on.

import type { PictureOrder, PictureStrip } from "../../picture.ts";
import { MAPS, type MapForm } from "../furniture.ts";
import type { Eye } from "./eye.ts";
import type { WrittenName } from "./names.ts";
import type { PaintedMap } from "./page.ts";
import type { FromStudio, MapWorld, ToStudio } from "./studio.ts";
import { HOUR, airOver } from "./viewpoint.ts";

/** Pixels of a map from its top to its bottom. */
const HEIGHTS: Readonly<Record<MapForm, number>> = { wide: 1350, tall: 1338 };
/** The world is drawn so many times larger than its map, for crowns of many small dabs and not of a few wide ones. */
const FINE = 2;
/** Meters before the eye at which a picture begins. Nothing stands so near to one who looks from the air. */
const NEAR = 5;

type Studio = Pick<Worker, "addEventListener" | "postMessage" | "terminate">;

export interface MapsOptions {
  readonly world: MapWorld;
  readonly studio: () => Studio;
  /** Takes a picture of the finished world, strip by strip. The memory of a strip holds the next one after the call. */
  readonly take: (
    order: PictureOrder,
    each: (strip: PictureStrip) => void,
  ) => Promise<void>;
  /** A map is begun that wasn't kept. The order is that of its picture, which is taken next. */
  readonly begun: (order: PictureOrder, form: number) => void;
  /** The addresses of what was kept before, by its names. */
  readonly kept: Readonly<Record<string, string>>;
  readonly keep: (name: string, bytes: Uint8Array) => void;
  readonly hang: (map: PaintedMap) => void;
}

/** The smaller copy of the last map, which hangs on the wall of the start page: the most pixels along its longer side. */
const WALL = { long: 1600, quality: 0.86 } as const;

/** What is kept of a map beside its painting. */
interface Notes {
  readonly eye: Eye;
  readonly names: readonly WrittenName[];
}
const fileOf = (form: MapForm): string => `map${form}`;
const wallOf = (form: MapForm): string => `wall${form}`;
const notesOf = (form: MapForm): string => `map${form}names`;

function tell(studio: Studio, message: ToStudio): void {
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- A worker's postMessage takes no target origin.
  studio.postMessage(message);
}

/** Tells a studio something and waits for its answer. */
function asked<T extends "eye" | "painted">(
  studio: Studio,
  message: ToStudio,
  about: T,
): Promise<Extract<FromStudio, { type: T }>> {
  return new Promise((resolve, reject) => {
    const hear = ({ data }: MessageEvent<FromStudio>): void => {
      if (data.type === about) resolve(data as never);
      else if (data.type === "failed") reject(new Error(data.reason));
    };
    studio.addEventListener("message", hear, { once: true });
    studio.addEventListener(
      "error",
      (event) => reject(new Error(event.message)),
      { once: true },
    );
    tell(studio, message);
  });
}

/** A painting that is small enough stays as it is. */
async function smaller(painting: Blob): Promise<Blob> {
  const whole = await createImageBitmap(painting);
  const share = WALL.long / Math.max(whole.width, whole.height);
  if (share >= 1) {
    whole.close();
    return painting;
  }
  const picture = await createImageBitmap(whole, {
    resizeWidth: Math.round(whole.width * share),
    resizeHeight: Math.round(whole.height * share),
    resizeQuality: "high",
  });
  whole.close();
  const canvas = new OffscreenCanvas(picture.width, picture.height);
  canvas.getContext("bitmaprenderer")?.transferFromImageBitmap(picture);
  const { quality } = WALL;
  return canvas.convertToBlob({ type: "image/webp", quality });
}

export class Maps {
  readonly #options: MapsOptions;
  readonly #maps = new Map<MapForm, Promise<PaintedMap | undefined>>();
  #form: MapForm | undefined;

  constructor(options: MapsOptions) {
    this.#options = options;
  }

  /** Hangs the map of a form as soon as it is there, unless another one is wanted by then. A world without any building has none. */
  async want(form: MapForm): Promise<void> {
    if (form === this.#form) return;
    this.#form = form;
    const coming = this.#maps.get(form) ?? this.#mapIn(form);
    this.#maps.set(form, coming);
    try {
      const map = await coming;
      if (map !== undefined && form === this.#form) this.#options.hang(map);
    } catch (error) {
      // Whoever wants it once more gets another try.
      this.#maps.delete(form);
      if (form === this.#form) this.#form = undefined;
      throw error;
    }
  }

  async #mapIn(form: MapForm): Promise<PaintedMap | undefined> {
    const kept = await this.#keptIn(form).catch((error: Error) => {
      console.warn(`gaia: a kept map can't be read: ${error.message}`);
      return undefined;
    });
    return kept ?? this.#paint(form);
  }

  async #keptIn(form: MapForm): Promise<PaintedMap | undefined> {
    const { kept } = this.#options;
    const [file, notes] = [kept[fileOf(form)], kept[notesOf(form)]];
    if (file === undefined || notes === undefined) return undefined;
    const [painting, words] = await Promise.all([fetch(file), fetch(notes)]);
    const { eye, names } = (await words.json()) as Notes;
    const picture = await painting.blob();
    if (
      kept[wallOf("wide")] === undefined &&
      kept[wallOf("tall")] === undefined
    ) {
      this.#keepForWall(form, picture);
    }
    return {
      painting: await createImageBitmap(picture),
      form: MAPS[form],
      eye,
      names,
    };
  }

  /** Nobody waits for it, and a map hangs without it too. */
  #keepForWall(form: MapForm, painting: Blob): void {
    smaller(painting)
      .then(async (file) => file.arrayBuffer())
      .then(
        (bytes) => this.#options.keep(wallOf(form), new Uint8Array(bytes)),
        ({ message }: Error) =>
          console.warn(`gaia: there is no picture for the wall: ${message}`),
      );
  }

  async #paint(name: MapForm): Promise<PaintedMap | undefined> {
    const { world, take, keep } = this.#options;
    const form = MAPS[name];
    const height = HEIGHTS[name];
    const size = { width: Math.round(height * form), height };
    const studio = this.#options.studio();
    try {
      const { eye } = await asked(
        studio,
        { type: "world", world, size },
        "eye",
      );
      if (eye === undefined) return undefined;
      const { x, y, z, yaw, pitch, lens } = eye;
      const order: PictureOrder = {
        ...size,
        eye: { at: [x, y, z], yaw, pitch },
        lens: { near: NEAR, upright: lens },
        fine: FINE,
        hour: HOUR,
        air: airOver(world.plan.size),
        about: { x: 0, z: 0 },
        isBareToo: true,
      };
      this.#options.begun(order, form);
      // Copied and not given away: the copies are the worker's, so the page has nothing to tidy up.
      await take(order, (strip) => tell(studio, { type: "strip", strip }));
      const { painted } = await asked(studio, { type: "paint" }, "painted");
      const { file, names } = painted;
      const notes = JSON.stringify({ eye, names } satisfies Notes);
      keep(notesOf(name), new TextEncoder().encode(notes));
      keep(fileOf(name), new Uint8Array(await file.arrayBuffer()));
      this.#keepForWall(name, file);
      const painting = await createImageBitmap(file);
      return { painting, form, eye, names };
    } finally {
      studio.terminate();
    }
  }
}
