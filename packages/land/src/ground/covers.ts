// What covers open ground, and what care does to it. This file is the whole character
// of the ground: plants/ only knows how to paint each thing named here, and grow/
// where to put it.

import type { Ramp } from "@gaia/palettes";

/** The words of the plan for a region's ground, and `alpine`, the thin turf that high rocky land wears instead of short turf. */
export const COVERS = [
  "tall-meadow",
  "short-turf",
  "moss-floor",
  "heath",
  "dry-grass",
  "sedge",
  "alpine",
] as const;
export type Cover = (typeof COVERS)[number];
/** One number for each step from ruined to thriving. */
export type Five = readonly [number, number, number, number, number];
/** The name of a ramp. */
export type Row = Ramp;

export interface Flower {
  /** Petal ramps. A drift has one of them. */
  readonly rows: readonly Row[];
  /** daisy: petals round an eye. cup: one open flower. spire: heads up a stem. cloud: a flat head of tiny flowers. bell: hangs. star: low and starry, no stem. */
  readonly form: "daisy" | "cup" | "spire" | "cloud" | "bell" | "star";
  /** Stem and petal half size, meters. */
  readonly tall: number;
  readonly size: number;
  /** Plants in one company, and how common it is among the flowers of its cover. */
  readonly many: Five;
  readonly spread: number;
  /** How far a company reaches, meters. */
  readonly reach: number;
}
export interface Manner {
  /** The earth's own ramp, the one it slides toward, and how much of that shows. */
  readonly base: Row;
  readonly second: Row;
  readonly blend: Five;
  readonly tone: Five;
  /** Half the height of the standing grass, meters, and how thick it stands, 0 to 1. */
  readonly tall: Five;
  readonly thick: Five;
  /** Low lawn between, which is never under 0.8, and the share of all of it gone to straw. */
  readonly lawn: Five;
  readonly straw: Five;
  /** To a square meter: seed heads, broad-leaved weeds, ferns, fallen leaves, cushions of moss, clover, heather, rushes. `stones` is the share of plots ten meters wide that have a group of them, before that is made 2.6 times as many. */
  readonly seeds: Five;
  readonly weeds: Five;
  readonly ferns: Five;
  readonly litter: Five;
  readonly moss: Five;
  readonly stones: Five;
  readonly clover: Five;
  readonly heather: Five;
  readonly rushes: Five;
  readonly flowers: readonly Flower[];
}
const none: Five = [0, 0, 0, 0, 0];
const PLAIN: Manner = {
  base: "lawn",
  second: "wild",
  blend: none,
  tone: none,
  tall: none,
  thick: none,
  lawn: none,
  straw: none,
  seeds: none,
  weeds: none,
  ferns: none,
  litter: none,
  moss: none,
  stones: none,
  clover: none,
  heather: none,
  rushes: none,
  flowers: [],
};

export const MANNERS: Readonly<Record<Cover, Manner>> = {
  // Deep summer grass full of flowers when thriving -> sun-warmed ochre & patchy sedge when worn -> quiet barren clearing when ruined.
  "tall-meadow": {
    ...PLAIN,
    second: "wild",
    blend: [0.68, 0.54, 0.32, 0.14, 0.08],
    tone: [-0.04, -0.02, 0.01, 0.02, 0.03],
    tall: [0.16, 0.2, 0.23, 0.24, 0.24],
    thick: [0.38, 0.58, 0.82, 0.98, 1.05],
    straw: [0.68, 0.52, 0.28, 0.08, 0.03],
    seeds: [3.2, 4.6, 4.2, 2.6, 2.4],
    weeds: [0.46, 0.4, 0.12, 0, 0],
    ferns: [0.06, 0.03, 0, 0, 0],
    litter: [5, 3.6, 1.6, 0.2, 0],
    stones: [0.16, 0.11, 0.06, 0.02, 0.01],
    clover: [0, 0.5, 1.5, 2, 2],
    flowers: [
      {
        rows: ["daisy"],
        form: "daisy",
        tall: 0.56,
        size: 0.026,
        many: [2, 8, 22, 48, 70],
        spread: 0.46,
        reach: 2.2,
      },
      {
        rows: ["sun", "gold"],
        form: "cup",
        tall: 0.5,
        size: 0.017,
        many: [2, 10, 26, 50, 70],
        spread: 0.42,
        reach: 2.6,
      },
      {
        rows: ["violet", "violet", "sky"],
        form: "cloud",
        tall: 0.54,
        size: 0.024,
        many: [0, 4, 12, 26, 40],
        spread: 0.34,
        reach: 1.8,
      },
      {
        rows: ["poppy", "poppy", "rose"],
        form: "cup",
        tall: 0.54,
        size: 0.036,
        many: [0, 2, 8, 22, 36],
        spread: 0.32,
        reach: 2.2,
      },
      {
        rows: ["daisy", "white"],
        form: "cloud",
        tall: 0.72,
        size: 0.04,
        many: [1, 3, 6, 8, 11],
        spread: 0.26,
        reach: 1.7,
      },
      {
        rows: ["rose"],
        form: "spire",
        tall: 0.95,
        size: 0.024,
        many: [2, 4, 2, 0, 0],
        spread: 0.3,
        reach: 1.4,
      },
    ],
  },
  // Close turf, grazed or mown for years.
  "short-turf": {
    ...PLAIN,
    blend: [0.62, 0.48, 0.3, 0.08, 0.03],
    tone: [-0.03, -0.01, 0.01, 0.03, 0.045],
    tall: [0.12, 0.11, 0.09, 0.05, 0.045],
    thick: [0.34, 0.42, 0.28, 0.1, 0.06],
    lawn: [0.22, 0.48, 0.78, 1, 1],
    straw: [0.58, 0.42, 0.22, 0.02, 0],
    seeds: [1.4, 1.8, 1.4, 0.4, 0],
    weeds: [0.38, 0.42, 0.1, 0, 0],
    ferns: [0.04, 0.02, 0, 0, 0],
    litter: [4, 2.5, 1, 0.15, 0.1],
    moss: [0.24, 0.14, 0.08, 0, 0],
    stones: [0.14, 0.09, 0.04, 0.01, 0],
    clover: [0, 2, 6, 9, 9],
    flowers: [
      {
        rows: ["daisy"],
        form: "star",
        tall: 0.07,
        size: 0.016,
        many: [1, 6, 18, 40, 60],
        spread: 0.36,
        reach: 1.5,
      },
      {
        rows: ["sun"],
        form: "star",
        tall: 0.08,
        size: 0.014,
        many: [1, 8, 16, 12, 16],
        spread: 0.26,
        reach: 1.7,
      },
      {
        rows: ["violet"],
        form: "star",
        tall: 0.05,
        size: 0.013,
        many: [0, 2, 6, 14, 26],
        spread: 0.2,
        reach: 0.9,
      },
      {
        rows: ["rose"],
        form: "spire",
        tall: 0.7,
        size: 0.022,
        many: [1, 2, 0, 0, 0],
        spread: 0.22,
        reach: 1.2,
      },
    ],
  },
  // Moss, fern and leaf litter in shade.
  "moss-floor": {
    ...PLAIN,
    base: "moss",
    second: "soil",
    blend: [0.34, 0.62, 0.56, 0.36, 0.22],
    tone: [-0.02, -0.04, -0.02, 0, 0.01],
    tall: [0.18, 0.15, 0.15, 0.15, 0.15],
    thick: [0.7, 0.54, 0.55, 0.56, 0.56],
    lawn: [0.7, 0.7, 0.85, 0.95, 1],
    straw: [0.05, 0.2, 0.08, 0, 0],
    weeds: [0.28, 0.16, 0, 0, 0],
    ferns: [0.22, 0.09, 0.09, 0.12, 0.15],
    litter: [13, 26, 18, 13, 10],
    moss: [0.8, 0.2, 0.34, 0.62, 0.8],
    stones: [0.1, 0.12, 0.08, 0.06, 0.06],
    clover: [5, 1, 2, 4, 5],
    flowers: [
      {
        rows: ["daisy"],
        form: "star",
        tall: 0.11,
        size: 0.018,
        many: [26, 4, 14, 34, 54],
        spread: 0.36,
        reach: 1.7,
      },
      {
        rows: ["violet", "violet", "sky"],
        form: "bell",
        tall: 0.2,
        size: 0.016,
        many: [20, 2, 8, 24, 40],
        spread: 0.3,
        reach: 1.9,
      },
      {
        rows: ["sun"],
        form: "star",
        tall: 0.09,
        size: 0.015,
        many: [10, 2, 6, 10, 16],
        spread: 0.2,
        reach: 1.1,
      },
    ],
  },
  // Heather and rough grass between stones.
  heath: {
    ...PLAIN,
    base: "moss",
    second: "wild",
    blend: [0.45, 0.5, 0.36, 0.25, 0.2],
    tone: [-0.03, -0.03, -0.01, 0, 0.01],
    tall: [0.17, 0.15, 0.15, 0.15, 0.14],
    thick: [0.65, 0.5, 0.56, 0.6, 0.6],
    straw: [0.45, 0.55, 0.36, 0.26, 0.2],
    seeds: [2.4, 2.6, 2.8, 2.6, 2.2],
    ferns: [0.14, 0.05, 0.03, 0.02, 0.02],
    litter: [1, 1.5, 0.6, 0.3, 0.2],
    moss: [0.2, 0.1, 0.12, 0.16, 0.2],
    stones: [0.14, 0.18, 0.12, 0.1, 0.1],
    clover: [1, 0, 1, 2, 2],
    heather: [0.9, 0.55, 0.85, 1.05, 1.2],
    flowers: [
      {
        rows: ["sun", "gold"],
        form: "star",
        tall: 0.1,
        size: 0.015,
        many: [12, 3, 10, 18, 26],
        spread: 0.26,
        reach: 1.4,
      },
      {
        rows: ["sky", "violet"],
        form: "bell",
        tall: 0.24,
        size: 0.016,
        many: [8, 1, 5, 10, 16],
        spread: 0.24,
        reach: 1.2,
      },
      {
        rows: ["white"],
        form: "cloud",
        tall: 0.2,
        size: 0.022,
        many: [6, 2, 4, 7, 10],
        spread: 0.2,
        reach: 1.1,
      },
    ],
  },
  // Pale dry grass on a sunny hill.
  "dry-grass": {
    ...PLAIN,
    base: "wild",
    second: "moss",
    blend: [0.46, 0.14, 0.2, 0.26, 0.32],
    tone: [0, 0, 0.01, 0.02, 0.02],
    tall: [0.26, 0.23, 0.21, 0.2, 0.19],
    thick: [1.1, 0.95, 1.05, 1.15, 1.2],
    straw: [0.6, 0.8, 0.66, 0.56, 0.5],
    seeds: [7, 7, 8, 8, 8],
    weeds: [0.32, 0.24, 0, 0, 0],
    litter: [1.5, 2, 1, 0.3, 0.2],
    stones: [0.05, 0.09, 0.05, 0.03, 0.03],
    clover: [2, 0, 1, 2, 3],
    flowers: [
      {
        rows: ["poppy"],
        form: "cup",
        tall: 0.3,
        size: 0.03,
        many: [8, 4, 14, 20, 28],
        spread: 0.36,
        reach: 2.3,
      },
      {
        rows: ["violet", "rose"],
        form: "star",
        tall: 0.09,
        size: 0.016,
        many: [20, 4, 14, 26, 40],
        spread: 0.3,
        reach: 1.1,
      },
      {
        rows: ["daisy"],
        form: "daisy",
        tall: 0.24,
        size: 0.02,
        many: [16, 6, 20, 30, 40],
        spread: 0.4,
        reach: 2.4,
      },
    ],
  },
  // The wet edge: sedge tussocks, rushes and yellow flags.
  sedge: {
    ...PLAIN,
    base: "lawn",
    second: "moss",
    blend: [0.3, 0.42, 0.34, 0.26, 0.22],
    tone: [-0.06, -0.07, -0.06, -0.05, -0.05],
    tall: [0.32, 0.24, 0.24, 0.25, 0.26],
    thick: [0.85, 0.5, 0.6, 0.68, 0.74],
    straw: [0.24, 0.44, 0.2, 0.08, 0.05],
    seeds: [2, 2.4, 1.8, 1.6, 1.6],
    weeds: [0.32, 0.16, 0, 0, 0],
    litter: [1, 2, 0.6, 0.2, 0.1],
    moss: [0.2, 0.1, 0.1, 0.14, 0.2],
    stones: [0.03, 0.05, 0.03, 0.03, 0.03],
    clover: [3, 1, 3, 5, 6],
    rushes: [0.5, 0.26, 0.34, 0.42, 0.5],
    flowers: [
      {
        rows: ["sun"],
        form: "cup",
        tall: 0.66,
        size: 0.036,
        many: [6, 1, 5, 9, 14],
        spread: 0.3,
        reach: 1.1,
      },
      {
        rows: ["rose", "violet"],
        form: "spire",
        tall: 0.72,
        size: 0.02,
        many: [12, 2, 6, 10, 15],
        spread: 0.26,
        reach: 1.3,
      },
      {
        rows: ["sky"],
        form: "star",
        tall: 0.14,
        size: 0.013,
        many: [18, 2, 10, 22, 34],
        spread: 0.3,
        reach: 1.2,
      },
      {
        rows: ["white"],
        form: "cloud",
        tall: 0.6,
        size: 0.038,
        many: [7, 2, 4, 7, 10],
        spread: 0.24,
        reach: 1.4,
      },
    ],
  },
  // Thin turf between stones, high up, with cushions of small bright flowers.
  alpine: {
    ...PLAIN,
    base: "lawn",
    second: "wild",
    blend: [0.2, 0.3, 0.2, 0.12, 0.1],
    tone: [-0.02, -0.02, -0.01, 0, 0],
    tall: [0.1, 0.09, 0.075, 0.065, 0.06],
    thick: [0.5, 0.34, 0.34, 0.34, 0.36],
    lawn: [0.7, 0.6, 0.75, 0.85, 0.9],
    straw: [0.24, 0.4, 0.22, 0.12, 0.08],
    seeds: [1, 1.2, 0.8, 0.5, 0.4],
    litter: [0.4, 0.6, 0.2, 0, 0],
    moss: [0.3, 0.12, 0.16, 0.24, 0.3],
    stones: [0.3, 0.36, 0.32, 0.28, 0.26],
    clover: [2, 1, 3, 4, 5],
    flowers: [
      {
        rows: ["rose"],
        form: "star",
        tall: 0.05,
        size: 0.013,
        many: [30, 5, 20, 40, 60],
        spread: 0.36,
        reach: 0.6,
      },
      {
        rows: ["sky", "violet"],
        form: "star",
        tall: 0.07,
        size: 0.017,
        many: [14, 2, 10, 20, 32],
        spread: 0.32,
        reach: 0.9,
      },
      {
        rows: ["daisy"],
        form: "star",
        tall: 0.08,
        size: 0.014,
        many: [22, 4, 14, 26, 38],
        spread: 0.32,
        reach: 1.1,
      },
      {
        rows: ["sun"],
        form: "cup",
        tall: 0.2,
        size: 0.018,
        many: [6, 1, 5, 9, 14],
        spread: 0.22,
        reach: 1.2,
      },
    ],
  },
};
