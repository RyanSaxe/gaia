// The board itself: a school board that has been wiped many times. It stands still
// while the writing on it moves.

import { drawsFrom } from "@gaia/numbers";
import tall from "./assets/haze-tall.webp";
import wide from "./assets/haze-wide.webp";
import { type Context, channelsOf, contextOf, sheetOf } from "./sheet.ts";

const SLATE = "#1a3338";
const CHALK = "#c8d9d1";
/** How strongly the haze lies there. Every letter has to read as on a plain color. */
const STRENGTH = 0.38;

/** Old chalk on a wide board and on a tall one, white where it is thick. The pictures are stretched to their whole range, and `most` is how thick their white is. */
const HAZES = {
  wide: { url: wide, most: 117 / 255 },
  tall: { url: tall, most: 106 / 255 },
};
type Form = keyof typeof HAZES;
type Hazes = Readonly<Record<Form, HTMLCanvasElement>>;

/** The picture of a haze as chalk that covers more or less. */
async function hazeOf(form: Form): Promise<HTMLCanvasElement> {
  const { url, most } = HAZES[form];
  const image = new Image();
  image.src = url;
  await image.decode();
  const { canvas, g } = sheetOf(image.width, image.height);
  g.drawImage(image, 0, 0);
  const pixels = g.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = pixels;
  const chalk = channelsOf(CHALK);
  for (let i = 0; i < data.length; i += 4) {
    data[i + 3] = (data[i] as number) * most * STRENGTH;
    data.set(chalk, i);
  }
  g.putImageData(pixels, 0, 0);
  return canvas;
}

/** The fine grain of the slate, without which the haze would show in steps. */
function grainFor(g: Context): CanvasPattern {
  const size = 256;
  const { canvas, g: grain } = sheetOf(size, size);
  const dots = grain.createImageData(size, size);
  const draw = drawsFrom(7);
  for (let i = 0; i < dots.data.length; i += 4) {
    dots.data.fill(draw() < 0.5 ? 0 : 230, i, i + 3);
    dots.data[i + 3] = draw() * 9;
  }
  grain.putImageData(dots, 0, 0);
  const pattern = g.createPattern(canvas, "repeat");
  if (pattern === null) throw new Error("The slate got no grain.");
  return pattern;
}

export type PaintSlate = (width: number, height: number) => HTMLCanvasElement;

/** Brings what a slate is painted from. A board opens only once it is there, or it would change before one's eyes. */
export async function bringSlate(): Promise<PaintSlate> {
  const [wideHaze, tallHaze] = await Promise.all([
    hazeOf("wide"),
    hazeOf("tall"),
  ]);
  const hazes: Hazes = { wide: wideHaze, tall: tallHaze };
  const grain = grainFor(contextOf(document.createElement("canvas")));
  // Each board is a new one, since its letters are painted onto it.
  return (width, height) => {
    const canvas = document.createElement("canvas");
    Object.assign(canvas, { width, height });
    const g = contextOf(canvas);
    g.fillStyle = SLATE;
    g.fillRect(0, 0, width, height);
    g.imageSmoothingQuality = "high";
    g.drawImage(hazes[width < height ? "tall" : "wide"], 0, 0, width, height);
    g.fillStyle = grain;
    g.fillRect(0, 0, width, height);
    return canvas;
  };
}
