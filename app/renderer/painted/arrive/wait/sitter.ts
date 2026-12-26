// Takes the pictures of finished houses and thinks out how the painter paints them, on
// a thread and a context of its own: nobody else may draw with a context that `Alone`
// has, and the brush must not wait for a thought.

import {
  Alone,
  type Lone,
  type Portrait as Taken,
  contextOf,
} from "@gaia/draw";
import { COUNTRIES, Day } from "@gaia/palettes";
import type { FinishedThing } from "../../../../builder/protocol.ts";
import type {
  PartsRecord,
  ThingRecord,
  WorldRecord,
  YardRecord,
} from "../../../../builder/records.ts";
import { recordsIn } from "../../../../builder/shelved.ts";
import { type Laid, LaidLand } from "../../easel/first/laid.ts";
import { HOUR } from "../../easel/map/viewpoint.ts";
import type { MapView } from "../arrival.ts";
import { type Portrait, type Posed, posedAs } from "./portrait.ts";

export type ToSitter =
  /** Where they stand and from where they are seen. It comes first. */
  | { readonly type: "land"; readonly laid: Laid; readonly view: MapView }
  | { readonly type: "thing"; readonly thing: FinishedThing };
export interface FromSitter {
  readonly id: string;
  /** Nothing if it can't be seen. */
  readonly posed: Posed | undefined;
}

/** Spots of a picture for one of the map, across and down. A house that fills half the map needs fewer, for its planes are large, too. */
const FINE = [2, 1, 0.5] as const;
/** A picture may have so many spots, or it would take seconds to think about it. */
const MOST = 120_000;
/** What a finished thing consists of. */
interface Unpacked {
  readonly thing: ThingRecord;
  readonly parts: PartsRecord;
  readonly yards: ReadonlyMap<string, YardRecord>;
}
function unpacked(records: readonly WorldRecord[]): Unpacked {
  const yards = new Map<string, YardRecord>();
  let thing: ThingRecord | undefined;
  let parts: PartsRecord | undefined;
  for (const record of records) {
    if (record.type === "thing") thing = record;
    if (record.type === "parts") parts = record;
    if (record.type === "yard") yards.set(record.id, record);
  }
  if (thing === undefined || parts === undefined) {
    throw new Error("A finished thing came without its form.");
  }
  return { thing, parts, yards };
}

class Sitter {
  readonly #alone: Promise<Alone>;
  readonly #view: MapView;

  constructor(laid: Laid, view: MapView) {
    const land = new LaidLand(laid);
    const { n, step, dryness } = laid.care;
    const air = COUNTRIES.indexOf(land.country(0, 0));
    this.#view = view;
    this.#alone = Alone.open(contextOf(new OffscreenCanvas(1, 1)), {
      heightAt: (x, z) => land.height(x, z),
      dry: { n, span: n * step, data: dryness },
      air: [air, air, 0],
    });
  }

  /** The pictures of a thing wherever it stands. */
  async *of({ stands, file }: FinishedThing): AsyncGenerator<FromSitter> {
    const { thing, parts, yards } = unpacked(recordsIn(file));
    for (const { id, ...stand } of stands) {
      const portrait = await this.#portraitOf(
        { thing, parts, stand },
        yards.get(id),
      );
      yield { id, posed: portrait && posedAs(portrait, this.#view) };
    }
  }
  async #portraitOf(
    lone: Lone,
    yard: YardRecord | undefined,
  ): Promise<Portrait | undefined> {
    let own: Taken | undefined;
    let fine: number = FINE[0];
    for (fine of FINE) {
      own = await this.#taken(lone, fine);
      if (own === undefined) return undefined;
      if (own.width * own.height <= MOST) break;
    }
    if (own === undefined) return undefined;
    const round = yard && (await this.#taken({ ...lone, yard }, fine));
    return { ...own, fine, ...(round && { yard: round }) };
  }
  async #taken(lone: Lone, fine: number): Promise<Taken | undefined> {
    const { eye, width, height } = this.#view;
    const alone = await this.#alone;
    return alone.picture(lone, {
      eye: { at: [eye.x, eye.y, eye.z], yaw: eye.yaw, pitch: eye.pitch },
      upright: eye.lens,
      width: width * fine,
      height: height * fine,
      moment: new Day(HOUR, { isPinned: true }),
      haze: 0,
    });
  }
}

let sitter: Sitter | undefined;
async function hear(message: ToSitter): Promise<void> {
  if (message.type === "land") {
    sitter = new Sitter(message.laid, message.view);
    return;
  }
  if (sitter === undefined) throw new Error("There is no land yet.");
  for await (const seen of sitter.of(message.thing)) {
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- A worker's postMessage takes no target origin.
    self.postMessage(seen);
  }
}
self.addEventListener("message", ({ data }: MessageEvent<ToSitter>) => {
  hear(data).catch((error: unknown) => {
    // The page hears of it as of any error of a worker.
    setTimeout(() => {
      throw error;
    });
  });
});
