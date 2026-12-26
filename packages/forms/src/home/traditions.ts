// Six ways of building. Each is a set of proportions and materials, and the
// painters ask it what to do.

import { R } from "../paint/light.ts";

export interface Tradition {
  readonly cover: "thatch" | "tile" | "shingle" | "slate" | "turf" | "pantile";
  readonly coat: "plaster" | "boards" | "stone" | "logs";
  /** Whether a frame of oak shows in its walls. */
  readonly framed: boolean;
  /** Rise over run of a roof, and how far it sweeps out toward the eave. */
  readonly pitch: number;
  readonly flare: number;
  /** Height of a storey. */
  readonly floor: number;
  /** Whether it never has more than one full storey. */
  readonly low: boolean;
  /** 0 is a full gable, 0.42 a gable clipped at its top, 1 a hipped roof. */
  readonly hip: number;
  /** How far a roof reaches past the walls under its slopes, and past its gables. */
  readonly ov: number;
  readonly oz: number;
  /** How deep the edge of the roof is. */
  readonly thick: number;
  /** How round the ridge is. A ridge of thatch or turf is a roll and not a crease. */
  readonly soft: number;
  /** Whether stone copings close its gables. */
  readonly coping: boolean;
  /** What stands over its small doors and dormers. */
  readonly hood: "round" | "gable" | "none";
  readonly stack: "stone" | "brick" | "plaster";
  readonly porch: "gable" | "veranda" | "hood" | "arcade";
  /** Its first and its second kind of window. */
  readonly kinds: readonly [Glazing, Glazing];
  /** The ramps of its posts, of its window frames, and of the walls it may have. */
  readonly post: number;
  readonly sash: number;
  readonly walls: readonly number[];
}
export type Glazing = "lattice" | "casement" | "arch";

export const TRADITIONS = {
  thatch: {
    cover: "thatch",
    coat: "plaster",
    framed: false,
    pitch: 1.24,
    flare: 1.16,
    floor: 2.35,
    low: false,
    hip: 0.42,
    ov: 0.62,
    oz: 0.5,
    thick: 0.36,
    soft: 0.34,
    coping: false,
    hood: "round",
    stack: "stone",
    porch: "gable",
    kinds: ["lattice", "casement"],
    post: R.timber,
    sash: R.white,
    walls: [R.white, R.cream, R.white, R.cream, R.rosy],
  },
  halftimber: {
    cover: "tile",
    coat: "plaster",
    framed: true,
    pitch: 1.5,
    flare: 1.42,
    floor: 2.6,
    low: false,
    hip: 0,
    ov: 0.6,
    oz: 0.55,
    thick: 0.15,
    soft: 0,
    coping: false,
    hood: "gable",
    stack: "brick",
    porch: "gable",
    kinds: ["lattice", "casement"],
    post: R.timber,
    sash: R.white,
    walls: [R.cream, R.ochre, R.cream, R.white, R.rosy],
  },
  shingle: {
    cover: "shingle",
    coat: "boards",
    framed: false,
    pitch: 1,
    flare: 1.04,
    floor: 2.65,
    low: false,
    hip: 0,
    ov: 0.7,
    oz: 0.6,
    thick: 0.13,
    soft: 0,
    coping: false,
    hood: "gable",
    stack: "stone",
    porch: "veranda",
    kinds: ["casement", "casement"],
    post: R.white,
    sash: R.white,
    walls: [R.cream, R.slate, R.timber, R.rosy, R.cream],
  },
  slate: {
    cover: "slate",
    coat: "stone",
    framed: false,
    pitch: 1.24,
    flare: 1.08,
    floor: 2.6,
    low: false,
    hip: 0,
    ov: 0.26,
    oz: 0.12,
    thick: 0.1,
    soft: 0,
    coping: true,
    hood: "gable",
    stack: "stone",
    porch: "hood",
    kinds: ["casement", "casement"],
    post: R.stone,
    sash: R.white,
    walls: [R.stone],
  },
  turf: {
    cover: "turf",
    coat: "logs",
    framed: false,
    pitch: 0.72,
    flare: 1,
    floor: 2.2,
    low: true,
    hip: 0,
    ov: 0.6,
    oz: 0.65,
    thick: 0.3,
    soft: 0.16,
    coping: false,
    hood: "none",
    stack: "stone",
    porch: "gable",
    kinds: ["casement", "casement"],
    post: R.bark,
    sash: R.white,
    walls: [R.bark],
  },
  villa: {
    cover: "pantile",
    coat: "plaster",
    framed: false,
    pitch: 0.7,
    flare: 1.14,
    floor: 2.8,
    low: false,
    hip: 1,
    ov: 0.8,
    oz: 0.8,
    thick: 0.13,
    soft: 0,
    coping: false,
    hood: "gable",
    stack: "plaster",
    porch: "arcade",
    kinds: ["arch", "arch"],
    post: R.stone,
    sash: R.white,
    walls: [R.ochre, R.rosy, R.ochre, R.cream],
  },
} as const satisfies Readonly<Record<string, Tradition>>;
