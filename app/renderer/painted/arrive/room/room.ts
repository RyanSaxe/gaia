// The painter's room: a bare canvas leans at the wall, in the light of the hour. A
// window shows it from its first moment on, before anything of a world is there.

import evenRoom from "./assets/room-even.webp";
import tallRoom from "./assets/room-tall.webp";
import wideRoom from "./assets/room-wide.webp";
import { type Form, ROOMS, formFor } from "./form.ts";
import { type Light, lightAt } from "./hours.ts";

const PICTURES: Readonly<Record<Form, string>> = {
  wide: wideRoom,
  even: evenRoom,
  tall: tallRoom,
};
/** The wall by day. It is there before the picture. */
const WALL: Light = [168, 169, 144];
/** Real pixels for one of the page's, at most. The pictures are no sharper. */
const SHARPEST = 2;

const colorOf = (light: Light, of: Light): string =>
  `rgb(${light.map((v, k) => Math.min(255, Math.round(v * (of[k] as number)))).join(" ")})`;

export interface RoomOrder {
  /** What the room fills. It has to have a place of its own on the page (`position`). */
  readonly into: HTMLElement;
  /** The time of day, 0 to 24. */
  readonly hour: number;
}

export class Room {
  readonly #canvas = document.createElement("canvas");
  readonly #light: Light;
  readonly #sized: ResizeObserver;
  /** The pictures that were asked for. A window that changes its form may need more than one. */
  readonly #pictures = new Map<Form, HTMLImageElement>();

  constructor({ into, hour }: RoomOrder) {
    this.#light = lightAt(hour);
    const { style } = this.#canvas;
    style.cssText = "position:absolute;inset:0;width:100%;height:100%";
    style.background = colorOf(this.#light, WALL);
    into.append(this.#canvas);
    this.#sized = new ResizeObserver(() => this.#furnish());
    this.#sized.observe(this.#canvas);
  }

  /** The room is gone at once. */
  leave(): void {
    this.#sized.disconnect();
    this.#canvas.remove();
  }

  #furnish(): void {
    const { clientWidth: width, clientHeight: height } = this.#canvas;
    if (width === 0 || height === 0) return;
    const form = formFor({ width, height });
    const picture = this.#pictureOf(form);
    // Until another picture has come the old one stays, stretched.
    if (!picture.complete || picture.naturalWidth === 0) return;
    this.#draw(picture, ROOMS[form].aspect, { width, height });
  }
  #pictureOf(form: Form): HTMLImageElement {
    const known = this.#pictures.get(form);
    if (known !== undefined) return known;
    const picture = new Image();
    picture.addEventListener("load", () => this.#furnish(), { once: true });
    picture.src = PICTURES[form];
    this.#pictures.set(form, picture);
    return picture;
  }
  /** As high as the window. A wider one sees the edges of the wall and the shelf go on. */
  #draw(
    picture: HTMLImageElement,
    aspect: number,
    { width, height }: { width: number; height: number },
  ): void {
    const density = Math.min(SHARPEST, devicePixelRatio);
    this.#canvas.width = Math.round(width * density);
    this.#canvas.height = Math.round(height * density);
    const g = this.#canvas.getContext("2d");
    if (g === null) return;
    g.scale(density, density);
    g.imageSmoothingQuality = "high";
    const { naturalWidth: wide, naturalHeight: high } = picture;
    const left = (width - aspect * height) / 2;
    if (left > 0) {
      const right = width - left - 1;
      g.drawImage(picture, 0, 0, 1, high, 0, 0, left + 1, height);
      g.drawImage(picture, wide - 1, 0, 1, high, right, 0, left + 1, height);
    }
    g.drawImage(picture, left, 0, aspect * height, height);
    g.globalCompositeOperation = "multiply";
    g.fillStyle = colorOf(this.#light, [255, 255, 255]);
    g.fillRect(0, 0, width, height);
  }
}
