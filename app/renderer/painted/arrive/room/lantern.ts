// The lantern that stands on the shelf after dark, in the painter's room and in the
// start room alike, and the shine round its glass.

import lampPicture from "./assets/lamp.webp";
import lanternPicture from "./assets/lantern.webp";
import lanternShade from "./assets/lantern-shade.webp";
import type { Shine } from "./light.ts";

/** What its pictures show, in meters from its middle and from the floor. */
const PART = { x: -0.2, y: 0.56, width: 0.4, height: 0.46 } as const;
/** The middle of its flame above the floor. */
const FLAME = 0.724;
/** The flame, its glass and the air round it: how far they shine in meters, how strongly, and in what color. */
const SHINE = [
  { reach: 0.045, strong: 0.95, color: "255 240 206" },
  { reach: 0.1, strong: 0.6, color: "255 206 112" },
  { reach: 0.5, strong: 0.24, color: "255 170 72" },
] as const;

export interface Lantern {
  readonly picture: HTMLImageElement;
  readonly shade: HTMLImageElement;
  /** Its light on the wall (`light.ts`). */
  readonly light: Shine;
}

export async function pictureAt(url: string): Promise<HTMLImageElement> {
  const picture = new Image();
  picture.src = url;
  await picture.decode();
  return picture;
}
/** The numbers of a small picture of light. */
export async function shineAt(url: string): Promise<Shine> {
  const picture = await pictureAt(url);
  const { naturalWidth: width, naturalHeight: height } = picture;
  const g = new OffscreenCanvas(width, height).getContext("2d");
  if (g === null) throw new Error("A canvas gave nothing to draw on.");
  g.drawImage(picture, 0, 0);
  return g.getImageData(0, 0, width, height);
}

export async function bringLantern(): Promise<Lantern> {
  const [picture, shade, light] = await Promise.all([
    pictureAt(lanternPicture),
    pictureAt(lanternShade),
    shineAt(lampPicture),
  ]);
  return { picture, shade, light };
}

/** Where a place on the wall lies on a drawing, and how many pixels a meter has there. */
export interface OnWall {
  readonly at: (x: number, y: number) => readonly [x: number, y: number];
  readonly scale: number;
}

/** Stands it on the shelf at `x`. `share` is how much of it is there, 0 to 1. The light is laid over it later. */
export function standLantern(
  g: CanvasRenderingContext2D,
  { picture, shade }: Lantern,
  { at, scale }: OnWall,
  { x, share }: { readonly x: number; readonly share: number },
): void {
  if (share === 0) return;
  const [left, top] = at(x + PART.x, PART.y + PART.height);
  g.save();
  g.globalAlpha = share;
  for (const own of [shade, picture]) {
    g.drawImage(own, left, top, PART.width * scale, PART.height * scale);
  }
  g.restore();
}

/** Lets its glass shine, once the light of the room lies on everything. */
export function lightLantern(
  g: CanvasRenderingContext2D,
  { at, scale }: OnWall,
  { x, share }: { readonly x: number; readonly share: number },
): void {
  if (share === 0) return;
  const [left, top] = at(x, FLAME);
  g.save();
  g.globalCompositeOperation = "screen";
  for (const { reach, strong, color } of SHINE) {
    const far = reach * scale;
    const shine = g.createRadialGradient(left, top, 0, left, top, far);
    shine.addColorStop(0, `rgb(${color} / ${strong * share})`);
    shine.addColorStop(0.4, `rgb(${color} / ${0.45 * strong * share})`);
    shine.addColorStop(1, `rgb(${color} / 0)`);
    g.fillStyle = shine;
    g.fillRect(left - far, top - far, 2 * far, 2 * far);
  }
  g.restore();
}
