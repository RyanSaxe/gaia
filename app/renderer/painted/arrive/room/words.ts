// The color of a sentence on the wall of the painter's room.

import type { Light } from "./hours.ts";

const DARK: Light = [40, 34, 26];
const BRIGHT: Light = [250, 246, 238];

/** How bright a color is to the eye, 0 to 1. */
const brightness = (color: Light): number => {
  const [r, g, b] = color.map((v) => (Math.min(255, v) / 255) ** 2.2) as [
    number,
    number,
    number,
  ];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** How far two colors stand out from each other. 1 is not at all, and from about 3 on large words are easy to read. */
export function contrast(a: Light, b: Light): number {
  const [one, other] = [brightness(a) + 0.05, brightness(b) + 0.05];
  return Math.max(one, other) / Math.min(one, other);
}

/** The color for words, dark or bright, whichever stands out more from a wall. */
export const wordsOn = (wall: Light): Light =>
  contrast(DARK, wall) > contrast(BRIGHT, wall) ? DARK : BRIGHT;
