// Where the matches of a search live: soft lamplight over the map. It never changes
// the painting itself, so the same light lies on the large map and on the small one.

import type { Light } from "../piece.ts";

/** Milliseconds in which a light covers most of its way. */
const EASE = 65;
/** Houses from which on whole villages glow. */
const MANY = 40;
/** How strongly glows what one points at, softer than what one looked for. */
const POINTED = 0.55;
/** How high the picture of the light is. It is so soft that it can be small. */
const HEIGHT = 270;

/** Something in the painting that can glow. */
export interface Glowing {
  readonly id: string;
  /** Its middle, from 0 to 1 from the upper left, and its radius as a share of the painting's height. */
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  /** The village it belongs to. */
  readonly region: number;
  /** Whether it is a building. Trees and the like make no village. */
  readonly isBuilt: boolean;
}

type Context = OffscreenCanvasRenderingContext2D;
function canvasOf(width: number, height: number): Context {
  const context = new OffscreenCanvas(width, height).getContext("2d");
  if (context === null) throw new Error("A canvas gave nothing to paint on.");
  return context;
}

/** One pool of lamplight, a little flatter than round, as it lies on the ground. */
function pool(
  c: Context,
  { x, y, radius }: Pick<Glowing, "x" | "y" | "radius">,
  strength: number,
): void {
  const light = c.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, `rgba(255, 196, 96, ${0.72 * strength})`);
  light.addColorStop(0.3, `rgba(255, 176, 72, ${0.4 * strength})`);
  light.addColorStop(1, "rgba(255, 150, 50, 0)");
  c.save();
  c.translate(0, y * 0.35);
  c.scale(1, 0.65);
  c.fillStyle = light;
  c.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
  c.restore();
}

/** The light of one village, and where it lies. */
interface Village {
  readonly canvas: OffscreenCanvas;
  readonly x: number;
  readonly y: number;
}

/** How strongly each village glows, by how many of the houses are in it. */
function villageLights(houses: readonly Glowing[]): Map<number, number> {
  const count = new Map<number, number>();
  for (const { region } of houses) {
    count.set(region, (count.get(region) ?? 0) + 1);
  }
  const most = Math.max(...count.values());
  return new Map(
    [...count].map(([region, n]) => [region, 0.3 + 0.7 * Math.sqrt(n / most)]),
  );
}

export class Glow {
  /** The light on black, to be laid over the painting with "screen". */
  readonly canvas: OffscreenCanvas;
  readonly #c: Context;
  readonly #places: ReadonlyMap<string, Glowing>;
  /** The light of villages that was painted already. */
  readonly #villages = new Map<number, Village>();
  /** What glows now and what should, by the ID of a thing or the number of a village. */
  readonly #now = new Map<string | number, number>();
  #wanted: ReadonlyMap<string | number, number> = new Map();
  /** How strong the strongest light of a search is now. */
  #strongest = 0;
  #strongestWanted = 0;

  /** `form` is the painting's width by its height. */
  constructor(places: readonly Glowing[], form: number) {
    this.#places = new Map(places.map((place) => [place.id, place]));
    this.#c = canvasOf(Math.round(HEIGHT * form), HEIGHT);
    this.canvas = this.#c.canvas;
  }

  /** The strongest light of a search there is now, from 0 to 1. What one only points at doesn't count. */
  get strongest(): number {
    return this.#strongest;
  }

  /** Says what should glow for a search, and what for the pointer. */
  set(lights: readonly Light[], pointed?: string): void {
    const wanted = this.#wantedFor(lights);
    this.#strongestWanted = Math.max(0, ...wanted.values());
    if (pointed !== undefined && this.#places.has(pointed)) {
      wanted.set(pointed, Math.max(POINTED, wanted.get(pointed) ?? 0));
    }
    this.#wanted = wanted;
  }

  /** Where many houses should glow, their villages do instead, and only the brightest of them alone. */
  #wantedFor(lights: readonly Light[]): Map<string | number, number> {
    const houses = new Map<string, number>();
    for (const { id, strength } of lights) {
      if (!this.#places.has(id)) continue;
      houses.set(id, Math.min(1, Math.max(houses.get(id) ?? 0, strength)));
    }
    if (houses.size <= MANY) return new Map(houses);
    const lit = [...houses.keys()].map((id) => this.#places.get(id) as Glowing);
    const built = new Set(
      [...this.#places.values()].flatMap((p) => (p.isBuilt ? [p.region] : [])),
    );
    return new Map<string | number, number>([
      ...[...villageLights(lit)].filter(([region]) => built.has(region)),
      ...[...houses].filter(([, strength]) => strength >= 1),
    ]);
  }

  /** Lets the light go on toward what it should be, and says whether it still moved. */
  step(milliseconds: number): boolean {
    const go = 1 - Math.exp(-milliseconds / EASE);
    const eased = (from: number, to: number): number =>
      Math.abs(to - from) < 0.01 ? to : from + (to - from) * go;
    const strongest = eased(this.#strongest, this.#strongestWanted);
    let isMoving = strongest !== this.#strongest;
    this.#strongest = strongest;
    for (const id of new Set([...this.#now.keys(), ...this.#wanted.keys()])) {
      const from = this.#now.get(id) ?? 0;
      const next = eased(from, this.#wanted.get(id) ?? 0);
      isMoving ||= next !== from;
      if (next > 0) this.#now.set(id, next);
      else this.#now.delete(id);
    }
    if (isMoving) this.#paint();
    return isMoving;
  }

  #paint(): void {
    const c = this.#c;
    const { width, height } = this.canvas;
    c.globalCompositeOperation = "source-over";
    c.fillStyle = "#000";
    c.fillRect(0, 0, width, height);
    c.globalCompositeOperation = "lighter";
    for (const [id, strength] of this.#now) {
      if (typeof id === "number") {
        const { canvas, x, y } = this.#village(id);
        c.globalAlpha = strength;
        c.drawImage(canvas, x, y);
        c.globalAlpha = 1;
        continue;
      }
      const place = this.#places.get(id) as Glowing;
      pool(c, this.#inPixels(place, 2.6, 7), strength);
    }
  }

  /** A place in pixels of the light, its radius so many times larger but at least `least`. */
  #inPixels(
    { x, y, radius }: Glowing,
    times: number,
    least: number,
  ): Pick<Glowing, "x" | "y" | "radius"> {
    const { width, height } = this.canvas;
    return {
      x: x * width,
      y: y * height,
      radius: Math.max(radius * height * times, least),
    };
  }

  /** The light of a village: a soft pool round each of its houses, so that it never lies on an empty meadow between them. */
  #village(region: number): Village {
    const known = this.#villages.get(region);
    if (known !== undefined) return known;
    const pools = [...this.#places.values()]
      .filter((place) => place.isBuilt && place.region === region)
      .map((place) => this.#inPixels(place, 4, 13));
    const x = Math.floor(Math.min(...pools.map((p) => p.x - p.radius)));
    const y = Math.floor(Math.min(...pools.map((p) => p.y - p.radius)));
    const right = Math.max(...pools.map((p) => p.x + p.radius));
    const bottom = Math.max(...pools.map((p) => p.y + p.radius));
    const c = canvasOf(Math.ceil(right - x), Math.ceil(bottom - y));
    c.globalCompositeOperation = "lighter";
    for (const own of pools) {
      pool(c, { ...own, x: own.x - x, y: own.y - y }, 0.36);
    }
    const village = { canvas: c.canvas, x, y };
    this.#villages.set(region, village);
    return village;
  }
}
