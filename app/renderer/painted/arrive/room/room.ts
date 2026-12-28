// The painter's room: a bare canvas leans at the wall, in the light of the hour. A
// window shows it from its first moment on, before anything of a world is there.

import evenGlow from "./assets/glow-even.webp";
import tallGlow from "./assets/glow-tall.webp";
import wideGlow from "./assets/glow-wide.webp";
import evenRoom from "./assets/room-even.webp";
import tallRoom from "./assets/room-tall.webp";
import wideRoom from "./assets/room-wide.webp";
import type { Foyer } from "../../before.ts";
import { type Form, type Glow, ROOMS, formFor, hangingIn } from "./form.ts";
import { type Light, lightAt } from "./hours.ts";
import { type Lamplight, MEASURES, inRoom, lamplightIn } from "./lamplight.ts";
import {
  type Lantern,
  bringLantern,
  lightLantern,
  standLantern,
} from "./lantern.ts";
import { inTime } from "./in-time.ts";
import { PAINTED, darkAt } from "./light.ts";
import { drawOver } from "./over.ts";
import { wordsOn } from "./words.ts";

const PICTURES: Readonly<Record<Form, string>> = {
  wide: wideRoom,
  even: evenRoom,
  tall: tallRoom,
};
/** How bright the light from the window makes each part of a room. */
const GLOWS: Readonly<Record<Form, string>> = {
  wide: wideGlow,
  even: evenGlow,
  tall: tallGlow,
};
/** The wall by day. It is there before the picture. */
const WALL: Light = [168, 169, 144];
/** Real pixels for one of the page's, at most. The pictures are no sharper. */
const SHARPEST = 2;
/** Milliseconds that a room waits for its lantern. The painter waits as long, so after that it stands without one. */
const PATIENCE = 500;

const lit = ([r, g, b]: Light, [x, y, z]: Light): Light => [
  r * x,
  g * y,
  b * z,
];
const cssOf = (color: Light): string =>
  `rgb(${color.map((v) => Math.min(255, Math.round(v))).join(" ")})`;

/** Resolves once an image has decoded (or failed to load), without rejecting. */
function settleImage(picture: HTMLImageElement): Promise<void> {
  if (typeof picture.decode === "function") {
    return picture.decode().catch(() => undefined);
  }
  if (picture.complete) return Promise.resolve();
  return new Promise<void>((resolve) => {
    picture.addEventListener("load", () => resolve(), { once: true });
    picture.addEventListener("error", () => resolve(), { once: true });
  });
}

/** The color of the wall in a light. */
export const wallIn = (light: Light): Light => lit(light, WALL);

export interface RoomOrder {
  /** What the room fills. It has to have a place of its own on the page (`position`). */
  readonly into: HTMLElement;
  /** The time of day, 0 to 24. */
  readonly hour: number;
}
/** Where a canvas hangs, in pixels of the page from the room's upper left. */
export interface Hanging {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly density: number;
}

/** The lantern and its light in a room, as it is drawn over the picture. */
interface Lit extends Lamplight {
  readonly lantern: Lantern;
  readonly picture: HTMLCanvasElement;
}

export class Room implements Foyer {
  readonly layer = document.createElement("canvas");
  readonly #hour: number;
  /** The light of the hour. */
  readonly #day: Light;
  /** Comes after dark only. */
  #lantern: Lantern | undefined;
  /** Whether a room is drawn with what there is. After dark it waits for the lantern, or its light would jump. */
  #isLit = true;
  readonly #lights = new Map<Form, Lit>();
  /** Done once the light of the room is the one it keeps. */
  readonly #settled: Promise<void> | undefined;
  readonly #sized: ResizeObserver;
  readonly #line = document.createElement("p");
  /** The pictures that were asked for. A window that changes its form may need more than one. */
  readonly #pictures = new Map<Form, HTMLImageElement>();
  /** Resolves once the requested room picture has decoded (or failed), so `glow()` never precedes the room. */
  readonly #ready = new Map<Form, Promise<void>>();
  /** Form most recently painted onto `this.layer`. */
  #drawn: Form | undefined;
  /** The form of a canvas that is painted on. It stays, whatever becomes of the window. */
  #kept: Form | undefined;
  #hung: ((hanging: Hanging) => void) | undefined;
  #isOpen = false;
  #isGone = false;

  constructor({ into, hour }: RoomOrder) {
    this.#hour = hour;
    this.#day = lightAt(hour);
    if (darkAt(hour) > 0) this.#settled = this.#light();
    const { style } = this.layer;
    style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;object-fit:fill";
    const wall = wallIn(this.#day);
    style.background = cssOf(wall);
    this.#line.style.cssText =
      "position:absolute;inset:auto 0 6%;margin:0;text-align:center";
    this.#line.style.color = cssOf(wordsOn(wall));
    into.append(this.layer, this.#line);
    this.#sized = new ResizeObserver(() => this.#furnish());
    this.#sized.observe(this.layer);
    this.#pictureOf(this.form);
    this.#furnish();
  }

  say(line = ""): void {
    this.#line.textContent = line;
  }

  async #light(): Promise<void> {
    this.#isLit = false;
    this.#lantern = await inTime(bringLantern(), PATIENCE);
    this.#isLit = true;
    this.#furnish();
  }
  get #lit(): Lit | undefined {
    const { form } = this;
    const lantern = this.#lantern;
    if (lantern === undefined) return undefined;
    const known = this.#lights.get(form);
    if (known !== undefined) return known;
    const light = lamplightIn(form, lantern.light, this.#hour);
    const { width, height, data } = light;
    const picture = document.createElement("canvas");
    [picture.width, picture.height] = [width, height];
    const shine = new ImageData(data, width, height);
    picture.getContext("2d")?.putImageData(shine, 0, 0);
    const made = { ...light, lantern, picture };
    this.#lights.set(form, made);
    return made;
  }
  /** The light on the canvas. After `glow()` it stays as it is. */
  get light(): Light {
    return this.#lit?.onCanvas ?? this.#day;
  }

  #viewport(): { readonly width: number; readonly height: number } {
    const { clientWidth: width, clientHeight: height } = this.layer;
    if (width > 0 && height > 0) return { width, height };
    return { width: innerWidth, height: innerHeight };
  }

  /** Whether lighting is settled and the current room picture has been painted onto `this.layer` (or failed). */
  get isReady(): boolean {
    const { form } = this;
    const picture = this.#pictures.get(form);
    if (!this.#isLit || picture === undefined || !picture.complete) {
      return false;
    }
    return picture.naturalWidth === 0 || this.#drawn === form;
  }

  /** The form of the canvas that hangs here now. */
  get form(): Form {
    return this.#kept ?? formFor(this.#viewport());
  }
  /** Where the canvas hangs now. */
  get hanging(): Hanging {
    const density = Math.min(SHARPEST, devicePixelRatio);
    const { canvas } = hangingIn(this.#viewport(), this.form, density);
    return { ...canvas, density };
  }
  /** Hangs a canvas that is painted on over the bare one. `hung` hears where that is, now and whenever the window changes its size. */
  hang(hung: (hanging: Hanging) => void): void {
    this.#kept = this.form;
    this.#hung = hung;
    this.#furnish();
  }
  /** Takes the bare canvas out of its frame. One looks through it from now on. */
  open(): void {
    this.#isOpen = true;
    this.layer.style.background = "none";
    this.#furnish();
  }
  async glow(): Promise<Glow> {
    await this.#settled;
    const { form } = this;
    this.#pictureOf(form);
    const picture = new Image();
    picture.src = GLOWS[form];
    await Promise.all([this.#ready.get(form), picture.decode()]);
    if (!this.#isGone && this.form !== form) return this.glow();
    this.#furnish();
    const { canvas } = ROOMS[form];
    return { picture: await createImageBitmap(picture), part: canvas };
  }
  /** The room is gone at once. */
  leave(): void {
    this.#isGone = true;
    this.#sized.disconnect();
    this.#line.remove();
    this.layer.remove();
  }

  #resizeLayer(width: number, height: number, density: number): void {
    const pixelWidth = Math.round(width * density);
    const pixelHeight = Math.round(height * density);
    if (this.layer.width === pixelWidth && this.layer.height === pixelHeight) {
      return;
    }
    this.layer.width = pixelWidth;
    this.layer.height = pixelHeight;
  }

  #furnish(): void {
    const { clientWidth: width, clientHeight: height } = this.layer;
    if (this.#isGone || width === 0 || height === 0) return;
    const { form } = this;
    const density = Math.min(SHARPEST, devicePixelRatio);
    const { room, canvas } = hangingIn({ width, height }, form, density);
    this.#paintLayer(form, room, canvas, { width, height }, density);
    this.#hung?.({ ...canvas, density });
  }
  #paintLayer(
    form: Form,
    room: Omit<Hanging, "density">,
    canvas: Omit<Hanging, "density">,
    window: { readonly width: number; readonly height: number },
    density: number,
  ): void {
    const picture = this.#pictureOf(form);
    // Until another picture has come the old one stays, stretched.
    if (!picture.complete || picture.naturalWidth === 0 || !this.#isLit) return;
    this.#resizeLayer(window.width, window.height, density);
    const g = this.layer.getContext("2d");
    if (g === null) return;
    g.setTransform(density, 0, 0, density, 0, 0);
    g.imageSmoothingQuality = "high";
    this.#draw(g, picture, room, window);
    if (this.#isOpen) {
      g.clearRect(canvas.x, canvas.y, canvas.width, canvas.height);
    }
    this.#drawn = form;
  }
  #pictureOf(form: Form): HTMLImageElement {
    const known = this.#pictures.get(form);
    if (known !== undefined) return known;
    const picture = new Image();
    picture.src = PICTURES[form];
    this.#pictures.set(form, picture);
    const decoded = settleImage(picture).then(() => this.#furnish());
    this.#ready.set(form, decoded);
    return picture;
  }
  /** Past the edges of the picture the wall and the shelf go on as they are there. */
  #draw(
    g: CanvasRenderingContext2D,
    picture: HTMLImageElement,
    room: Omit<Hanging, "density">,
    { width, height }: { width: number; height: number },
  ): void {
    const window = { width, height };
    const { naturalWidth, naturalHeight } = picture;
    const own = { picture, width: naturalWidth, height: naturalHeight };
    drawOver(g, own, room, window);
    const light = this.#lit;
    const { form } = this;
    const wall = inRoom(form, room);
    const lantern = { x: MEASURES[form].lantern, share: darkAt(this.#hour) };
    if (light) standLantern(g, light.lantern, wall, lantern);
    g.globalCompositeOperation = "multiply";
    if (light) {
      const [x, y] = wall.at(PAINTED.x, PAINTED.y + PAINTED.height);
      const [wide, high] = [PAINTED.width, PAINTED.height];
      const all = { x, y, width: wide * wall.scale, height: high * wall.scale };
      drawOver(g, light, all, window);
    } else {
      g.fillStyle = cssOf(lit(this.#day, [255, 255, 255]));
      g.fillRect(0, 0, width, height);
    }
    g.globalCompositeOperation = "source-over";
    if (light) lightLantern(g, wall, lantern);
  }
}
