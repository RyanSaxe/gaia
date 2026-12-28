// Arriving in a world: a canvas stands in the painter's room, and while the world
// loads he paints there what one will see. When the world is there, the canvas is carried
// aside, however far he is, and there is the view itself.

import { type HeldKey, HeldKeys } from "../easel/held.ts";
import type { Leaving } from "../easel/owner.ts";
import type { Opening } from "../easel/piece.ts";
import { Ending, type LeapPose } from "./ending.ts";
import type { MapOrder, PlaceOrder } from "./brush/serve.ts";
import type { Painter, Picture } from "./painter.ts";
import { type Hanging, Room } from "./room/room.ts";
import type { Seen } from "./seen.ts";
import type { Laid } from "../easel/first/laid.ts";
import { canvasOf } from "./wait/plan.ts";
import type { Posed, Setting } from "./wait/portrait.ts";
import type { ReadyMap } from "./wait/ready.ts";
import type { FromMapper, ToMapper } from "./wait/worker.ts";
import MapWorker from "./wait/worker.ts?worker";

/** The painter's own pixels for one spot he looked at. */
const FINE = { view: 4, over: 8 } as const;
/** Spots of a map that is painted, about, for a wide canvas and for an upright one. */
const MAP = { wide: 672_000, tall: 389_000 } as const;
/** Milliseconds after which the canvas goes, whatever he is at (remembered views finish the current brush load; cold over-paintings run the agreed 7s study, skippable on tap or key). */
const LATEST = { remembered: 800, over: 7200 } as const;

/** From where the map is seen, and how many spots it has. */
export interface MapView extends Setting {
  readonly eye: ReadyMap["eye"];
}
/** Asks for pictures of things by their ID, and says of each once how it looks, or that nobody can say. */
export type PortraitsFor = (
  things: readonly string[],
  view: MapView,
  show: (thing: string, portrait?: Posed) => void,
) => void;

export interface ArrivalOrder {
  /** Covers the world until one is there. It has to have a place of its own on the page, and is taken away in the end. */
  readonly into: HTMLElement;
  /** The time of day, 0 to 24. */
  readonly hour: number;
  readonly painter: Painter;
  /** Whether somebody asked for less motion. */
  readonly isCalm: () => boolean;
}

export class Arrival {
  readonly #order: ArrivalOrder;
  readonly #room: Room;
  readonly #frame = document.createElement("div");
  readonly #keys = new HeldKeys();
  readonly #listening = new AbortController();
  #picture: Picture | undefined;
  #isMap = false;
  #ending: Ending | undefined;
  #isEager = false;
  #onEager: (() => void) | undefined;
  /** Whether the canvas is on its way or gone. Whatever was still being prepared for it comes too late: he may be at a picture elsewhere by then. */
  #isLate = false;

  constructor(order: ArrivalOrder) {
    const { into, hour } = order;
    this.#order = order;
    this.#room = new Room({ into, hour });
    this.#frame.style.cssText = "position:absolute;visibility:hidden";
    into.append(this.#frame);
    this.#listen();
  }

  /** The part of the window that the canvas takes. A picture for it has this form. */
  get opening(): Opening {
    const { x, y, width, height } = this.#room.hanging;
    const { clientWidth, clientHeight } = this.#room.layer;
    const viewW = clientWidth > 0 ? clientWidth : innerWidth;
    const viewH = clientHeight > 0 ? clientHeight : innerHeight;
    return {
      left: x / viewW,
      right: (x + width) / viewW,
      top: y / viewH,
      bottom: (y + height) / viewH,
    };
  }
  /** Begins to paint a view on the bare canvas, for a world that somebody has seen before. Resolves with the first strokes. */
  async paint(seen: Seen): Promise<void> {
    const canvas = scaledUp(seen, FINE.view);
    await this.#begin({ is: "place", seen, canvas, onto: "linen" });
  }
  /** Primes the canvas, for a world that is built for the first time. `map` tells him what to paint. Resolves with the first strokes. */
  async prime(): Promise<void> {
    await this.#begin({ ...this.#mapOrder, onto: "linen" });
  }
  get #mapOrder(): Pick<MapOrder, "is" | "canvas"> {
    const { width, height } = this.#room.hanging;
    const area = width / height > 1 ? MAP.wide : MAP.tall;
    const canvas = canvasOf({
      width: Math.round(Math.sqrt((area * width) / height)),
      height: Math.round(Math.sqrt((area * height) / width)),
    });
    return { is: "map", canvas };
  }
  /** Lets him paint the map of a world that is measured, but not built yet, also over a view that he was at: `tell` says how far it is. `portraits` begins to look after pictures of what is large on it. */
  async map(laid: Laid, portraits?: PortraitsFor): Promise<void> {
    const { width, height } = this.#room.hanging;
    const map = await mapOf({ laid, form: width / height });
    if (map === null || this.#isLate) return;
    if (!this.#isMap) {
      const onto = this.#picture === undefined ? "linen" : "painting";
      await this.#begin({ ...this.#mapOrder, onto });
    }
    const { painter } = this.#order;
    const { eye, large } = map;
    const { width: wide, height: high } = map;
    const view = { eye, width: wide, height: high, away: -map.light.right };
    painter.bring(map, portraits === undefined ? [] : large);
    portraits?.(large, view, (id, portrait) => painter.portray(id, portrait));
  }
  async #begin(order: Begun): Promise<void> {
    const glow = await this.#room.glow();
    if (this.#isLate) return;
    const { painter } = this.#order;
    const tint = this.#room.light;
    this.#hang();
    this.#isMap = order.is === "map";
    this.#picture = painter.paint({ ...order, tint, glow });
    painter.tell({ isEager: this.#isEager });
    await this.#picture.begun;
  }
  /** One sentence for whoever waits, or none. */
  say(line: string | undefined): void {
    this.#room.say(line);
  }
  /** How much of the world is there, 0 to 1. */
  tell(share: number): void {
    this.#order.painter.tell({ share });
  }
  /** The world can be drawn. `look` gives the view for a canvas that shows something else, like a map: he first paints it over that, as on every way from the map. `begun` is whatever he was just beginning. Nobody waits for him longer than a moment. Resolves once the canvas is on its way: from then on the world is drawn beneath. */
  async leave(
    begun: Promise<void>,
    look?: (opening: Opening) => Promise<Seen>,
    onLeap?: (pose: LeapPose) => void,
  ): Promise<Leaving> {
    const limit = look === undefined ? LATEST.remembered : LATEST.over;
    let paintedOver = false;
    const prepare = async (): Promise<void> => {
      await begun;
      if (this.#isLate) return;
      if (look !== undefined && !this.#isEager) {
        const seen = await look(this.opening);
        if (this.#isLate || this.#isEager) return;
        paintedOver = await this.#paintOver(seen);
      }
    };
    await Promise.race([
      prepare().catch((error: Error) => {
        console.error(`gaia: the view can't be painted: ${error.message}`);
      }),
      passed(LATEST.over),
    ]);
    const finish = async (): Promise<void> => {
      if (this.#isLate) return;
      const { painter } = this.#order;
      painter.tell({ isReady: true, isEager: this.#isEager });
      if (this.#isEager || this.#picture === undefined) return;
      await Promise.race([
        this.#picture.dry,
        new Promise<void>((resolve) => {
          this.#onEager = resolve;
        }),
      ]);
      this.#onEager = undefined;
    };
    const finished = finish().catch((error: Error) => {
      // A painter who can't go on lets one through all the same.
      console.error(`gaia: the painting stays unfinished: ${error.message}`);
    });
    await Promise.race([
      finished,
      passed(paintedOver ? limit : LATEST.remembered),
    ]);
    this.#isLate = true;
    const { into, isCalm } = this.#order;
    into.style.background = "none";
    this.#room.open();
    this.#ending = new Ending({
      around: [this.#room.layer],
      canvas: this.#frame,
      isCalm: isCalm() || this.#picture === undefined,
      isHurried: this.#isEager,
      ...(onLeap !== undefined && { onLeap }),
      ended: (): void => this.#clear(),
    });
    return this.#ending;
  }
  /** Nothing opens here any more: the room and the painting are gone at once. */
  drop(): void {
    this.#isLate = true;
    this.#listening.abort();
    this.#clear();
  }
  /** The keys that somebody holds down, to walk on with them. From now on he hears no key any more. */
  handOver(): HeldKey[] {
    this.#listening.abort();
    return this.#keys.all;
  }

  async #paintOver(seen: Seen): Promise<boolean> {
    const canvas = scaledUp(seen, FINE.over);
    if (this.#picture === undefined) {
      const glow = await this.#room.glow();
      if (this.#isLate || this.#isEager) return false;
      this.#hang();
      this.#picture = this.#order.painter.paint({
        is: "place",
        seen,
        canvas,
        onto: "linen",
        isStudy: true,
        tint: this.#room.light,
        glow,
      });
      return true;
    }
    this.#picture = this.#order.painter.paint({
      is: "place",
      seen,
      canvas,
      onto: "painting",
      tint: this.#room.light,
    });
    return true;
  }
  #hang(): void {
    const { painter } = this.#order;
    this.#frame.append(painter.canvas);
    this.#room.hang(({ x, y, width, height, density }: Hanging): void => {
      const { style } = this.#frame;
      style.left = `${x}px`;
      style.top = `${y}px`;
      style.width = `${width}px`;
      style.height = `${height}px`;
      if (!this.#isLate) {
        style.visibility = this.#room.isReady ? "visible" : "hidden";
      }
      painter.size({ width, height, density });
    });
  }
  #clear(): void {
    this.#room.leave();
    this.#order.into.remove();
    this.#order.painter.rest();
  }
  /** Any key, click or touch says: I want to go in. Until then nobody else hears them, or a map would open behind the painting. */
  #listen(): void {
    const { signal } = this.#listening;
    const hear = { signal, capture: true };
    const { into } = this.#order;
    /** Something may lie over the room, like the dialog for a key. */
    const isElsewhere = ({ target }: Event): boolean =>
      target instanceof Element &&
      target !== document.body &&
      !into.contains(target);
    const want = (event: Event): void => {
      if (isElsewhere(event)) return;
      event.stopImmediatePropagation();
      if (this.#isEager) return;
      this.#isEager = true;
      this.#order.painter.tell({ isEager: true });
      this.#onEager?.();
      this.#ending?.hurry();
    };
    const press = (event: KeyboardEvent): void => {
      if (this.#keys.press(event)) want(event);
    };
    addEventListener("keydown", press, hear);
    addEventListener("keyup", (event) => this.#keys.release(event), hear);
    addEventListener("blur", () => this.#keys.forget(), { signal });
    addEventListener("pointerdown", want, hear);
  }
}

type Begun =
  | Pick<PlaceOrder, "is" | "seen" | "canvas" | "onto">
  | Pick<MapOrder, "is" | "canvas" | "onto">;

function mapOf(order: ToMapper): Promise<FromMapper> {
  const worker = new MapWorker();
  return new Promise<FromMapper>((resolve, reject) => {
    worker.addEventListener("message", ({ data }: MessageEvent<FromMapper>) =>
      resolve(data),
    );
    worker.addEventListener("error", ({ message }) =>
      reject(new Error(message)),
    );
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- A worker's postMessage takes no target origin.
    worker.postMessage(order);
  }).finally(() => worker.terminate());
}

const scaledUp = (
  { width, height }: Seen,
  by: number,
): { width: number; height: number } => ({
  width: width * by,
  height: height * by,
});
const passed = (milliseconds: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
