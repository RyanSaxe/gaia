// The map while it is made. Whoever asks for it that early sees the painter at work on
// it: he paints the land as one sees it from the eye of the map, and his strokes give
// way to the finished one where they are.

import type { Seen } from "../../arrive/seen.ts";
import type { Cover, CoverWith, HourLight, Land, Leaving } from "../owner.ts";
import type { ComingPiece, Easel, MapView } from "../piece.ts";
import { balanceLight, liftHaze } from "./tones.ts";

/** Linen before the first stroke, and how many pixels of it there are from top to bottom. It is of one color. */
const LINEN = { color: "#e6dcc6", height: 32 } as const;

export interface ComingOrder {
  readonly easel: Easel;
  readonly cover: CoverWith;
  readonly land: Pick<Land, "isCalm" | "light">;
}

function linenIn(form: number): OffscreenCanvas {
  const { color, height } = LINEN;
  const linen = new OffscreenCanvas(Math.round(height * form), height);
  const c = linen.getContext("2d") as OffscreenCanvasRenderingContext2D;
  c.fillStyle = color;
  c.fillRect(0, 0, linen.width, linen.height);
  return linen;
}

/** What he sees in the light and dark of the finished map, and in the light that falls on the easel. All lists are copies, since he keeps those he gets. */
function inTone(seen: Seen, light: HourLight): Seen {
  const { width, height, colors, kinds, distances, materials } = seen;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data.set(
      colors.subarray(i * 3, i * 3 + 3).map((c) => c * 255),
      i * 4,
    );
  }
  const picture = { width, height, data };
  liftHaze(picture);
  balanceLight(picture);
  const toned = colors.map((_, i) => {
    const c = i % 3;
    const value = data[((i - c) / 3) * 4 + c] as number;
    return (value / 255) * (light[c] as number);
  });
  return {
    width,
    height,
    colors: toned,
    kinds: kinds.slice(),
    distances: distances.slice(),
    ...(materials && { materials: materials.slice() }),
  };
}

export class ComingMap implements ComingPiece {
  readonly #order: ComingOrder;
  #form = 1;
  #seen: Promise<Seen> | undefined;
  #view: MapView | undefined;
  #cover: Cover | undefined;
  #leaving: Leaving | undefined;
  #isGivingWay = false;

  constructor(order: ComingOrder) {
    this.#order = order;
  }

  /** Another map is made, in this form. `seen` is the land from its eye. */
  begin(form: number, seen: Promise<Seen>): void {
    this.#form = form;
    this.#seen = seen;
    if (this.#view !== undefined) this.#start();
  }

  get view(): MapView | undefined {
    return this.#view;
  }
  open(view: MapView): void {
    this.#view = view;
    this.#start();
  }
  /** Bare linen, and the painter before it as soon as he can see the land. */
  #start(): void {
    this.#drop();
    this.#order.easel.hang(linenIn(this.#form));
    const seen = this.#seen;
    seen?.then(
      (land) => {
        const isWanted = this.#view !== undefined && this.#seen === seen;
        if (isWanted && this.#cover === undefined) this.#paint(land);
      },
      // The map itself may come all the same.
      ({ message }: Error) =>
        console.warn(`gaia: the painter can't see the map: ${message}`),
    );
  }
  #paint(land: Seen): void {
    const light = this.#order.land.light();
    this.#cover = this.#order.cover(async () => inTone(land, light), light);
  }
  close(): void {
    this.#drop();
    this.#view = undefined;
  }
  #drop(): void {
    this.#cover?.drop();
    this.#cover = undefined;
    this.#leaving = undefined;
    this.#isGivingWay = false;
  }

  giveWay(): void {
    this.#view = undefined;
    this.#isGivingWay = true;
    this.#cover?.ready();
  }
  frame(): void {
    const cover = this.#cover;
    if (!this.#isGivingWay || cover === undefined) return;
    if (this.#leaving !== undefined) {
      if (this.#leaving.isAway) this.#drop();
    } else if (cover.isDry) {
      const isCalm = this.#order.land.isCalm();
      this.#leaving = cover.melt({ isCalm, isHurried: false });
    }
  }

  // Nothing on it can be pointed at yet.

  shot(): undefined {
    return undefined;
  }
  back(): boolean {
    return false;
  }
  key(): boolean {
    return false;
  }
  pointer(): boolean {
    return false;
  }
}
