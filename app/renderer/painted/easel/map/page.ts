// The map as a page on the easel: a painting of the world, in which one points at a
// house to read its name and clicks to go there. The matches of a search glow in it.

import { type Lettering, letter } from "../letterer.ts";
import type { Place } from "../owner.ts";
import type {
  Easel,
  Gesture,
  Hand,
  MapPiece,
  MapView,
  Picture,
  Pointed,
  Small,
} from "../piece.ts";
import { type Eye, type HeightAt, type Seen, projection } from "./eye.ts";
import { Glow } from "./glow.ts";
import type { WrittenName } from "./names.ts";
import { type MapPlace, type Under, placesIn, under } from "./places.ts";
import { type LeaningEasel, SmallMap } from "./small.ts";
import { type MapSpot, paintTrail } from "../wood/trail.ts";

/** The least radius of a light, as a share of the painting's height. */
const LEAST = 0.021;
/** The height of an x in the name of what one points at, as a share of the painting's height. */
const SIZE = 0.0215;
const SEED = 5;
/** How far a name keeps from the edge of the painting. */
const EDGE = 0.015;
/** Milliseconds over which the painted vermilion footpath dashes stride out to the X. */
const TRAIL_MS = 260;

/** The easel as the map uses it. What is laid over a picture belongs to that one: another picture takes all of it away. */
export interface MapEasel extends Easel, LeaningEasel {
  /** Lays light over the picture, given on black, and says how strong the strongest of a search is, from 0 to 1. The rest of the picture steps back for it. */
  glow(light: OffscreenCanvas, strongest: number): void;
  /** Writes a name over it whose line begins at a spot, or takes it away. */
  note(name?: Lettering, x?: number, y?: number): void;
  /** Paints the one who walks there, turned by so much from the way one looks at the picture. */
  figure(at: Seen, turn: number): void;
  /** Paints a vermilion footpath and X directly onto the canvas (no glow), or clears it. */
  trail?(picture?: OffscreenCanvas): void;
}

/** A finished map. */
export interface PaintedMap {
  readonly painting: Picture;
  /** Its width by its height. */
  readonly form: number;
  readonly eye: Eye;
  /** The names that are written in it. */
  readonly names: readonly WrittenName[];
}

export interface MapOrder {
  readonly map: PaintedMap;
  readonly placed: Parameters<typeof placesIn>[0];
  readonly height: HeightAt;
  readonly easel: MapEasel;
  readonly nameOf: (id: string) => string;
  /** Where one stands. */
  readonly here: () => Place;
}

export class MapPage implements MapPiece {
  readonly #order: MapOrder;
  readonly #places: readonly MapPlace[];
  readonly #glow: Glow;
  #small: SmallMap | undefined;
  #view: MapView | undefined;
  #hand: Hand | undefined;
  /** The ID of the building whose name one reads. */
  #pointed: string | undefined;
  /** Where the traveller stands on the painted map, for drawing the vermilion footpath. */
  #hereSpot: MapSpot | undefined;
  /** Active vermilion footpath animation from the traveller to a chosen destination. */
  #trail: { readonly to: MapSpot; elapsed: number } | undefined;

  constructor(order: MapOrder) {
    const { map, placed, height } = order;
    this.#order = order;
    this.#places = placesIn(placed, height, map.eye, map.form);
    this.#glow = new Glow(
      this.#places.map((place) => ({
        ...place,
        radius: Math.max(LEAST, place.radius),
      })),
      map.form,
    );
  }

  get view(): MapView | undefined {
    return this.#view;
  }
  /** What glows for a search. */
  get #lights(): MapView["lights"] {
    return this.#view?.lights ?? [];
  }

  open(view: MapView, hand: Hand): void {
    const { map, easel, height, here } = this.#order;
    this.#view = view;
    this.#hand = hand;
    this.#pointed = undefined;
    this.#glow.set(view.lights);
    easel.hang(map.painting);
    this.#shine();
    const { x, z, yaw } = here();
    const at = projection(map.eye, map.form)(x, height(x, z), z);
    this.#hereSpot =
      at.u >= 0.01 && at.u <= 0.99 && at.v >= 0.02 && at.v <= 0.99
        ? [at.u, at.v]
        : undefined;
    this.#trail = undefined;
    easel.trail?.();
    easel.figure(at, yaw - map.eye.yaw);
  }

  close(): void {
    this.#order.easel.note();
    this.#order.easel.trail?.();
    this.#trail = undefined;
    this.#hand = undefined;
    this.#view = undefined;
  }

  lean(): Small {
    const { map, easel } = this.#order;
    this.#small ??= new SmallMap(map.painting, this.#places, map.form);
    return this.#small.lean(easel);
  }

  frame(milliseconds: number): void {
    if (this.#glow.step(milliseconds)) this.#shine();
    if (this.#trail !== undefined && this.#trail.elapsed < TRAIL_MS) {
      this.#trail.elapsed = Math.min(
        TRAIL_MS,
        this.#trail.elapsed + Math.max(0, milliseconds),
      );
      this.#paintTrail();
    }
  }

  pointer(gesture: Gesture, { u, v, isOnPicture, event }: Pointed): boolean {
    const { map, height } = this.#order;
    const at = isOnPicture
      ? under(this.#places, [u, v], { ...map, height, lights: this.#lights })
      : undefined;
    const isFinger = "pointerType" in event && event.pointerType === "touch";
    if (gesture === "move" && !isFinger) {
      this.#point(at?.place);
      setCursor(event, at ? "pointer" : "default");
    }
    if (gesture !== "click" || at === undefined) return false;
    this.#choose(at, [u, v]);
    return true;
  }

  /** Clicking or tapping any house, landmark, or open ground paints the vermilion footpath + X (no glow) and travels there. */
  #choose({ to }: Under, spot: MapSpot): void {
    this.#trail = { to: spot, elapsed: 45 };
    this.#paintTrail();
    this.#hand?.go(to);
  }

  #paintTrail(): void {
    if (this.#trail === undefined) return;
    const { map, easel } = this.#order;
    if (easel.trail === undefined) return;
    const progress = Math.min(1, this.#trail.elapsed / TRAIL_MS);
    easel.trail(paintTrail(map.form, this.#trail.to, this.#hereSpot, progress));
  }

  shot(): undefined {
    return undefined;
  }
  back(): boolean {
    return false;
  }
  key(): boolean {
    return false;
  }

  #shine(): void {
    this.#order.easel.glow(this.#glow.canvas, this.#glow.strongest);
  }

  /** Lets what one points at glow and writes its name, unless that stands in the painting already. */
  #point(place: MapPlace | undefined): void {
    if (place?.id === this.#pointed) return;
    this.#pointed = place?.id;
    const { map, easel, nameOf } = this.#order;
    this.#glow.set(this.#lights, place?.id);
    if (place === undefined || map.names.some(({ id }) => id === place.id)) {
      easel.note();
      return;
    }
    const { width, height } = easel.size(map.form);
    const name = letter(nameOf(place.id), SIZE * height, SEED);
    const wide = name.width / width;
    const x = Math.max(EDGE, place.x - wide / 2);
    easel.note(
      name,
      Math.min(1 - EDGE - wide, x),
      lineFor(place, wide, map.names),
    );
  }
}

/** How far down the name of a house stands: over it, or under it where there is no room or the name of a village. */
function lineFor(
  { x, top, bottom }: MapPlace,
  wide: number,
  names: readonly WrittenName[],
): number {
  const over = top - 0.012;
  const isTaken = names.some(
    (name) =>
      Math.abs(name.y - over) < 0.07 &&
      Math.abs(name.x - x) < wide / 2 + name.text.length * name.size * 0.3,
  );
  return over < 0.06 || isTaken ? Math.min(0.97, bottom + 0.03) : over;
}

function setCursor({ target }: Event, cursor: string): void {
  if (target instanceof HTMLElement) target.style.cursor = cursor;
}
