// A picture of smooth chances that every shader reads instead of reckoning noise.

import { clamp, tiledFbm } from "@gaia/numbers";

export const NOISE = 256;
const OCTAVES = 5;

/** For each channel how many swells lie side by side, and where on the noise it begins. */
const CHANNELS = [
  { swells: 4, from: 0 },
  { swells: 8, from: 3 },
  { swells: 16, from: 5 },
  { swells: 6, from: 9 },
] as const;

/** `NOISE` by `NOISE` pixels of four bytes. It can be laid side by side without a seam. */
export function noisePicture(): Uint8Array {
  const bytes = new Uint8Array(NOISE * NOISE * CHANNELS.length);
  for (const [k, { swells, from }] of CHANNELS.entries()) {
    const sheet = tiledFbm(NOISE, OCTAVES, swells, from);
    for (let i = 0; i < sheet.length; i++) {
      // The values of noise gather about their middle, so they are drawn apart.
      const v = ((sheet[i] as number) - 0.5) * 1.8 + 0.5;
      bytes[i * CHANNELS.length + k] = clamp(v) * 255;
    }
  }
  return bytes;
}
