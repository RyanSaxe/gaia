// The map while it is made. Whoever asks for it that early sees the painter at work on
// it: he paints the land as one sees it from the eye of the map, and his strokes give
// way to the finished one where they are.

import type { Seen } from "../../arrive/seen.ts";
import type { Cover, CoverWith, HourLight, Land, Leaving } from "../owner.ts";
import type { ComingPiece, Easel, MapView } from "../piece.ts";
import { lightOnPicture } from "../wood/lamp.ts";

/** Linen before the first stroke, and how many pixels of it there are from top to bottom. It is of one color. */
const LINEN = { color: "#e6dcc6", height: 32 } as const;

export interface ComingOrder {
  readonly easel: Easel;
  readonly cover: CoverWith;
  readonly land: Pick<Land, "isCalm" | "light">;
  /** The form of the map that this window will get. */
  readonly form: () => number;
}

function linenIn(form: number): OffscreenCanvas {
  const { color, height } = LINEN;
  const linen = new OffscreenCanvas(Math.round(height * form), height);
  const c = linen.getContext("2d") as OffscreenCanvasRenderingContext2D;
  c.fillStyle = color;
  c.fillRect(0, 0, linen.width, linen.height);
  return linen;
}

/** What he sees in the light that falls on the easel. All lists are copies, since he keeps those he gets. */
function lit(seen: Seen, light: HourLight): Seen {
  const { width, height, colors, kinds, distances, materials } = seen;
  const own = colors.slice();
  for (let i = 0; i < width * height; i++) {
    const [x, y] = [i % width, Math.floor(i / width)];
    const at = [(x + 0.5) / width, (y + 0.5) / height] as const;
    lightOnPicture(light, at).forEach((share, c) => {
      own[i * 3 + c] = (colors[i * 3 + c] as number) * share;
    });
  }
  return {
    width,
    height,
    colors: own,
    kinds: kinds.slice(),
    distances: distances.slice(),
    ...(materials && { materials: materials.slice() }),
  };
}

export class ComingMap implements ComingPiece {
  readonly #order: ComingOrder;
  /** The land from the eye of the map that is made, and the form of that. */
  #sight: { readonly form: number; readonly seen: Promise<Seen> } | undefined;
  #view: MapView | undefined;
  #cover: Cover | undefined;
  #leaving: Leaving | undefined;
  #isGivingWay = false;

  constructor(order: ComingOrder) {
    this.#order = order;
  }

  /** Another map is made, in this form. `seen` is the land from its eye, in the light and dark that the map will have. */
  begin(form: number, seen: Promise<Seen>): void {
    this.#sight = { form, seen };
    seen.catch(({ message }: Error) =>
      // The map itself may come all the same.
      console.warn(`gaia: the painter can't see the map: ${message}`),
    );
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
    const { easel, form } = this.#order;
    easel.hang(linenIn(form()));
    const sight = this.#sight;
    // Another map is on its way for a window that was turned.
    if (sight?.form !== form()) return;
    sight.seen.then(
      (land) => {
        const isWanted = this.#view !== undefined && this.#sight === sight;
        if (isWanted && this.#cover === undefined) this.#paint(land);
      },
      () => {},
    );
  }
  #paint(land: Seen): void {
    const light = this.#order.land.light();
    const { easel, cover, form } = this.#order;
    this.#cover = cover(async () => lit(land, light), light);
    // To cut out the lantern for him the easel draws over what one sees, so it has to stand there anew.
    easel.hang(linenIn(form()));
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
