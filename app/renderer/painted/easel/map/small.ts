// The small map beside a board: the painting leans in the grass, with light on the
// houses in which the matches are.

import { clamp } from "@gaia/numbers";
import type { Light, Picture, Small } from "../piece.ts";
import { Glow, type Glowing } from "./glow.ts";

/** At this size a pool of light is larger than its house, or nobody would see it. */
const POOL = 0.05;
/** The room that is left round the houses, as a share of the painting. */
const ROOM = 0.07;
const WIDTH = 900;
/** The painting is a little quieter than the large one, so that the light stands out by day as well. */
const SHADE = "#bdc4cc";
/** The light is warmer. */
const AMBER = "#ffbe70";

/** A square part of the painting, from 0 to 1. */
interface Part {
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

/** The part in which people live. */
export function lived(places: readonly Glowing[]): Part {
  const built = places.filter(
    ({ isBuilt, x, y }) => isBuilt && x > 0 && x < 1 && y > 0 && y < 1,
  );
  if (built.length === 0) return { x: 0, y: 0, size: 1 };
  const xs = built.map(({ x }) => x);
  const ys = built.map(({ y }) => y);
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
  const size = Math.min(1, Math.max(right - left, bottom - top) + 2 * ROOM);
  const from = (a: number, b: number): number =>
    clamp((a + b - size) / 2, 0, 1 - size);
  return { x: from(left, right), y: from(top, bottom), size };
}

/** What the small map needs of the easel. */
export interface LeaningEasel {
  /** Leans a picture in the grass. */
  beside(picture: Picture): void;
  /** Lays light over it, given on black. */
  besideGlow(light: OffscreenCanvas): void;
}

export class SmallMap {
  readonly #form: number;
  readonly #picture: OffscreenCanvas;
  readonly #places: readonly Glowing[];

  constructor(painting: Picture, places: readonly Glowing[], form: number) {
    const { x, y, size } = lived(places);
    this.#form = form;
    this.#places = places.map((place) => ({
      ...place,
      x: (place.x - x) / size,
      y: (place.y - y) / size,
      radius: Math.max(POOL, place.radius / size),
    }));
    this.#picture = new OffscreenCanvas(WIDTH, Math.round(WIDTH / form));
    const { width, height } = this.#picture;
    const c = contextOf(this.#picture);
    c.imageSmoothingQuality = "high";
    c.drawImage(
      painting,
      x * painting.width,
      y * painting.height,
      size * painting.width,
      size * painting.height,
      0,
      0,
      width,
      height,
    );
    c.globalCompositeOperation = "multiply";
    c.fillStyle = SHADE;
    c.fillRect(0, 0, width, height);
  }

  /** Leans it beside the easel, with no light yet. */
  lean(easel: LeaningEasel): Small {
    const glow = new Glow(this.#places, this.#form);
    easel.beside(this.#picture);
    return {
      light: (lights: readonly Light[]): void => glow.set(lights),
      frame: (milliseconds: number): void => {
        if (glow.step(milliseconds)) easel.besideGlow(stronger(glow.canvas));
      },
    };
  }
}

/** Light twice as strong and warmer: so small, and beside a bright board, that of the large map is hardly seen. */
function stronger(light: OffscreenCanvas): OffscreenCanvas {
  const canvas = new OffscreenCanvas(light.width, light.height);
  const c = contextOf(canvas);
  c.drawImage(light, 0, 0);
  c.globalCompositeOperation = "lighter";
  c.drawImage(light, 0, 0);
  c.globalCompositeOperation = "multiply";
  c.fillStyle = AMBER;
  c.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

function contextOf(canvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D {
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("A canvas gave nothing to paint on.");
  return context;
}
