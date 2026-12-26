// The light and dark of the map. From the air a world is blue and flat, and each has
// its own lightness. These steps lift the haze off it and bring its darks, middle and
// lights to where a painting has them, so that no world comes out murky or pale.

import { clamp, smooth } from "@gaia/numbers";
import { type Pixels, lightnessAt, lightnessOf } from "./pixels.ts";

/** The haze between the eye and the land: its color, and how much of the picture it is. */
const AIR = [0.4, 0.66, 0.68] as const;
const VEIL = 0.2;
/** Points of the curve that is laid over light and dark. */
const POINTS = 1024;

/** How much lighter or darker each lightness becomes, from 0 to 1 in even steps. */
function evenCurve(): Float32Array {
  return Float32Array.from({ length: POINTS }, (_, i) => {
    const light = i / (POINTS - 1);
    const steep = smooth(0, 1, clamp((light - 0.1) / 0.78)) * 0.86 + 0.06;
    return (light + (steep - light) * 0.16) / Math.max(light, 0.03);
  });
}

/** Lifts the haze off a picture, warms its lights and cools its darks. */
export function liftHaze({ data }: Pixels): void {
  const curve = evenCurve();
  const clear = (at: number, c: 0 | 1 | 2): number =>
    Math.max(0, ((data[at + c] as number) / 255 - AIR[c] * VEIL) / (1 - VEIL));
  for (let at = 0; at < data.length; at += 4) {
    let [r, g, b] = [clear(at, 0), clear(at, 1), clear(at, 2)];
    let light = lightnessOf(r, g, b);
    const high = smooth(0.38, 0.75, light);
    const low = smooth(0.42, 0.15, light);
    r = (light + (r - light) * 1.1) * (1 + high * 0.1) * (1 - low * 0.1);
    g = (light + (g - light) * 1.1) * (1 + high * 0.045) * (1 - low * 0.05);
    b = (light + (b - light) * 1.1) * (1 - high * 0.06);
    light = clamp(lightnessOf(r, g, b));
    const more = curve[Math.round(light * (POINTS - 1))] as number;
    const dark = smooth(0.42, 0.12, light * more);
    const pale = smooth(0.48, 0.82, light * more);
    r *= more * (1 - dark * 0.16) * (1 + pale * 0.05);
    g *= more * (1 - dark * 0.05) * (1 + pale * 0.02);
    b *= more * (1 - pale * 0.05);
    // Meadows far away turn to mint. They get a little red for some of their blue.
    const mint = clamp((Math.min(g, b) - r) * 2.2) * clamp(1 - (b - g) * 9);
    data[at] = 255 * (r + mint * 0.03);
    data[at + 1] = 255 * g;
    data[at + 2] = 255 * (b - mint * 0.05);
  }
}

/** The shares of a picture that are darker than its darks, its middle and its lights, and how light those are in a good painting. */
const SHARES = [0.05, 0.5, 0.95] as const;
const GOAL = [0.34, 0.52, 0.785] as const;
/** The darkest there is in a good painting. */
const DEEPEST = 0.12;
/** The most that the colors of a picture differ from gray, on average. */
const LOUD = 0.33;
/** Only every fourth pixel is counted. */
const COUNTED = 16;

/** A smooth curve through points that never turns back (Fritsch and Carlson), at every whole number from 0 to 255. */
function curveThrough(
  from: readonly number[],
  to: readonly number[],
): (x: number) => number {
  const last = from.length - 1;
  const gap = (i: number): number =>
    Math.max(1, (from[i + 1] as number) - (from[i] as number));
  const rises = from
    .slice(1)
    .map((_, i) => ((to[i + 1] as number) - (to[i] as number)) / gap(i));
  const slopes = from.map((_, i) => {
    const before = rises[Math.max(0, i - 1)] as number;
    const after = rises[Math.min(last - 1, i)] as number;
    if (i === 0 || i === last) return before;
    return (2 * before * after) / (before + after);
  });
  return (x) => {
    const next = from.findIndex((v, i) => i > 0 && x <= v);
    const i = next < 0 ? last - 1 : next - 1;
    const t = Math.min(1, (x - (from[i] as number)) / gap(i));
    const [square, cube] = [t * t, t * t * t];
    return (
      (2 * cube - 3 * square + 1) * (to[i] as number) +
      (cube - 2 * square + t) * gap(i) * (slopes[i] as number) +
      (3 * square - 2 * cube) * (to[i + 1] as number) +
      (cube - square) * gap(i) * (slopes[i + 1] as number)
    );
  };
}

/** The lightness, 0 to 255, below which each share of a picture lies. */
function levelsOf({ data }: Pixels, shares: readonly number[]): number[] {
  const count = new Float64Array(256);
  let all = 0;
  for (let at = 0; at < data.length; at += COUNTED) {
    const level = Math.round(lightnessAt(data, at));
    count[level] = (count[level] as number) + 1;
    all++;
  }
  return shares.map((share) => {
    let sum = 0;
    const level = count.findIndex((n) => (sum += n) >= share * all);
    return level < 0 ? 255 : level;
  });
}

/** Brings the darks, the middle and the lights of a picture to where they lie in a good painting. */
export function balanceLight(picture: Pixels): void {
  const { data } = picture;
  const curve = curveThrough(
    [0, ...levelsOf(picture, SHARES), 255],
    [DEEPEST, ...GOAL, 1].map((v) => v * 255),
  );
  const gains = Float32Array.from(
    { length: 256 },
    (_, level) => curve(level) / Math.max(4, level),
  );
  const gainAt = (light: number): number => gains[Math.round(light)] as number;
  // Light that is brought up brings the colors up with it, so they may have to grow calmer.
  let loud = 0;
  let all = 0;
  for (let at = 0; at < data.length; at += COUNTED) {
    const [r = 0, g = 0, b = 0] = data.subarray(at, at + 3);
    const range = Math.max(r, g, b) - Math.min(r, g, b);
    loud += range * gainAt(lightnessOf(r, g, b));
    all++;
  }
  const calm = Math.min(1, (LOUD * 255 * all) / loud);
  for (let at = 0; at < data.length; at += 4) {
    const light = lightnessAt(data, at);
    const gain = gainAt(light);
    const color = gain * calm;
    const gray = light * (gain - color);
    for (let c = 0; c < 3; c++) {
      data[at + c] = (data[at + c] as number) * color + gray;
    }
  }
}
