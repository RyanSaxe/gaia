// The settled looks of a day. The sun stands on the same side all day, because parts
// paint their lit sides once, so an hour may change without building anything again.

import type { Colors } from "./colors.ts";
import type { Ramp } from "./country.ts";

/** The colors of a sky, from the horizon up, and those of its clouds. */
export interface SkyLook<Color> {
  readonly low: Color;
  readonly mid: Color;
  readonly high: Color;
  /** What the land far off melts into. */
  readonly veil: Color;
  /** The side of the light, and how strongly it glows. */
  readonly glow: Color;
  readonly glowK: number;
  /** Clouds, from shade to light. */
  readonly shade: Color;
  readonly half: Color;
  readonly lit: Color;
  readonly top: Color;
}

/** The air of a country or an hour. */
export interface AirLook<Color> {
  /** The color of mist. */
  readonly air: Color;
  /** What mist turns to toward the light, and how far. */
  readonly glow: Color;
  readonly glowK: number;
  /** How bright shade is. */
  readonly ambient: number;
  readonly sky: SkyLook<Color>;
}

interface HourLook extends AirLook<number> {
  /** How much sun a face still takes that stands edge-on to it. */
  readonly fill: number;
  /** What it does to lights and to shades, by red, green and blue. */
  readonly warm: readonly [number, number, number];
  readonly cool: readonly [number, number, number];
  /** How far its own air covers a country's. */
  readonly rules: number;
  /** The thickest its air may be, so that dusk never drowns a tower's foot. */
  readonly thickest?: number;
  /** The color of light that passes through leaves and comes back from lawns. */
  readonly beam: readonly [number, number, number];
  /** How many stars come out, 0 to 1. */
  readonly stars: number;
  /** The light of the darkest colors, 0 to 255, is held near this, or night would turn them black. */
  readonly least?: number;
  /** Ramps that shine by themselves. */
  readonly shining?: Partial<Readonly<Record<Ramp, Colors>>>;
}

// A lit pane is one warm glow, a little deeper at its edges: a wide range would bring the day's reflections back as smoke.
const PANE = [0xe2a653, 0xe9b05b, 0xefbd67, 0xf5cb78, 0xfadc90, 0xfff0bc];
const LAMPLIGHT = {
  lamp: [0x9a5a2c, 0xc8803a, 0xe8a64c, 0xf6c668, 0xfddc8c, 0xfff0bc],
  glass: PANE,
  glassHigh: PANE,
  glassLow: PANE,
  // The room behind an open window keeps more of its form.
  room: [0x7a4826, 0xb87234, 0xdf9f4e, 0xf2c46c, 0xfadb90, 0xfff0bc],
} as const;

export const HOURS = {
  noon: {
    fill: 0.34,
    air: 0x6cb0a4,
    glow: 0xd6e6b8,
    glowK: 0.3,
    ambient: 0.27,
    warm: [1.03, 1, 0.94],
    cool: [1, 1, 1],
    sky: {
      low: 0xb4dcd2,
      mid: 0x4eacbe,
      high: 0x1a82a6,
      veil: 0xcfe6e2,
      glow: 0xdcebd2,
      glowK: 0.25,
      shade: 0x74aabf,
      half: 0xa3c2ca,
      lit: 0xccd6cd,
      top: 0xf0ecda,
    },
    rules: 0,
    beam: [1, 1, 1],
    stars: 0,
  },
  late: {
    fill: 0.47,
    air: 0x9cbfa8,
    glow: 0xffdc98,
    glowK: 0.75,
    ambient: 0.31,
    warm: [1.13, 0.96, 0.72],
    cool: [1.05, 0.95, 0.94],
    sky: {
      low: 0xf3dcb0,
      mid: 0x9cc4bc,
      high: 0x4688a8,
      veil: 0xf4dcc0,
      glow: 0xffd890,
      glowK: 0.6,
      shade: 0x8fa9b8,
      half: 0xc8c2bc,
      lit: 0xf8dfb6,
      top: 0xfff0cc,
    },
    rules: 0.6,
    beam: [1, 1, 1],
    stars: 0,
  },
  morning: {
    fill: 0.4,
    air: 0x8cc0b8,
    glow: 0xf4e8c0,
    glowK: 0.5,
    ambient: 0.3,
    warm: [1.05, 1, 0.9],
    cool: [0.96, 1, 1.06],
    sky: {
      low: 0xdcead8,
      mid: 0x86c6d0,
      high: 0x3a96ba,
      veil: 0xeaf0e4,
      glow: 0xfaeccb,
      glowK: 0.5,
      shade: 0x94b8c6,
      half: 0xc0d4d4,
      lit: 0xebebdc,
      top: 0xfdf6e4,
    },
    rules: 0.4,
    beam: [1, 1, 1],
    stars: 0,
  },
  dusk: {
    fill: 0.5,
    air: 0x8f86ac,
    glow: 0xffb27c,
    glowK: 0.8,
    ambient: 0.3,
    warm: [1.02, 0.8, 0.68],
    cool: [0.84, 0.85, 0.99],
    sky: {
      low: 0xf8c89c,
      mid: 0xb698b6,
      high: 0x465e98,
      veil: 0xf4b8a4,
      glow: 0xffc080,
      glowK: 0.75,
      shade: 0x6e6c9c,
      half: 0xb287a2,
      lit: 0xf2ae90,
      top: 0xffdcae,
    },
    rules: 0.8,
    thickest: 0.0045,
    beam: [1, 0.55, 0.4],
    stars: 0.15,
    shining: LAMPLIGHT,
  },
  /** The sun has just gone or has not yet come: no shadow anywhere, a rose band low down and deep clear blue over it. */
  blue: {
    fill: 0.46,
    air: 0x5c6e9e,
    glow: 0xd89a9c,
    glowK: 0.55,
    ambient: 0.34,
    warm: [0.66, 0.68, 0.84],
    cool: [0.68, 0.74, 0.96],
    sky: {
      low: 0xc79cae,
      mid: 0x5a6fa8,
      high: 0x213d7a,
      veil: 0x8f8ab6,
      glow: 0xf0a88c,
      glowK: 0.75,
      shade: 0x3f5084,
      half: 0x66699c,
      lit: 0x9a83aa,
      top: 0xc8a2b4,
    },
    rules: 0.85,
    thickest: 0.0045,
    beam: [0.4, 0.38, 0.46],
    stars: 0.4,
    shining: LAMPLIGHT,
  },
  /** First light: cooler and cleaner than dusk, peach over lilac. */
  dawn: {
    fill: 0.48,
    air: 0xa3a0bc,
    glow: 0xffc4a0,
    glowK: 0.75,
    ambient: 0.31,
    warm: [1.03, 0.87, 0.8],
    cool: [0.82, 0.9, 1.04],
    sky: {
      low: 0xfbd2b2,
      mid: 0xb9b4cf,
      high: 0x5587ba,
      veil: 0xf0c4c2,
      glow: 0xffd09c,
      glowK: 0.75,
      shade: 0x7a84b0,
      half: 0xbb9ab4,
      lit: 0xf6bfa6,
      top: 0xffe4c2,
    },
    rules: 0.75,
    thickest: 0.0045,
    beam: [1, 0.68, 0.54],
    stars: 0.04,
  },
  night: {
    fill: 0.36,
    air: 0x2e5c80,
    glow: 0x86a8c0,
    glowK: 0.3,
    ambient: 0.34,
    warm: [0.43, 0.57, 0.77],
    cool: [0.58, 0.66, 0.88],
    sky: {
      low: 0x426c90,
      mid: 0x20457a,
      high: 0x122a5c,
      veil: 0x4c7494,
      glow: 0x7c9cb8,
      glowK: 0.3,
      shade: 0x2a4874,
      half: 0x456690,
      lit: 0x4e6c92,
      top: 0x7690aa,
    },
    rules: 0.85,
    thickest: 0.0045,
    beam: [0.12, 0.2, 0.34],
    stars: 1,
    least: 36,
    shining: LAMPLIGHT,
  },
} as const satisfies Readonly<Record<string, HourLook>>;

export type Hour = keyof typeof HOURS;
export const lookOf = (hour: Hour): HourLook => HOURS[hour];
