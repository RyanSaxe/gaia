// The board itself: a school board that has been wiped many times. It stands still
// while the writing on it moves.

import { drawsFrom } from "@gaia/numbers";
import tall from "./assets/haze-tall.webp";
import wide from "./assets/haze-wide.webp";
import { type Context, channelsOf, contextOf, sheetOf } from "./sheet.ts";

const SLATE_CENTER = "#1d3235";
const SLATE_EDGE = "#122124";
const SLATE_CORNER = "#0d191c";
const CHALK = "#d4dfd6";
/** How strongly the wiped chalk haze lies there. Every letter still reads effortlessly. */
const STRENGTH = 0.42;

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
    // Aged studio slate: slightly warmer and lighter where chalk has been written and wiped, deeper in the corners.
    const radius = Math.hypot(width * 0.56, height * 0.58);
    const body = g.createRadialGradient(
      width * 0.48,
      height * 0.44,
      radius * 0.08,
      width * 0.5,
      height * 0.5,
      radius,
    );
    body.addColorStop(0, SLATE_CENTER);
    body.addColorStop(0.68, SLATE_EDGE);
    body.addColorStop(1, SLATE_CORNER);
    g.fillStyle = body;
    g.fillRect(0, 0, width, height);
    g.imageSmoothingQuality = "high";
    g.drawImage(hazes[width < height ? "tall" : "wide"], 0, 0, width, height);
    // Faint settled chalk dust just above the wooden chalk ledge.
    const dustH = Math.max(12, Math.round(height * 0.042));
    const dust = g.createLinearGradient(0, height - dustH, 0, height);
    dust.addColorStop(0, "rgba(226, 219, 198, 0)");
    dust.addColorStop(0.7, "rgba(226, 219, 198, 0.032)");
    dust.addColorStop(1, "rgba(232, 224, 202, 0.075)");
    g.fillStyle = dust;
    g.fillRect(0, height - dustH, width, dustH);
    g.fillStyle = grain;
    g.fillRect(0, 0, width, height);
    return canvas;
  };
}
