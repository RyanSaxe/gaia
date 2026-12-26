// The maps of a finished world. Each is painted once, in the form that fills the window
// best, and lies beside the world's files from then on.

import type { Seen } from "../../arrive/seen.ts";
import type { DyedGlimpse } from "../../painter.ts";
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
/** Spots of the land that a painter looks at before he paints a map, and how many pixels are drawn each way for one. */
const SPOTS = { count: 42_000, fine: 2 } as const;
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
  /** Looks at the finished world from the eye of a picture. */
  readonly survey: (order: PictureOrder) => Promise<DyedGlimpse>;
  /** A map in this form is begun, since none was kept. `seen` is the land from its eye. */
  readonly begun: (form: number, seen: Promise<Seen>) => void;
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
function asked<T extends "eye" | "painted" | "seen">(
  studio: Studio,
  message: ToStudio,
  about: T,
): Promise<Extract<FromStudio, { type: T }>> {
  return new Promise((resolve, reject) => {
    const listening = new AbortController();
    const { signal } = listening;
    const hear = ({ data }: MessageEvent<FromStudio>): void => {
      if (data.type === about) resolve(data as never);
      else if (data.type === "failed") reject(new Error(data.reason));
      else return;
      listening.abort();
    };
    studio.addEventListener("message", hear, { signal });
    const lose = (event: ErrorEvent): void => reject(new Error(event.message));
    studio.addEventListener("error", lose, { signal });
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

  /** It is asked for before the picture, and so it comes before that. */
  async #look(order: PictureOrder, studio: Studio): Promise<Seen> {
    const form = order.width / order.height;
    const width = Math.round(Math.sqrt(SPOTS.count * form));
    const height = Math.round(width / form);
    const size = { width, height, fine: SPOTS.fine };
    const glimpse = await this.#options.survey({ ...order, ...size });
    const message = { type: "glimpse", glimpse } as const;
    return (await asked(studio, message, "seen")).seen;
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
    let see!: (seen: Promise<Seen>) => void;
    this.#options.begun(form, new Promise((resolve) => (see = resolve)));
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
      see(this.#look(order, studio));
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
