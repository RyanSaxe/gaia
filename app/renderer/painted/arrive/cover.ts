// The painter's canvas over whatever hangs on the easel, and how it is carried away.
// The owner of the easel says when (`easel/owner.ts`).

import type { CoverWith, HourLight, Leaving } from "../easel/owner.ts";
import type { Opening } from "../easel/piece.ts";
import { Ending } from "./ending.ts";
import type { Told } from "./brush/serve.ts";
import type { Painter } from "./painter.ts";

/** A picture that lies over the page, in real pixels from the upper left. */
export interface Hung {
  readonly canvas: HTMLCanvasElement;
  readonly x: number;
  readonly y: number;
}
/** The easel as the painter needs it. */
export interface Stand {
  /** What it is drawn on, over the whole window. */
  readonly canvas: HTMLCanvasElement;
  opening(): Opening;
  /** The lantern that hangs before the picture in the dark. It stays when the canvas is carried away. */
  lantern(light: HourLight): Hung | undefined;
}

/** The painter's own pixels for one spot he looked at. */
const FINE = 8;
/** Milliseconds the painted map footpath + X stays clearly visible before the first brush stroke sweeps over it (runs in parallel with look()). */
const TRAIL_SHOW_MS = 480;
/** The layers over the page: what stands round the canvas, the canvas, and the lantern. */
const LAYERS = { around: 5, canvas: 6, lantern: 7 } as const;

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
/** In pixels of the page. */
function layer<E extends HTMLElement>(it: E, box: Box, depth: number): E {
  it.style.cssText = `position:fixed;left:${box.x}px;top:${box.y}px;width:${box.width}px;height:${box.height}px;z-index:${depth};pointer-events:none`;
  document.body.append(it);
  return it;
}
/** A part of what a canvas shows. */
function copyOf(from: HTMLCanvasElement, box: Box): HTMLCanvasElement {
  const { x, y, width, height } = box;
  const copy = document.createElement("canvas");
  copy.width = width;
  copy.height = height;
  copy
    .getContext("2d")
    ?.drawImage(from, x, y, width, height, 0, 0, width, height);
  return copy;
}
const scaled = ({ x, y, width, height }: Box, byX: number, byY = byX): Box => ({
  x: x * byX,
  y: y * byY,
  width: width * byX,
  height: height * byY,
});

/** Gives the owner of an easel a painter. */
export const coverOf =
  (stand: Stand, painter: Painter): CoverWith =>
  (look, light) => {
    const { canvas: easel } = stand;
    const densityX = easel.width / innerWidth;
    const densityY = easel.height / innerHeight;
    const opening = stand.opening();
    const [left, right] = [opening.left, opening.right].map((share) =>
      Math.round(share * easel.width),
    ) as [number, number];
    const [top, bottom] = [opening.top, opening.bottom].map((share) =>
      Math.round(share * easel.height),
    ) as [number, number];
    // In real pixels, so that the painting meets the easel without a seam.
    const real = { x: left, y: top, width: right - left, height: bottom - top };
    const box = scaled(real, 1 / densityX, 1 / densityY);

    const frame = layer(document.createElement("div"), box, LAYERS.canvas);
    frame.append(painter.canvas);
    const hung = stand.lantern(light);
    const lantern: HTMLElement[] = [];
    if (hung !== undefined) {
      const { canvas: picture, x, y } = hung;
      const { width, height } = picture;
      const place = scaled({ x, y, width, height }, 1 / densityX, 1 / densityY);
      lantern.push(layer(picture, place, LAYERS.lantern));
    }

    painter.size({ width: box.width, height: box.height, density: densityX });
    let isGone = false;
    let isDry = false;
    /** What he was told before he had something to paint. */
    let told: Told = {};
    let isBegun = false;
    let wakeBeat: (() => void) | undefined;
    const beat = new Promise<void>((resolve) => {
      wakeBeat = resolve;
      setTimeout(resolve, TRAIL_SHOW_MS);
    });
    const tell = (now: Told): void => {
      told = { ...told, ...now };
      if (now.isEager) wakeBeat?.();
      if (isBegun) painter.tell(now);
    };
    const paint = async (): Promise<void> => {
      const [seen] = await Promise.all([look(opening), beat]);
      if (isGone) return;
      const { dry } = painter.paint({
        is: "place",
        seen,
        canvas: { width: seen.width * FINE, height: seen.height * FINE },
        onto: "picture",
        tint: [1, 1, 1],
      });
      isBegun = true;
      painter.tell(told);
      await dry;
    };

    const clear = (...more: readonly HTMLElement[]): void => {
      // He may be at the next picture by now, and that one stays.
      if (isGone) return;
      isGone = true;
      for (const it of [frame, ...lantern, ...more]) it.remove();
      painter.rest();
    };
    paint()
      // A painter who can't go on lets one through all the same.
      .catch((error: Error) => {
        console.error(`gaia: nobody paints: ${error.message}`);
      })
      .finally(() => {
        isDry = true;
      });
    return {
      get isDry(): boolean {
        return isDry;
      },
      ready: () => tell({ isReady: true }),
      hurry: () => tell({ isEager: true }),
      drop: () => clear(),
      melt: ({ isCalm, isHurried }): Leaving =>
        // The easel draws its lantern itself, just where this one is.
        new Ending({
          around: [],
          canvas: frame,
          isCalm,
          isHurried,
          isMelting: true,
          ended: () => clear(),
        }),
      leave({ isCalm, isHurried, onLeap }): Leaving {
        const window = { x: 0, y: 0, width: easel.width, height: easel.height };
        const around = copyOf(easel, window);
        around
          .getContext("2d")
          ?.clearRect(real.x, real.y, real.width, real.height);
        layer(
          around,
          scaled(window, 1 / densityX, 1 / densityY),
          LAYERS.around,
        );
        const under = copyOf(easel, real);
        under.style.cssText =
          "position:absolute;inset:0;width:100%;height:100%";
        frame.prepend(under);
        return new Ending({
          around: [around, ...lantern],
          canvas: frame,
          isCalm,
          isHurried,
          ...(onLeap !== undefined && { onLeap }),
          ended: () => clear(around),
        });
      },
    };
  };
