// What stands in a painted world is chosen from blocks, such as a home, a tree or
// a flower bed. The composer and whoever chooses know a block by what it says of
// itself here, so a new one needs no change anywhere else. How a block is painted
// is not said here.

/** Five steps of weight. Importance changes what a thing is, such as its massing, its craft and its parts, and not only its size. */
export const IMPORTANCE = [
  "trivial",
  "minor",
  "notable",
  "major",
  "vital",
] as const;
export type Importance = (typeof IMPORTANCE)[number];

/** Five steps of care. The world shows quality through what has happened to a thing, never through a tint alone. */
export const QUALITY = [
  "ruined",
  "failing",
  "tired",
  "sound",
  "thriving",
] as const;
export type Quality = (typeof QUALITY)[number];

/** What a thing may stand near: water, a wall of a house, a way, or inside a wood, a stand of pines or an orchard. */
export type Near = "water" | "garden" | "path" | "wood" | "pines" | "orchard";

/** Amounts by which an option gains or loses, by the option's name. */
export type Leaning = Readonly<Record<string, number>>;

/** A closed choice. Each option says how it feels, so it is chosen by character and never as a free number. */
export interface Choice {
  readonly ask: string;
  readonly options: Readonly<Record<string, string>>;
  /** What an option gains or loses everywhere, for those that are to be rare. */
  readonly often?: Leaning;
  /** What an option gains or loses near something. */
  readonly near?: Partial<Readonly<Record<Near, Leaning>>>;
}
export type Choices = Readonly<Record<string, Choice>>;
export type Chosen<C extends Choices> = {
  readonly [K in keyof C]: keyof C[K]["options"] & string;
};

/** Where a thing can stand. The layout gives each piece of code a place of one sort, in the words its judge reads. */
export const SEATS = {
  heart:
    "at the heart of a whole region, which is known by it and seen from all over",
  plot: "on ground of its own, with whatever belongs to it round about",
  garden: "in the garden of a house, among the things of its household",
  company: "in company, among other things that belong to the same place",
} as const;
export type Seat = keyof typeof SEATS;

/** What can be said of a piece of code, each from 0 to 1. These are only facts, so a block can say what it suits without naming a language or a file. */
export const TRAITS = {
  acts: "it does work",
  shapes: "it says what form something has",
  tells: "it explains to people",
  keeps: "it holds values, settings or data",
  checks: "it tests other code",
  needed: "other code uses it",
  needs: "it uses other code",
  long: "it has many lines",
  weight: "it matters more than its like",
} as const;
export type Trait = keyof typeof TRAITS;
export type Traits = Readonly<Record<Exclude<Trait, "weight">, number>>;

/** How a thing takes up room: walls with a door, a crown one can stand under, full and soft to the hip or higher, hard and by itself, or low as a bed of flowers. */
export type Stature = "walls" | "crown" | "full" | "hard" | "low";

/** How a placed structure meets sloped terrain: a leveled pad, a level stone terrace with retaining skirt, upright seating, or draped along the ground. */
export type Grounding = "pad" | "terrace" | "upright" | "drape";

export interface Block {
  readonly id: string;
  /** What it tells about the code it stands for, for whoever chooses. */
  readonly says: string;
  readonly stands: readonly Seat[];
  /** Surroundings that must be present before this block is offered. */
  readonly requires?: readonly Near[];
  /**
   * From which weight among its like a thing is worth this block, and up to
   * which importance of its own the block can carry it, both from 0 to 1.
   */
  readonly rank: readonly [number, number];
  /** How common it is among the blocks that suit equally well. Only the stand-in judge reads this and `speaks`. */
  readonly often: number;
  /** How it suits each trait, as the logarithm of a weight. */
  readonly speaks: Partial<Readonly<Record<Trait, number>>>;
  /** Ground it covers in meters at scale 1, from trivial to vital. `foot` is solid and never overlaps another foot. `reach` is a crown or spread, which may touch a neighbor's. */
  readonly body: {
    readonly stature: Stature;
    readonly foot: readonly number[];
    readonly reach: readonly number[];
    /** Steepest ground grade (rise/run) where this block may settle. */
    readonly maxSlope?: number;
    /** How the form meets sloped ground when placed. */
    readonly grounding?: Grounding;
  };
  /** How many things its garden has room for, from trivial to vital, if it keeps one. */
  readonly garden?: readonly number[];
  /** The most of it that one garden may hold. */
  readonly most?: number;
  /** In how many copies each combination of choices is painted, so many things can share a build. 0 paints each thing by itself. */
  readonly copies: number;
  readonly choices: Choices;
}

/** A set of colors a region can have, by what its colors look like and the code they suit. */
export interface PaletteChoice {
  readonly id: string;
  readonly doc: string;
}

/** The blocks and palettes there are. */
export interface Catalog {
  readonly blocks: readonly Block[];
  readonly palettes: readonly PaletteChoice[];
}
