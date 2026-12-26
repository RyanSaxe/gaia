// The maps of a finished world. Each is painted once, in the form that fills the window
// best, and lies beside the world's files from then on.

import type { PictureOrder, Pictures } from "../../picture.ts";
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
  /** Takes a picture of the finished world. */
  readonly take: (order: PictureOrder) => Promise<Pictures>;
  /** The addresses of what was kept before, by its names. */
  readonly kept: Readonly<Record<string, string>>;
  readonly keep: (name: string, bytes: Uint8Array) => void;
  readonly hang: (map: PaintedMap) => void;
}

/** What is kept of a map beside its painting. */
interface Notes {
  readonly eye: Eye;
  readonly names: readonly WrittenName[];
}
const fileOf = (form: MapForm): string => `map${form}`;
const notesOf = (form: MapForm): string => `map${form}names`;

/** Tells a studio something and waits for its answer. What is `given` isn't copied, and is gone here. */
function asked<T extends "eye" | "painted">(
  studio: Studio,
  message: ToStudio,
  about: T,
  given: Transferable[] = [],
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
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- A worker's postMessage takes no target origin.
    studio.postMessage(message, given);
  });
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
    return {
      painting: await createImageBitmap(await painting.blob()),
      form: MAPS[form],
      eye,
      names,
    };
  }

  async #paint(name: MapForm): Promise<PaintedMap | undefined> {
    const { world, take, keep } = this.#options;
    const form = MAPS[name];
    const height = HEIGHTS[name];
    const studio = this.#options.studio();
    try {
      const { eye } = await asked(
        studio,
        { type: "world", world, form },
        "eye",
      );
      if (eye === undefined) return undefined;
      const { x, y, z, yaw, pitch, lens } = eye;
      const { full, bare } = await take({
        eye: { at: [x, y, z], yaw, pitch },
        lens: { near: NEAR, upright: lens },
        width: Math.round(height * form),
        height,
        fine: FINE,
        hour: HOUR,
        air: airOver(world.plan.size),
        about: { x: 0, z: 0 },
        isBareToo: true,
      });
      if (bare === undefined) throw new Error("There is no bare picture.");
      const views = { full, bare };
      const { painted } = await asked(
        studio,
        { type: "views", views },
        "painted",
        [full.data.buffer, bare.data.buffer],
      );
      const { file, names } = painted;
      const notes = JSON.stringify({ eye, names } satisfies Notes);
      keep(notesOf(name), new TextEncoder().encode(notes));
      keep(fileOf(name), new Uint8Array(await file.arrayBuffer()));
      const painting = await createImageBitmap(file);
      return { painting, form, eye, names };
    } finally {
      studio.terminate();
    }
  }
}
