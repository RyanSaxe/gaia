// Lays a picture over a window that may show more than it holds.

interface Size {
  readonly width: number;
  readonly height: number;
}
export interface Box extends Size {
  readonly x: number;
  readonly y: number;
}
type Strip = readonly [from: number, length: number, to: number, long: number];

/** Along one side: the picture, and its first and last pixel as long as they have to be until the window ends. */
function stretched(
  pixels: number,
  start: number,
  length: number,
  window: number,
): Strip[] {
  const end = start + length;
  const whole: Strip = [0, pixels, start, length];
  // One pixel of the page over the edge, so that no seam shows.
  return [
    ...(start > 0 ? [[0, 1, 0, start + 1] as const] : []),
    ...(end < window
      ? [[pixels - 1, 1, end - 1, window - end + 1] as const]
      : []),
    whole,
  ];
}

/** Draws a picture into a box of the window. Past its edges it goes on as it is there. */
export function drawOver(
  g: CanvasRenderingContext2D,
  { picture, width, height }: Size & { readonly picture: CanvasImageSource },
  box: Box,
  window: Size,
): void {
  const across = stretched(width, box.x, box.width, window.width);
  const down = stretched(height, box.y, box.height, window.height);
  for (const [sx, wide, x, w] of across) {
    for (const [sy, high, y, h] of down) {
      g.drawImage(picture, sx, sy, wide, high, x, y, w, h);
    }
  }
}
