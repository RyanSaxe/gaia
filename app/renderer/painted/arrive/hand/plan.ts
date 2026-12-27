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
/** Windows that are painted for themselves. */
const WINDOWS = 18;
/** Rounds he goes on for a world that takes its time. */
const ROUNDS = 16;

type Work = readonly [name: Care, amount: Amount, how: How];

const amount = (
  strokes: number,
  from: number,
  to: number,
  ...load: [least: number, most: number]
): Amount => ({ strokes, from, to, load });

const WET = { wet: 0.55, pick: 0.16, load: 1.5, dry: 0.06, body: 0.22 };
const LINE = {
  long: 9,
  stop: 0.12,
  pick: 0.04,
  body: 0.4,
  load: 1.3,
  dry: 0.16,
};
const LIGHT = {
  reach: 0.14,
  long: 7,
  stop: 0.055,
  ...WET,
  wet: 0.5,
  pick: 0.06,
  load: 1.35,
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
/** Thin and broad: everything gets its color. */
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
const COAT: Work = [
  "cover",
  amount(150, 150, 64, 4, 10),
  {
    reach: 0.16,
    long: 4.5,
    stop: 0.2,
    down: 0.8,
    wet: 0.2,
    pick: 0.14,
    body: 0.14,
    dry: 0.4,
    load: 1.06,
  },
];
/** Over it a wet coat that covers. What stays dry after this is meant. */
const CLOSE: Work = [
  "land",
  amount(150, 100, 46, 6, 12),
  { reach: 0.15, long: 6, stop: 0.085, ...WET },
];

/** The house as it is built: its planes, the ground it stands on, its beams, its windows and their bars. */
const PLANES: Work = [
  "planes",
  amount(80, 66, 36, 5, 11),
  { reach: 0.12, long: 8, stop: 0.13, ...WET },
];
const ROOF: Work = [
  "roof",
  amount(60, 58, 32, 4, 9),
  { reach: 0.12, long: 7, stop: 0.14, ...WET },
];
const FOOT: Work = [
  "foot",
  amount(26, 26, 16, 4, 8),
  {
    reach: 0.1,
    long: 6,
    stop: 0.12,
    pick: 0.08,
    body: 0.32,
    wet: 0.2,
    load: 1.3,
    dry: 0.12,
  },
];
const BEAMS: Work = [
  "beam",
  amount(110, 11, 8, 6, 12),
  { reach: 0.1, ...LINE },
];
const DOOR: Work = [
  "door",
  amount(8, 16, 9, 3, 5),
  { reach: 0.05, long: 5, stop: 0.12, pick: 0.04, body: 0.4 },
];
const FRAMES: Work = [
  "frame",
  amount(56, 6, 4.6, 4, 9),
  { reach: 0.05, ...LINE },
];

/** The light on meadow and path, and the flowers. */
const MEADOW: Work = ["meadow", amount(40, 60, 40, 4, 9), LIGHT];
const FLOWERS: Work = [
  "bloom",
  amount(64, 14, 8, 7, 15),
  {
    reach: 0.12,
    near: 0.2,
    long: 1.2,
    stop: 0.2,
    pick: 0.02,
    body: 0.6,
    load: 1.35,
    dry: 0.15,
  },
];
/** Trees, what stands about, and the stones of a wall. */
const THINGS: Work = [
  "things",
  amount(50, 58, 30, 4, 9),
  { reach: 0.12, long: 5, stop: 0.1, ...WET },
];
const POSTS: Work = [
  "post",
  amount(70, 11, 6, 6, 13),
  { reach: 0.1, near: 0.2, ...LINE },
];
const STONES: Work = [
  "stone",
  amount(34, 26, 14, 4, 9),
  {
    reach: 0.1,
    long: 4,
    stop: 0.1,
    pick: 0.06,
    body: 0.4,
    load: 1.3,
    dry: 0.18,
  },
];
const LAST_LIGHT: Work = ["meadow", amount(40, 44, 26, 4, 9), LIGHT];

/** What is not right yet, and a few light edges. */
const FORMS: Work = [
  "form",
  amount(150, 34, 15, 5, 11),
  {
    reach: 0.09,
    long: 5.5,
    stop: 0.085,
    pick: 0.08,
    body: 0.32,
    wet: 0.15,
    load: 1.3,
    dry: 0.14,
  },
];
const AROUND: Work = [
  "around",
  amount(60, 18, 9, 4, 9),
  { reach: 0.07, long: 4, stop: 0.1, pick: 0.05, body: 0.5 },
];
const ACCENTS: Work = [
  "accent",
  amount(40, 8, 5.5, 3, 7),
  { reach: 0.045, long: 7, stop: 0.1, pick: 0.04, body: 0.45 },
];

/** While somebody still waits he goes over all of it with ever thinner brushes: he closes what is still open, puts the forms right, and then sets the blades and twigs. */
const FINER = [
  ["land", 60, 58],
  ["form", 100, 34],
  ["form", 120, 22],
  ["small", 220, 15],
  ["small", 260, 11],
  ["small", 260, 9],
  ["small", 260, 7.5],
  ["small", 260, 6.5],
] as const;
const THIN: How = {
  reach: 0.1,
  near: 0.1,
  long: 9,
  stop: 0.13,
  pick: 0.03,
  body: 0.4,
  load: 1.3,
  dry: 0.1,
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

export interface PlanOrder {
  /** The size of the canvas in the pixels that strokes are given in, about four for a spot. */
  readonly canvas: Grid;
  /** Whether another picture hangs there already. Then there is no pencil, and first of all it is painted shut. */
  readonly isOver?: boolean;
}

class Plan {
  readonly #eyes: Eyes;
  readonly #canvas: Believed;
  readonly #hand: Hand;
  readonly #sketched: () => Generator<Stroke>;
  readonly #isOver: boolean;

  constructor(seen: Seen, { canvas: size, isOver = false }: PlanOrder) {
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
  }

  *steps(): Generator<Step> {
    if (!this.#isOver) yield* this.#strokes(this.#sketched());
    yield reached("sketched");
    if (this.#isOver) yield* this.#strokes(this.#washes());
    yield reached("washed");
    yield* this.#work(this.#isOver ? COAT_OVER : COAT);
    yield reached("covered");
    this.#canvas.bare.fill(0.22);
    yield* this.#work(CLOSE);
    yield reached("closed");
    yield* this.#strokes(this.#built());
    yield* this.#strokes(this.#grown());
    this.#canvas.look();
    yield* this.#work(FORMS, AROUND, ACCENTS);
    yield reached("painted");
    for (const [name, strokes, width] of FINER) {
      const some = amount(strokes, width, width * 0.8, 5, 11);
      yield* this.#work([name, some, THIN]);
    }
    yield reached("refined");
    yield* this.#onward();
    yield reached("ended");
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
  *#built(): Generator<Stroke> {
    const { parts, panes } = this.#eyes.house;
    yield* this.#hand.work(...PLANES);
    if (parts !== undefined) yield* this.#hand.work(...ROOF);
    yield* this.#hand.work(...FOOT);
    if (parts === undefined) return;
    yield* this.#hand.work(...BEAMS);
    yield* this.#hand.windows(panes.slice(0, WINDOWS));
    yield* this.#hand.work(...DOOR);
    yield* this.#hand.work(...FRAMES);
  }
  *#grown(): Generator<Stroke> {
    const { parts } = this.#eyes.house;
    yield* this.#hand.work(...MEADOW);
    if (parts !== undefined) yield* this.#hand.work(...FLOWERS);
    yield* this.#hand.work(...THINGS);
    if (parts !== undefined) {
      yield* this.#hand.work(...POSTS);
      yield* this.#hand.work(...STONES);
      this.#spare(parts.bloom);
    }
    yield* this.#hand.work(...LAST_LIGHT);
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
