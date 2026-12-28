// What the painter does with a place, from the first pencil line to the last light.
// He only thinks here: the strokes come one after the other, so that somebody can
// paint the first while he still thinks of the next.

import { drawsFrom } from "@gaia/numbers";
import type { Seen } from "../seen.ts";
import { Believed } from "./canvas.ts";
import { type Care, Eyes } from "./eyes.ts";
import { type Amount, Hand } from "./hand.ts";
import type { How } from "./load.ts";
import { wider } from "./mask.ts";
import { type Grid, blurred } from "./raster.ts";
import { sketch } from "./sketch.ts";
import type { Stage, Step, Stroke } from "./stroke.ts";

/** The canvas all brushes are measured for, in pixels. */
const USUAL = 1984 * 1116;
const SEED = 4;
/** Searching graphite lines put down first on bare linen. */
const PENCIL = 52;
const PORTRAIT_PENCIL = 32;
/** Windows that are painted for themselves. */
const WINDOWS = 16;
const PORTRAIT_WINDOWS = 12;
/** Rounds he goes on for a world that takes its time. */
const ROUNDS = 16;

type Work = readonly [name: Care, amount: Amount, how: How];

const amount = (
  strokes: number,
  from: number,
  to: number,
  ...load: [least: number, most: number]
): Amount => ({ strokes, from, to, load });

const CRISP_WET = { wet: 0.2, pick: 0.06, load: 1.4, dry: 0.2, body: 0.36 };
const LINE = {
  long: 9,
  stop: 0.12,
  pick: 0.04,
  body: 0.46,
  load: 1.38,
  dry: 0.15,
};
const LIGHT: How = {
  reach: 0.13,
  long: 6.5,
  stop: 0.06,
  wet: 0.32,
  pick: 0.06,
  load: 1.38,
  dry: 0.14,
  body: 0.28,
};

/** Over a picture that hangs there: the biggest shapes with the widest brush, so that nothing of it shines through. */
const WASH: Work = [
  "cover",
  amount(18, 330, 250, 1, 3),
  {
    isUnder: true,
    reach: 0.3,
    long: 7,
    stop: 0.32,
    down: 0.8,
    wet: 0,
    pick: 0,
    body: 0.12,
    // Never dry, or the old picture would show between the hairs.
    dry: 0,
    load: 1.8,
  },
];
const FIRST: Work = [
  "first",
  amount(56, 200, 90, 2, 4),
  {
    fit: 3.4,
    reach: 0.2,
    long: 5,
    stop: 0.2,
    down: 0.4,
    wet: 0,
    pick: 0.03,
    body: 0.2,
    dry: 0.62,
    load: 1.5,
  },
];
/** Thin and broad over another picture: everything gets its color. */
const COAT_OVER: Work = [
  "first",
  amount(150, 130, 56, 3, 6),
  {
    fit: 2.4,
    reach: 0.14,
    long: 4,
    stop: 0.16,
    down: 0.4,
    wet: 0,
    pick: 0.05,
    body: 0.22,
    dry: 0.6,
    load: 1.45,
  },
];
/** Crisp dry-brush block-in on bare linen: color masses sit quickly without a muddy undercoat. */
const COAT: Work = [
  "cover",
  amount(64, 102, 46, 4, 8),
  {
    reach: 0.15,
    long: 4.5,
    stop: 0.15,
    down: 0.65,
    wet: 0.16,
    pick: 0.07,
    body: 0.28,
    dry: 0.44,
    load: 1.3,
  },
];

/** Immediate focal shapes: roofs, plaster walls, sky and land, trees, windows and crisp early forms. */
const ROOF: Work = [
  "roof",
  amount(72, 42, 20, 4, 8),
  { reach: 0.11, long: 6, stop: 0.11, ...CRISP_WET },
];
const PLANES: Work = [
  "planes",
  amount(72, 46, 22, 5, 9),
  { reach: 0.11, long: 7, stop: 0.1, ...CRISP_WET },
];
const LAND: Work = [
  "land",
  amount(56, 68, 32, 5, 9),
  { reach: 0.14, long: 5.5, stop: 0.08, ...CRISP_WET },
];
const THINGS: Work = [
  "things",
  amount(52, 40, 19, 4, 9),
  { reach: 0.11, long: 4.5, stop: 0.095, ...CRISP_WET },
];
const FORMS: Work = [
  "form",
  amount(85, 28, 15, 5, 9),
  {
    reach: 0.09,
    long: 5,
    stop: 0.085,
    pick: 0.06,
    body: 0.38,
    wet: 0.12,
    load: 1.36,
    dry: 0.16,
  },
];

/** Structure, light and foreground marks: foundations, beams, doors, window frames, sunlit meadow, flowers, posts, stones and crisp contours. */
const FOOT: Work = [
  "foot",
  amount(22, 20, 12, 4, 8),
  {
    reach: 0.09,
    long: 5.5,
    stop: 0.11,
    pick: 0.06,
    body: 0.36,
    wet: 0.14,
    load: 1.34,
    dry: 0.14,
  },
];
const BEAMS: Work = ["beam", amount(90, 9, 6, 6, 11), { reach: 0.09, ...LINE }];
const DOOR: Work = [
  "door",
  amount(8, 14, 8, 3, 5),
  { reach: 0.05, long: 5, stop: 0.11, pick: 0.04, body: 0.45 },
];
const FRAMES: Work = [
  "frame",
  amount(54, 5.2, 3.6, 4, 9),
  { reach: 0.05, ...LINE },
];
const MEADOW: Work = ["meadow", amount(30, 44, 24, 4, 8), LIGHT];
const FLOWERS: Work = [
  "bloom",
  amount(58, 11.5, 6.5, 7, 14),
  {
    reach: 0.11,
    near: 0.2,
    long: 1.2,
    stop: 0.18,
    pick: 0.02,
    body: 0.64,
    load: 1.4,
    dry: 0.14,
  },
];
const POSTS: Work = [
  "post",
  amount(58, 9, 5.2, 6, 12),
  { reach: 0.09, near: 0.2, ...LINE },
];
const STONES: Work = [
  "stone",
  amount(28, 20, 11, 4, 8),
  {
    reach: 0.09,
    long: 4,
    stop: 0.1,
    pick: 0.05,
    body: 0.44,
    load: 1.34,
    dry: 0.16,
  },
];
const AROUND: Work = [
  "around",
  amount(52, 16, 8, 4, 9),
  { reach: 0.065, long: 4, stop: 0.09, pick: 0.04, body: 0.52 },
];
const ACCENTS: Work = [
  "accent",
  amount(40, 7.2, 4.4, 3, 7),
  { reach: 0.045, long: 6.5, stop: 0.095, pick: 0.03, body: 0.5 },
];

/** While somebody still waits he goes over all of it with ever thinner brushes: putting forms right and setting blades, twigs and highlights. */
const FINER = [
  ["form", 110, 20, 12, 5, 10],
  ["small", 190, 11.5, 8.5, 5, 10],
  ["small", 210, 8, 5.8, 5, 10],
  ["small", 150, 6.5, 5, 5, 9],
] as const;
const THIN: How = {
  reach: 0.09,
  near: 0.1,
  long: 8,
  stop: 0.12,
  pick: 0.03,
  body: 0.45,
  load: 1.34,
  dry: 0.12,
};

/** Now light over something large, now a form put right, now something small and some blades. */
const GLAZE: How = {
  reach: 0.17,
  long: 6,
  stop: 0.09,
  wet: 0.8,
  pick: 0.3,
  body: 0.1,
  load: 1.15,
  dry: 0.3,
};
const MENDED: How = {
  reach: 0.1,
  long: 6,
  stop: 0.1,
  pick: 0.08,
  body: 0.32,
  load: 1.3,
  dry: 0.15,
  wet: 0.2,
};
const SMALL: How = {
  reach: 0.07,
  long: 5,
  stop: 0.12,
  pick: 0.04,
  body: 0.45,
  load: 1.3,
};
const MENDS = ["form", "things", "form"] as const;
const SMALLS = ["around", "bloom", "form", "post"] as const;

/** Adaptive shape-fitting block-in for square hung portraits: hugs silhouettes cleanly on bare linen. */
const PORTRAIT_COAT: Work = [
  "cover",
  amount(78, 96, 36, 3, 6),
  {
    fit: 2.6,
    reach: 0.16,
    long: 4.5,
    stop: 0.15,
    down: 0.55,
    isUnder: true,
    wet: 0.22,
    pick: 0.05,
    body: 0.24,
    dry: 0.22,
    load: 1.38,
  },
];
const PORTRAIT_ROOF: Work = [
  "roof",
  amount(46, 42, 20, 4, 8),
  { reach: 0.11, long: 6, stop: 0.11, ...CRISP_WET },
];
const PORTRAIT_PLANES: Work = [
  "planes",
  amount(46, 46, 22, 5, 9),
  { reach: 0.11, long: 7, stop: 0.1, ...CRISP_WET },
];
const PORTRAIT_LAND: Work = [
  "land",
  amount(38, 68, 32, 5, 9),
  { reach: 0.14, long: 5.5, stop: 0.08, ...CRISP_WET },
];
const PORTRAIT_THINGS: Work = [
  "things",
  amount(48, 40, 19, 4, 9),
  { reach: 0.11, long: 4.5, stop: 0.095, ...CRISP_WET },
];
const PORTRAIT_FORMS: Work = ["form", amount(56, 28, 15, 5, 9), FORMS[2]];
const PORTRAIT_FOOT: Work = ["foot", amount(14, 20, 12, 4, 8), FOOT[2]];
const PORTRAIT_BEAMS: Work = ["beam", amount(44, 9, 6, 6, 11), BEAMS[2]];
const PORTRAIT_DOOR: Work = ["door", amount(8, 14, 8, 3, 5), DOOR[2]];
const PORTRAIT_FRAMES: Work = ["frame", amount(32, 5.2, 3.6, 4, 9), FRAMES[2]];
const PORTRAIT_AROUND: Work = ["around", amount(32, 16, 8, 4, 9), AROUND[2]];
const PORTRAIT_ACCENTS: Work = [
  "accent",
  amount(30, 7.2, 4.4, 3, 7),
  ACCENTS[2],
];
const PORTRAIT_FINER = [
  ["form", 64, 18, 10, 4, 8],
  ["small", 96, 9.5, 5.5, 4, 8],
] as const;

export interface PlanOrder {
  /** The size of the canvas in the pixels that strokes are given in, about four for a spot. */
  readonly canvas: Grid;
  /** Whether another picture hangs there already. Then there is no pencil, and first of all it is painted shut. */
  readonly isOver?: boolean;
  /** Full-screen scene painting (default) or compact 4-stage alla-prima portrait study. */
  readonly style?: "scene" | "portrait";
}

class Plan {
  readonly #eyes: Eyes;
  readonly #canvas: Believed;
  readonly #hand: Hand;
  readonly #sketched: () => Generator<Stroke>;
  readonly #isOver: boolean;
  readonly #style: "scene" | "portrait";

  constructor(
    seen: Seen,
    { canvas: size, isOver = false, style = "scene" }: PlanOrder,
  ) {
    const draw = drawsFrom(SEED);
    const scale = size.width / seen.width;
    const unit = Math.sqrt((size.height * size.width) / USUAL);
    const eyes = new Eyes(seen, { scale, unit, draw });
    const canvas = new Believed(seen, { scale, unit, isOver, draw });
    const tools = { eyes, canvas, draw, scale, unit };
    this.#eyes = eyes;
    this.#canvas = canvas;
    this.#hand = new Hand(tools);
    this.#sketched = (): Generator<Stroke> => sketch(tools);
    this.#isOver = isOver;
    this.#style = style;
  }

  *steps(): Generator<Step> {
    if (this.#style === "portrait") {
      yield* this.#portraitSteps();
      return;
    }
    if (!this.#isOver) yield* this.#strokes(this.#pencil(PENCIL));
    yield reached("sketched");
    if (this.#isOver) yield* this.#strokes(this.#washes());
    yield reached("washed");
    yield* this.#work(this.#isOver ? COAT_OVER : COAT);
    yield reached("covered");
    this.#canvas.look();
    yield* this.#strokes(this.#focal());
    yield reached("closed");
    yield* this.#strokes(this.#structure());
    yield reached("painted");
    this.#canvas.look();
    for (const [name, strokes, from, to, least, most] of FINER) {
      yield* this.#work([name, amount(strokes, from, to, least, most), THIN]);
    }
    yield reached("refined");
    yield* this.#onward();
    yield reached("ended");
  }

  *#portraitSteps(): Generator<Step> {
    yield* this.#strokes(this.#pencil(PORTRAIT_PENCIL));
    yield reached("sketched");
    yield reached("washed");
    yield* this.#work(PORTRAIT_COAT);
    yield reached("covered");
    this.#canvas.look();
    yield* this.#strokes(this.#portraitFocal());
    yield reached("closed");
    yield* this.#strokes(this.#portraitStructure());
    yield reached("painted");
    this.#canvas.look();
    for (const [name, strokes, from, to, least, most] of PORTRAIT_FINER) {
      yield* this.#work([name, amount(strokes, from, to, least, most), THIN]);
    }
    yield reached("refined");
  }

  *#portraitFocal(): Generator<Stroke> {
    const { parts, panes } = this.#eyes.house;
    if (parts !== undefined) yield* this.#hand.work(...PORTRAIT_ROOF);
    yield* this.#hand.work(...PORTRAIT_PLANES);
    yield* this.#hand.work(...PORTRAIT_LAND);
    yield* this.#hand.work(...PORTRAIT_THINGS);
    if (parts !== undefined) {
      yield* this.#hand.windows(panes.slice(0, PORTRAIT_WINDOWS));
    }
    yield* this.#hand.work(...PORTRAIT_FORMS);
  }

  *#portraitStructure(): Generator<Stroke> {
    const { parts } = this.#eyes.house;
    yield* this.#hand.work(...PORTRAIT_FOOT);
    if (parts !== undefined) {
      yield* this.#hand.work(...PORTRAIT_BEAMS);
      yield* this.#hand.work(...PORTRAIT_DOOR);
      yield* this.#hand.work(...PORTRAIT_FRAMES);
    }
    yield* this.#hand.work(...PORTRAIT_AROUND);
    yield* this.#hand.work(...PORTRAIT_ACCENTS);
  }

  *#pencil(limit: number): Generator<Stroke> {
    let count = 0;
    for (const stroke of this.#sketched()) {
      yield stroke;
      if (++count >= limit) return;
    }
  }
  *#strokes(some: Iterable<Stroke>): Generator<Step> {
    for (const stroke of some) yield { is: "stroke", stroke };
  }
  *#work(...works: readonly Work[]): Generator<Step> {
    for (const work of works) yield* this.#strokes(this.#hand.work(...work));
  }

  *#washes(): Generator<Stroke> {
    this.#canvas.bare.fill(1.6);
    yield* this.#hand.work(...WASH);
    yield* this.#hand.mend();
    yield* this.#hand.work(...FIRST);
  }
  *#focal(): Generator<Stroke> {
    const { parts, panes } = this.#eyes.house;
    if (parts !== undefined) yield* this.#hand.work(...ROOF);
    yield* this.#hand.work(...PLANES);
    yield* this.#hand.work(...LAND);
    yield* this.#hand.work(...THINGS);
    if (parts !== undefined) {
      yield* this.#hand.windows(panes.slice(0, WINDOWS));
    }
    yield* this.#hand.work(...FORMS);
  }
  *#structure(): Generator<Stroke> {
    const { parts } = this.#eyes.house;
    yield* this.#hand.work(...FOOT);
    if (parts !== undefined) {
      yield* this.#hand.work(...BEAMS);
      yield* this.#hand.work(...DOOR);
      yield* this.#hand.work(...FRAMES);
    }
    yield* this.#hand.work(...MEADOW);
    if (parts !== undefined) {
      yield* this.#hand.work(...FLOWERS);
      yield* this.#hand.work(...POSTS);
      yield* this.#hand.work(...STONES);
    }
    yield* this.#hand.work(...AROUND);
    yield* this.#hand.work(...ACCENTS);
    if (parts !== undefined) this.#spare(parts.bloom);
  }
  /** Nobody paints over his flowers. */
  #spare(flowers: Uint8Array): void {
    const { seen } = this.#eyes;
    const near = blurred(wider(flowers, seen, 7), seen, 1, 2);
    for (const name of ["meadow", "land"] as const) {
      const care = this.#eyes.care(name);
      for (let i = 0; i < care.length; i++) {
        care[i] = (care[i] as number) * (1 - (near[i] as number));
      }
    }
  }
  *#onward(): Generator<Step> {
    const hasParts = this.#eyes.house.parts !== undefined;
    for (let turn = 0; turn < ROUNDS; turn++) {
      const large = turn % 2 === 1 ? "meadow" : "land";
      const small = SMALLS[turn % SMALLS.length] as (typeof SMALLS)[number];
      const isKnown = hasParts || small === "around";
      const form = MENDS[turn % MENDS.length] as (typeof MENDS)[number];
      yield* this.#work(
        [large, amount(4, 84 - 2 * turn, 50, 3, 5), GLAZE],
        [form, amount(6, 34, 18, 4, 7), MENDED],
        [isKnown ? small : "form", amount(4, 13, 7, 3, 5), SMALL],
        ["small", amount(16, 9, 6, 5, 9), THIN],
      );
    }
  }
}
const reached = (stage: Stage): Step => ({ is: "reached", stage });

/** All that he does with a place, from the first stroke to the last. The same place is always painted the same way. */
export const plan = (seen: Seen, order: PlanOrder): Generator<Step> =>
  new Plan(seen, order).steps();
