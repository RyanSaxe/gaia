// Draws the wall of the start room as it is seen from anywhere before it: what is
// painted in full light first, then the light, then the paintings in theirs.

import type { Inked } from "../board/words.ts";
import type { Box, View } from "./sights.ts";
import { boxAt, openingOf } from "./sights.ts";
import {
  type Lantern,
  type OnWall,
  lightLantern,
  standLantern,
} from "../arrive/room/lantern.ts";
import { PAINTED } from "../arrive/room/light.ts";
import { drawOver } from "../arrive/room/over.ts";
import type { PictureName, Pictures } from "./pictures.ts";
import { type Framed, SHELF, type Wall, nameUnder } from "./walls.ts";

type Context = CanvasRenderingContext2D;
interface Size {
  readonly width: number;
  readonly height: number;
}
/** A part of the wall in meters, from its lower left. */
interface Part extends Size {
  readonly x: number;
  readonly y: number;
}

/** Where the picture of the slate from close by lies round the middle of the slate, whose width it has in meters. */
const NEAR = { x: -0.6, y: 0.4, width: 1.22, height: 1.05, slate: 0.46 };
/** What stands on the shelf, round its middle. */
const THINGS = {
  brushes: { x: -0.2, y: 0.56, width: 0.4, height: 0.54 },
  tubes: { x: -0.12, y: 0.56, width: 0.24, height: 0.18 },
} as const;
const SLATE = { x: -0.34, y: 0.54, width: 0.68, height: 0.52, slate: 0.46 };

/** A frame as it was painted: how far its picture reaches past it on every side, and how wide it is, in meters. Its middle is stretched. */
interface Mold extends Size {
  readonly frame: number;
  readonly left: number;
  readonly below: number;
  readonly above: number;
}
const MOLDS = {
  frame: {
    width: 1.6,
    height: 1.12,
    frame: 0.052,
    left: 0.148,
    below: 0.16,
    above: 0.156,
  },
  canvas: {
    width: 1.6,
    height: 0.98,
    frame: 0.04,
    left: 0.16,
    below: 0.08,
    above: 0.145,
  },
} as const satisfies Readonly<Record<string, Mold>>;
/** The gilt inside a frame, in meters. */
const GILT = 0.012;

/** How dark the frame makes the edge of a picture, and over how many meters that is gone. It is wider where the light comes from. */
const RIM = { dark: 0.24, near: 0.0214, far: 0.0071 } as const;
const COAL = 0.92;
/** How far the slate leans to its side, in radians. */
export const SLANT = 0.022;

/** What hangs in a frame. */
export interface Hung {
  readonly picture: CanvasImageSource;
  readonly name: Inked;
}
export interface Lights {
  readonly wall: CanvasImageSource;
  readonly picture: CanvasImageSource;
  readonly near: CanvasImageSource;
  readonly lantern: Lantern;
  /** How much of the light comes from the lantern, 0 to 1. */
  readonly dark: number;
}
export interface Scene {
  readonly wall: Wall;
  readonly pictures: Pictures;
  readonly lights: Lights;
  readonly hung: readonly Hung[];
  /** What stands on the bare canvas, and what is written on the slate. */
  readonly canvas: Inked;
  readonly slate: CanvasImageSource;
}
export interface Look {
  readonly view: View;
  /** How much of the slate is seen from close by, 0 to 1. */
  readonly near: number;
  /** How much of the words is there, 0 to 1. They go when one goes up to something. */
  readonly words: number;
}

/** Where a word stands: its middle, its line, and the height of an x. */
interface Word {
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

function sizeOf(picture: CanvasImageSource): readonly [number, number] {
  if (picture instanceof HTMLImageElement) {
    return [picture.naturalWidth, picture.naturalHeight];
  }
  const { width, height } = picture as HTMLCanvasElement;
  return [width, height];
}
/** A part of the wall round a slate of the usual width, for one as wide as `own`. Its foot stays on the shelf. */
function grownFrom(part: Part & { readonly slate: number }, own: Framed): Part {
  const k = own.width / part.slate;
  return {
    x: own.x + part.x * k,
    y: SHELF + (part.y - SHELF) * k,
    width: part.width * k,
    height: part.height * k,
  };
}
/** Three parts of a line: its ends keep their size and the middle takes the rest. */
const cutIn3 = (
  from: number,
  length: number,
  first: number,
  last: number,
): readonly (readonly [number, number])[] => [
  [from, first],
  [from + first, length - first - last],
  [from + length - last, last],
];

export class Drawing {
  readonly #g: Context;
  readonly #scene: Scene;
  #view: View = { x: 0, y: 0, scale: 1 };
  #window: Size = { width: 1, height: 1 };

  constructor(g: Context, scene: Scene) {
    this.#g = g;
    this.#scene = scene;
  }

  /** `window` is in pixels of the page, as the context counts. */
  draw(window: Size, { view, near, words }: Look): void {
    const g = this.#g;
    const { wall, pictures, lights, hung } = this.#scene;
    this.#view = view;
    this.#window = window;
    g.imageSmoothingQuality = "high";
    this.#overAll(pictures.wall);
    for (const own of wall.paintings) this.#frame("frame", own);
    this.#frame("canvas", wall.canvas);
    for (const name of ["brushes", "tubes"] as const) {
      const at = wall[name];
      if (at !== undefined) this.#thing(name, at);
    }
    const lantern = { x: wall.lantern, share: lights.dark };
    standLantern(g, lights.lantern, this.#onWall, lantern);
    this.#onCanvas(words);
    this.#slate(wall.slate, pictures.slate, pictures.slateShade);
    g.globalCompositeOperation = "multiply";
    this.#overAll(lights.wall);
    g.globalCompositeOperation = "source-over";
    this.#names(words);
    for (const [i, own] of wall.paintings.entries()) {
      const picture = hung[i]?.picture;
      if (picture) this.#painting(picture, own);
    }
    if (near > 0) this.#near(near);
    lightLantern(g, this.#onWall, lantern);
  }

  #box(part: Part): Box {
    return boxAt(this.#view, this.#window, part);
  }
  #put(picture: CanvasImageSource, part: Part): void {
    const { x, y, width, height } = this.#box(part);
    this.#g.drawImage(picture, x, y, width, height);
  }

  /** Lays a picture of all that is painted over the window. Past its edges it goes on as it is there. */
  #overAll(picture: CanvasImageSource): void {
    const [width, height] = sizeOf(picture);
    const box = this.#box(PAINTED);
    drawOver(this.#g, { picture, width, height }, box, this.#window);
  }

  #frame(name: "frame" | "canvas", own: Framed): void {
    const { pictures } = this.#scene;
    const mold = MOLDS[name];
    const k = own.frame / mold.frame;
    const edge = mold.frame + GILT;
    const outer = {
      x: own.x - own.width / 2 - own.frame - mold.left * k,
      y: own.y - mold.below * k,
      width: own.width + 2 * (own.frame + mold.left * k),
      height: own.height + 2 * own.frame + (mold.below + mold.above) * k,
    };
    for (const picture of [pictures[`${name}Shade`], pictures[name]]) {
      const fine = picture.naturalWidth / mold.width;
      const { x, y, width, height } = this.#box(outer);
      const { scale } = this.#view;
      const [left, above, below] = [mold.left, mold.above, mold.below].map(
        (v) => v + edge,
      ) as [number, number, number];
      const fromX = cutIn3(0, picture.naturalWidth, left * fine, left * fine);
      const fromY = cutIn3(
        0,
        picture.naturalHeight,
        above * fine,
        below * fine,
      );
      const by = k * scale;
      const toX = cutIn3(x, width, left * by, left * by);
      const toY = cutIn3(y, height, above * by, below * by);
      for (const [j, [sy, sh]] of fromY.entries()) {
        for (const [i, [sx, sw]] of fromX.entries()) {
          const [dx, dw] = toX[i] as readonly [number, number];
          const [dy, dh] = toY[j] as readonly [number, number];
          this.#g.drawImage(picture, sx, sy, sw, sh, dx, dy, dw, dh);
        }
      }
    }
  }

  #thing(name: keyof typeof THINGS, at: number): void {
    const part = THINGS[name];
    const shade: PictureName = `${name}Shade`;
    for (const picture of [shade, name] as const) {
      this.#put(this.#scene.pictures[picture], { ...part, x: at + part.x });
    }
  }

  #slate(own: Framed, ...pictures: readonly HTMLImageElement[]): void {
    const part = grownFrom(SLATE, own);
    for (const picture of pictures.toReversed()) this.#put(picture, part);
    const { x, y, width, height } = this.#box({
      x: own.x - own.width / 2,
      y: own.y + own.frame,
      width: own.width,
      height: own.height,
    });
    const g = this.#g;
    g.save();
    g.translate(x + width / 2, y + height / 2);
    g.rotate(-SLANT);
    g.drawImage(this.#scene.slate, -width / 2, -height / 2, width, height);
    g.restore();
  }

  /** The names below the paintings, in colors that have the light already. */
  #names(share: number): void {
    const g = this.#g;
    const { wall, hung } = this.#scene;
    g.globalAlpha = share;
    for (const [i, own] of wall.paintings.entries()) {
      const { size, line } = nameUnder(own);
      const name = hung[i]?.name;
      if (name) this.#word(name, { x: own.x, y: line, size });
    }
    g.globalAlpha = 1;
  }
  /** What stands on the bare canvas. */
  #onCanvas(share: number): void {
    const g = this.#g;
    const { wall, canvas } = this.#scene;
    const { x, y, width, height } = openingOf(wall.canvas);
    g.globalAlpha = share * COAL;
    this.#word(canvas, {
      x: x + width / 2,
      y: y + 0.46 * height,
      size: 0.085 * height,
    });
    g.globalAlpha = 1;
  }
  #word({ canvas, x, y, width, size }: Inked, at: Word): void {
    const [left, line] = this.#at(at.x, at.y);
    const k = (at.size * this.#view.scale) / size;
    this.#g.drawImage(
      canvas,
      left - (x + width / 2) * k,
      line - y * k,
      canvas.width * k,
      canvas.height * k,
    );
  }
  #at(x: number, y: number): readonly [number, number] {
    const box = this.#box({ x, y, width: 0, height: 0 });
    return [box.x, box.y];
  }

  /** A painting lies in the light that comes to its place, and its frame throws a little shade on it. */
  #painting(picture: CanvasImageSource, own: Framed): void {
    const g = this.#g;
    const { x, y, width, height } = this.#box(openingOf(own));
    g.save();
    g.beginPath();
    g.rect(x, y, width, height);
    g.clip();
    g.drawImage(picture, x, y, width, height);
    g.globalCompositeOperation = "multiply";
    this.#overAll(this.#scene.lights.picture);
    g.globalCompositeOperation = "source-over";
    const { scale } = this.#view;
    const [near, far] = [RIM.near * scale * 3, RIM.far * scale * 3];
    for (const [x1, y1, dx, dy] of [
      [x, y, near, 0],
      [x, y, 0, near],
      [x + width, y, -far, 0],
      [x, y + height, 0, -far],
    ] as const) {
      const shade = g.createLinearGradient(x1, y1, x1 + dx, y1 + dy);
      for (const step of [0, 0.15, 0.33, 0.6, 1]) {
        const dark = step === 1 ? 0 : RIM.dark * Math.exp(-3 * step);
        shade.addColorStop(step, `rgb(8 10 6 / ${dark})`);
      }
      g.fillStyle = shade;
      g.fillRect(x, y, width, height);
    }
    g.restore();
  }

  #near(share: number): void {
    const g = this.#g;
    const { wall, pictures, lights } = this.#scene;
    const part = grownFrom(NEAR, wall.slate);
    const { x, y, width, height } = this.#box(part);
    g.save();
    g.globalAlpha = share;
    g.drawImage(pictures.near, x, y, width, height);
    g.beginPath();
    g.rect(x, y, width, height);
    g.clip();
    g.globalCompositeOperation = "multiply";
    this.#overAll(lights.near);
    g.restore();
  }

  get #onWall(): OnWall {
    return { at: (x, y) => this.#at(x, y), scale: this.#view.scale };
  }
}
