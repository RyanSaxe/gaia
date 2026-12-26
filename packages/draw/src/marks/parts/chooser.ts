// Chooses how many marks each block of uses shows, and puts neighbors that agree into
// one row. While it chooses it finds how far the eye may move before any of them would
// choose otherwise.

import { EASE } from "../../seen/takeover.ts";
import { PER_STAND } from "../../view/stand.ts";
import { type Call, type Calls, LEAST, MOST } from "../chip/calls.ts";
import { counted, uncounted } from "../crown.ts";
import type { Country } from "../patch.ts";
import { FACTS } from "./blocks.ts";
import { AT, type Kept, type Moment, ROW, joinBalls, roomFor } from "./kept.ts";
import type { HeldRun, HeldUses } from "./uses.ts";

/** How a run is drawn. */
export interface Drawing {
  readonly drape: number;
  readonly isShaded: boolean;
  /** Marks shrink away round so many pixels, and flowers round so many below zero. 0 leaves all. */
  readonly leave: number;
  /** The least distance to reckon with. */
  readonly near: number;
  readonly country?: Country | undefined;
  /** Above zero only what lies beyond about so many meters is drawn, below zero only what lies nearer, and between them both. */
  readonly cut: number;
  /** How many times larger the marks of a crown join than others near by, and more so with distance. 0 for all that is no crown. */
  readonly crown: number;
}

/** The share of `leave` below which nothing is left of a mark. */
export const GONE = 0.7;
/** Meters that the ball of a block has to spare for the wind. */
const SPARE = 1;
/** What no block shows. */
const NONE = -1;

/** How many marks a row has room for that shows `slots` marks of each of so many uses, or of the first of them. */
export function squaresFor(count: number, slots: number): number {
  let room = LEAST;
  while (room < MOST && room < count * slots) room *= 4;
  // One that would be half empty is cut in two.
  return room > LEAST && count * slots < 0.6 * room ? room / 4 : room;
}

const same = (meters: number): number => meters;

/** What all blocks of a run have in common while they choose. */
interface Choosing {
  readonly uses: HeldUses;
  readonly run: HeldRun;
  /** The list and where in it the eight numbers of its stand begin. */
  readonly stands: Float32Array;
  readonly at: number;
  readonly drawing: Drawing;
  /** Pixels of a meter at a distance of one, as the thing is scaled. */
  readonly pixels: number;
  readonly cos: number;
  readonly sin: number;
  /** Where its balls begin. */
  readonly first: number;
}

export class Chooser {
  readonly #calls: Calls;
  #now!: Moment;
  #kept!: Kept;
  #slack = 0;
  #made = 0;
  #rows = new Float32Array(ROW * 64);
  readonly #callOf: Call[] = [];
  /** For each row its first use within its run, the first block of its run, and the uses in a block. */
  #of = new Int32Array(3 * 64);
  #order = new Int32Array(64);
  #blocks = 0;
  #balls = new Float32Array(4 * 256);
  // What the last block shows.
  #level = NONE;
  #slots = 0;
  #isSmall = false;

  constructor(calls: Calls) {
    this.#calls = calls;
  }

  /** Begins to choose rows. All that is added until `close` is theirs. */
  open(kept: Kept, now: Moment): void {
    this.#now = now;
    this.#kept = kept;
    this.#slack = 1e9;
    this.#made = 0;
    this.#blocks = 0;
  }

  /** Whether `distance` is less than `limit`, for a distance that changes by no more than the eye moves. The rows hold until the answer would be another. */
  under(distance: number, limit: number): boolean {
    this.#slack = Math.min(this.#slack, Math.abs(distance - limit));
    return distance < limit;
  }

  add(
    uses: HeldUses,
    run: HeldRun,
    stands: Float32Array,
    at: number,
    drawing: Drawing,
  ): void {
    const turn = stands[at + 4] as number;
    const count = Math.ceil(run.count / uses.each);
    const first = this.#blocks;
    this.#blocks += count;
    this.#balls = roomFor(this.#balls, this.#blocks * 4);
    const choosing: Choosing = {
      uses,
      run,
      stands,
      at,
      drawing,
      pixels: (stands[at + 3] as number) * this.#now.sizes.film,
      cos: Math.cos(turn),
      sin: Math.sin(turn),
      first,
    };
    let from = 0;
    let [level, slots, isSmall] = [NONE, 0, false];
    for (let b = 0; b <= count; b++) {
      this.#level = NONE;
      if (b < count) this.#choose(choosing, b);
      const isAlike =
        this.#level === level &&
        (level === NONE ||
          (this.#slots === slots && this.#isSmall === isSmall));
      if (isAlike && b < count) continue;
      if (level !== NONE) {
        const start = from * uses.each;
        const end = Math.min(b * uses.each, run.count);
        this.#cut(choosing, start, end - start, { level, slots, isSmall });
      }
      from = b;
      [level, slots, isSmall] = [this.#level, this.#slots, this.#isSmall];
    }
  }

  /** Finds the ball of a block where the thing stands, and what the block shows. */
  #choose(choosing: Choosing, b: number): void {
    const { run, stands, at, drawing, first, cos, sin } = choosing;
    const [facts, o, q] = [run.blocks, b * FACTS, (first + b) * 4];
    const scale = stands[at + 3] as number;
    const [bx, by] = [facts[o] as number, facts[o + 1] as number];
    const bz = facts[o + 2] as number;
    const x = (stands[at] as number) + (bx * cos + bz * sin) * scale;
    const y = (stands[at + 1] as number) + by * scale;
    const z = (stands[at + 2] as number) + (-bx * sin + bz * cos) * scale;
    const r = (facts[o + 3] as number) * scale + SPARE;
    this.#balls[q] = x;
    this.#balls[q + 1] = y;
    this.#balls[q + 2] = z;
    this.#balls[q + 3] = r;
    const [ex, ey, ez] = this.#now.eye;
    const away = Math.sqrt((x - ex) ** 2 + (y - ey) ** 2 + (z - ez) ** 2);
    const edge = Math.max(0.5, drawing.near, away - r);
    if (this.#isGone(choosing, away, r)) return;
    if (this.#hasLeft(choosing, facts[o + 7] as number, edge)) return;
    this.#setLevel(choosing, o, edge);
  }

  /** Whether another form of the thing is drawn there instead. */
  #isGone({ drawing: { cut } }: Choosing, away: number, r: number): boolean {
    if (cut > 0) return this.under(away + r, cut * EASE.from);
    return cut < 0 && !this.under(away - r, -cut * EASE.to);
  }

  /** Whether all its marks are too thin to be seen. */
  #hasLeft(
    { drawing: { leave }, pixels }: Choosing,
    stem: number,
    edge: number,
  ): boolean {
    if (leave === 0) return false;
    return !this.under(edge, (stem * pixels) / (Math.abs(leave) * GONE));
  }

  #setLevel(
    { uses, run, drawing: { crown }, pixels }: Choosing,
    o: number,
    edge: number,
  ): void {
    const { joins, point } = this.#now.sizes;
    const facts = run.blocks;
    const finest = facts[o + 8] as number;
    const least = joins[uses.table ? "clumps" : "parts"] * (crown || 1);
    const [far, back] = crown ? [counted, uncounted] : [same, same];
    // Meters within which a mark of the coarsest level would be too large.
    const full = ((facts[o + 4] as number) * pixels) / least;
    const wanted = Math.ceil(Math.log2(full / far(edge))) - 1;
    const level = Math.min(finest, Math.max(0, wanted));
    // The next coarser level begins at the first of these, and the next finer one at the second.
    if (level > 0) this.under(edge, back(full / 2 ** level));
    if (level < finest) this.under(edge, back(full / 2 ** (level + 1)));
    const said = facts[o + 5] as number;
    const usual = Math.abs(said);
    const radius =
      level === finest
        ? usual
        : Math.min(facts[o + 6] as number, usual * 2 ** (finest - level));
    const byShape = said < 0 ? point.usual : point.compact;
    const largest = run.look.isSoft ? point.soft : byShape;
    this.#level = level;
    this.#slots = level === finest ? (facts[o + 9] as number) : 4 ** level;
    this.#isSmall = !this.under(edge, (radius * pixels) / largest);
  }

  /** Makes rows of some uses that show the same. */
  #cut(
    choosing: Choosing,
    from: number,
    count: number,
    shown: {
      readonly level: number;
      readonly slots: number;
      readonly isSmall: boolean;
    },
  ): void {
    const { uses, run, drawing, first } = choosing;
    const { spot, table, each } = uses;
    const { slots, isSmall } = shown;
    const alike = {
      look: run.look,
      page: spot.page,
      texture: spot.strip.texture,
      isClumps: table !== undefined,
      isShaded: drawing.isShaded,
      isSmall,
    };
    for (let done = 0; done < count;) {
      const room = squaresFor(count - done, slots);
      const most = Math.max(1, Math.floor(room / slots));
      const take = Math.min(count - done, most);
      const i = this.#made++;
      this.#callOf[i] = this.#calls.of({ ...alike, room });
      this.#of = roomFor(this.#of, (i + 1) * 3);
      this.#of[i * 3] = from + done;
      this.#of[i * 3 + 1] = first;
      this.#of[i * 3 + 2] = each;
      this.#write(i, choosing, { from: from + done, take, ...shown });
      done += take;
    }
  }

  #write(
    i: number,
    { uses, run, stands, at, drawing }: Choosing,
    {
      from,
      take,
      slots,
      level,
    }: {
      readonly from: number;
      readonly take: number;
      readonly slots: number;
      readonly level: number;
    },
  ): void {
    const o = i * ROW;
    const rows = (this.#rows = roomFor(this.#rows, o + ROW));
    const { drape, leave, country, cut, crown } = drawing;
    for (let k = 0; k < PER_STAND; k++) rows[o + k] = stands[at + k] as number;
    rows.set(uses.low, o + 8);
    rows[o + 11] = drape;
    rows.set(uses.size, o + 12);
    rows[o + 15] = leave;
    rows[o + AT.start] = run.start + from;
    rows[o + AT.count] = take;
    rows[o + AT.slots] = slots;
    rows[o + 19] = uses.spot.at * 8 + level;
    rows[o + 20] = country?.first ?? -1;
    rows[o + 21] = country?.second ?? -1;
    rows[o + 22] = cut;
    rows[o + 23] = uses.table?.at ?? 0;
    if (country) {
      rows.set(country.box, o + 24);
      rows.set(country.shares, o + 28);
    } else {
      rows.fill(0, o + 24, o + ROW);
      rows[o + 25] = crown;
    }
  }

  /** Hands over the rows, those of one call next to each other, and says how far the eye may move. */
  close(): number {
    const [kept, count] = [this.#kept, this.#made];
    this.#sort(count);
    kept.count = count;
    kept.rows = roomFor(kept.rows, count * ROW);
    kept.alike = roomFor(kept.alike, count);
    kept.of = roomFor(kept.of, count * 3);
    kept.balls = roomFor(kept.balls, count * 4);
    kept.blocks = roomFor(kept.blocks, this.#blocks * 4);
    kept.blocks.set(this.#balls.subarray(0, this.#blocks * 4));
    for (let to = 0; to < count; to++) this.#hand(to);
    for (let i = count - 1; i >= 0; i--) {
      const isAlike = i + 1 < count && kept.calls[i + 1] === kept.calls[i];
      kept.alike[i] = isAlike ? (kept.alike[i + 1] as number) + 1 : 1;
    }
    if (count > 0) joinBalls(kept.balls, [0, count - 1], kept.ball, 0);
    // A little less, since distances are rounded.
    return Math.max(0, this.#slack - 0.002);
  }

  #hand(to: number): void {
    const kept = this.#kept;
    const from = this.#order[to] as number;
    const row = this.#rows.subarray(from * ROW, (from + 1) * ROW);
    kept.rows.set(row, to * ROW);
    kept.calls[to] = this.#callOf[from] as Call;
    kept.of.set(this.#of.subarray(from * 3, (from + 1) * 3), to * 3);
    const [first, blocks, each] = this.#of.subarray(from * 3) as unknown as [
      number,
      number,
      number,
    ];
    const last = first + (row[AT.count] as number) - 1;
    const range = [
      blocks + Math.floor(first / each),
      blocks + Math.floor(last / each),
    ] as const;
    joinBalls(kept.blocks, range, kept.balls, to);
  }

  /** Rows of one call come together, and else they stay in the order in which they were found. */
  #sort(count: number): void {
    const order = (this.#order = roomFor(this.#order, count));
    const idOf = (i: number): number => (this.#callOf[i] as Call).id;
    for (let i = 0; i < count; i++) {
      let to = i;
      while (to > 0 && idOf(order[to - 1] as number) > idOf(i)) {
        order[to] = order[to - 1] as number;
        to--;
      }
      order[to] = i;
    }
  }
}
