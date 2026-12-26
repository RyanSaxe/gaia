// Which texture unit each picture that a shader reads lies in. The pictures of the
// whole frame keep their units, so they are bound once and not for every draw.

export const UNITS = {
  uNoise: 1,
  uShadow: 2,
  uBrush: 3,
  uPalettes: 5,
  uShadowB: 6,
  uOccPyr: 8,
  uPartMarks: 9,
  uPartHeaders: 10,
  uDry: 11,
  uLamps: 12,
  uCloudTex: 13,
  uPalMap: 14,
  uSky: 15,
  uShadeSpan: 18,
} as const;

/** Where a program finds pictures of its own, the first in the first. Nobody may count on what another left here. */
export const OWN = [4, 7, 16, 17, 19, 20, 21, 22, 23] as const;
