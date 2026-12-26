// The smaller copy of a map, which hangs on the wall of the start page.

/** The most pixels along its longer side, and how well its file keeps it, 0 to 1. */
const WALL = { long: 1600, quality: 0.86 } as const;

/** A painting that is small enough stays as it is. */
export async function smaller(painting: Blob): Promise<Blob> {
  const whole = await createImageBitmap(painting);
  const share = WALL.long / Math.max(whole.width, whole.height);
  if (share >= 1) {
    whole.close();
    return painting;
  }
  const picture = await createImageBitmap(whole, {
    resizeWidth: Math.round(whole.width * share),
    resizeHeight: Math.round(whole.height * share),
    resizeQuality: "high",
  });
  whole.close();
  const canvas = new OffscreenCanvas(picture.width, picture.height);
  canvas.getContext("bitmaprenderer")?.transferFromImageBitmap(picture);
  const { quality } = WALL;
  return canvas.convertToBlob({ type: "image/webp", quality });
}
