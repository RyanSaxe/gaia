// What each planting grows.

import { lerp, oneOf } from "@gaia/numbers";
import { wobble } from "../beds/chance.ts";
import { R } from "../paint/light.ts";
import { bunch } from "../shrub/blossom.ts";
import type { Bough } from "../shrub/boughs.ts";
import type { Temper } from "../shrub/growing.ts";
import { heap } from "../shrub/heap.ts";
import { hay } from "../shrub/low.ts";
import { bluebell, iris, lily, wands } from "./beside.ts";
import type { CENTERS, Trio } from "./centers.ts";
import { daisy, poppy } from "./heads.ts";
import { foxglove, spire } from "./spires.ts";
import type { Flowering } from "./stems.ts";

/** A bed as it is being planted. */
export interface Planted extends Flowering {
  readonly hues: Trio;
  /** The leaf masses of the bed. A plant that is a cushion adds its own, so the turf at the foot goes round it too. */
  readonly masses: Bough[];
}

/** Where a main plant stands. */
export interface Seat {
  readonly x: number;
  readonly z: number;
  /** Its height against the usual. It is lowest at the rim of the bed and highest in the heart of a drift. */
  readonly k: number;
  /** Whether its drift is the one in three that differs. */
  readonly isOther: boolean;
}

export interface Kind {
  /** How many main plants there are at each weight. */
  readonly counts: readonly [number, number, number, number, number];
  readonly high: number;
  /** The height of the leaves at their feet. */
  readonly carpet: number;
  /** The ramps of its leaves: most of them, and those in the light. */
  readonly green: readonly [mid: number, lit: number];
  /** How high soft touches of its color hang, if it has any. */
  readonly haze?: number;
  /** Whether nothing fills the space between its flowers. */
  readonly isBare?: boolean;
  /** Whether its flowers sowed themselves, with lawn between them, and whether it is all tall grass. */
  readonly isLoose?: boolean;
  readonly isWild?: boolean;
  readonly hues?: Readonly<Record<Temper, readonly Trio[]>>;
  /** Paints one main plant. */
  readonly main: (of: Planted, seat: Seat) => void;
}

/** One of two ramps, the second as often as `chance` says. */
const either = (
  { draw, hues: [main, near] }: Planted,
  chance: number,
): number => (draw() < chance ? near : main);

const foxgloves: Kind = {
  counts: [4, 7, 11, 18, 27],
  high: 1.05,
  carpet: 0.2,
  green: [R.leaf, R.leaf],
  hues: {
    warm: [[R.rose, R.rose, R.sun]],
    cool: [[R.violet, R.rose, R.sky]],
    pale: [[R.daisy, R.rose, R.sun]],
  },
  main: (of, { x, z, k }) =>
    foxglove(of, { x, z, high: 1.05 * k, row: either(of, 0.22) }),
};

const spires: Kind = {
  counts: [4, 7, 11, 18, 27],
  high: 1,
  carpet: 0.22,
  green: [R.blue, R.leaf],
  main: (of, { x, z, k, isOther }) => {
    const [main, near] = of.hues;
    spire(of, {
      x,
      z,
      high: 1.05 * k,
      row: isOther ? near : main,
      near,
      hasEyes: main !== R.gold,
    });
  },
};

const poppies: Kind = {
  counts: [15, 34, 68, 122, 205],
  high: 0.55,
  carpet: 0.17,
  green: [R.leaf, R.blue],
  isLoose: true,
  hues: {
    warm: [
      [R.lily, R.coral, R.daisy],
      [R.coral, R.lily, R.sky],
    ],
    cool: [[R.violet, R.rose, R.sky]],
    pale: [
      [R.daisy, R.sun, R.rose],
      [R.sun, R.coral, R.daisy],
    ],
  },
  main: (of, { x, z, k }) =>
    poppy(of, {
      x,
      z,
      high: 0.56 * k * lerp(0.5, 1.12, Math.sqrt(of.draw())),
      row: either(of, 0.25),
    }),
};

const irises: Kind = {
  counts: [4, 8, 13, 22, 34],
  high: 0.75,
  carpet: 0.12,
  green: [R.blue, R.leaf],
  isBare: true,
  hues: {
    warm: [
      [R.gold, R.sun, R.violet],
      [R.lily, R.coral, R.sun],
    ],
    cool: [
      [R.violet, R.sky, R.gold],
      [R.violet, R.violet, R.sky],
    ],
    pale: [
      [R.daisy, R.violet, R.sun],
      [R.sun, R.daisy, R.sky],
    ],
  },
  main: (of, { x, z, k }) =>
    iris(of, { x, z, high: 0.72 * k, row: of.hues[0], near: of.hues[1] }),
};

const lavender: Kind = {
  counts: [3, 5, 8, 12, 19],
  high: 0.5,
  carpet: 0.1,
  green: [R.leaf, R.leaf],
  haze: 0.4,
  isBare: true,
  hues: {
    warm: [[R.rose, R.violet, R.sun]],
    cool: [[R.violet, R.violet, R.daisy]],
    pale: [[R.violet, R.sky, R.daisy]],
  },
  main: (of, { x, z, k }) =>
    wands(of, { x, z, high: 0.55 * k, row: either(of, 0.25) }),
};

const daisies: Kind = {
  counts: [24, 52, 104, 185, 310],
  high: 0.5,
  carpet: 0.19,
  green: [R.leaf, R.leaf],
  isLoose: true,
  hues: {
    warm: [
      [R.daisy, R.sun, R.coral],
      [R.gold, R.sun, R.daisy],
    ],
    cool: [
      [R.daisy, R.sky, R.violet],
      [R.violet, R.sky, R.daisy],
    ],
    pale: [[R.daisy, R.daisy, R.sun]],
  },
  main: (of, { x, z, k }) =>
    daisy(of, {
      x,
      z,
      high: 0.5 * k * lerp(0.48, 1.12, Math.sqrt(of.draw())),
      row: either(of, 0.12),
    }),
};

const bluebells: Kind = {
  counts: [12, 22, 38, 70, 118],
  high: 0.36,
  carpet: 0.08,
  green: [R.leaf, R.deep],
  haze: 0.25,
  hues: {
    warm: [[R.rose, R.violet, R.sun]],
    cool: [
      [R.sky, R.violet, R.daisy],
      [R.violet, R.sky, R.daisy],
    ],
    pale: [[R.daisy, R.sky, R.sun]],
  },
  main: (of, { x, z, k }) =>
    bluebell(of, { x, z, high: 0.37 * k, row: either(of, 0.08) }),
};

const lilies: Kind = {
  counts: [2, 4, 6, 10, 15],
  high: 1.05,
  carpet: 0.22,
  green: [R.canna, R.leaf],
  hues: {
    warm: [[R.lily, R.rose, R.gold]],
    cool: [[R.rose, R.violet, R.sky]],
    pale: [[R.daisy, R.sun, R.rose]],
  },
  main: (of, { x, z, k }) =>
    lily(of, {
      x,
      z,
      high: 1.05 * k * lerp(0.75, 1.1, of.draw()),
      row: of.hues[0],
    }),
};

/** One plant of a meadow: hay, a poppy, a daisy, a few small ones, or a slim spire. */
function meadowPlant(of: Planted, { x, z, k }: Seat): void {
  const { planter, draw, care, hues } = of;
  const [main, near, accent] = hues;
  const kind = draw();
  if (kind < 0.26) {
    hay(planter, draw, {
      x,
      z,
      high: 0.6 * k,
      n: 5,
      dry: 0.2 + 0.5 * care.dry,
    });
  } else if (kind < 0.48) {
    poppy(of, { x, z, high: 0.52 * k, row: main === R.rose ? R.lily : main });
  } else if (kind < 0.8) {
    daisy(of, {
      x,
      z,
      high: 0.46 * k,
      row: near,
      size: 0.032,
      eye: near === R.gold ? R.rust : R.gold,
    });
  } else if (kind < 0.93) {
    for (let i = 0; i < 3; i++) {
      daisy(of, {
        x: x + wobble(draw, 0.16),
        z: z + wobble(draw, 0.16),
        high: 0.5 * k * lerp(0.7, 1.1, draw()),
        row: accent,
        size: 0.022,
      });
    }
  } else {
    const row = draw() < 0.5 ? accent : main;
    spire(of, { x, z, high: 0.62 * k, row, isSlim: true, hasEyes: false });
  }
}

const meadow: Kind = {
  counts: [30, 62, 112, 180, 280],
  high: 0.6,
  carpet: 0.1,
  green: [R.lawn, R.leaf],
  isLoose: true,
  isWild: true,
  main: meadowPlant,
};

/** A cushion in flower, which is a leaf mass of its bed. */
function cushion(
  { planter, draw, care, hues, masses }: Planted,
  { x, z }: Seat,
): void {
  const [main, near, accent] = hues;
  const s = lerp(0.2, 0.3, draw());
  const row = draw() < 0.6 ? near : accent;
  const own: readonly Bough[] = [
    { c: [x, s * 0.6, z], r: [s, s * 0.9, s] },
    {
      c: [x + wobble(draw, 0.3), s * 0.3, z + wobble(draw, 0.3)],
      r: [s * 0.9, s * 0.7, s * 0.9],
    },
    {
      c: [x + wobble(draw, 0.36), s * 0.2, z + wobble(draw, 0.36)],
      r: [s * 0.7, s * 0.5, s * 0.7],
    },
  ];
  masses.push(...own);
  const blooms = Math.round(12 + 18 * care.bloom);
  heap(planter, draw, own, {
    n: 180,
    care,
    blooms: blooms * (care.bloom > 0.3 ? 1 : care.bloom),
    bloom: (p, d, light) =>
      bunch(planter, draw, {
        p,
        d,
        row,
        near: main,
        many: 4,
        size: 0.026,
        wide: 0.065,
        light,
        eye: R.sun,
      }),
  });
}

/** Colors no foxglove has. */
const GOLDEN: ReadonlySet<number> = new Set([R.gold, R.sun]);

/** One plant of a cottage border. Spires stand in the heart of each drift, and round them come cushions in flower, daisies and a little lavender. */
function borderPlant(of: Planted, seat: Seat): void {
  const { draw, hues } = of;
  const [main, near] = hues;
  const { x, z, k, isOther } = seat;
  const kind = draw();
  const cool = oneOf([R.violet, R.sky], draw);
  if (k > 0.86 && isOther) {
    const row = main === R.gold ? main : cool;
    spire(of, { x, z, high: 1.05 * k, row, near, hasEyes: true });
  } else if (k > 0.86) {
    const row = GOLDEN.has(main) ? R.rose : main;
    foxglove(of, { x, z, high: 1.1 * k, row });
  } else if (kind < 0.5) {
    cushion(of, seat);
  } else if (kind < 0.75) {
    for (let i = 0; i < 6; i++) {
      daisy(of, {
        x: x + wobble(draw, 0.26),
        z: z + wobble(draw, 0.26),
        high: 0.55 * lerp(0.75, 1.15, draw()),
        row: near === R.gold ? R.daisy : near,
      });
    }
  } else wands(of, { x, z, high: 0.42, row: cool }, 24);
}

const border: Kind = {
  counts: [3, 6, 9, 15, 23],
  high: 1.05,
  carpet: 0.24,
  green: [R.leaf, R.blue],
  main: borderPlant,
};

export const PLANTINGS = {
  border,
  foxgloves,
  spires,
  lilies,
  irises,
  poppies,
  lavender,
  daisies,
  bluebells,
  meadow,
} as const satisfies Readonly<Record<keyof typeof CENTERS, Kind>>;
export type Planting = keyof typeof PLANTINGS;
