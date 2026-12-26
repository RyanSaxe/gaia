import { describe, expect, it } from "vitest";
import { type Planned, Tempo } from "./tempo.ts";

const BEAT = 1 / 60;
const LOADING = {
  sketched: 5,
  washed: 5,
  covered: 12,
  closed: 20,
  painted: 90,
  ended: 280,
};
const OVER = {
  sketched: 0,
  washed: 2.9,
  covered: 7.6,
  closed: 13.6,
  painted: 61.6,
  ended: 400,
};
const dips = Array.from({ length: 560 }, (_, i) => 5 + i / 2 + (i % 3) / 9);

interface Case {
  /** When the place is ready, and when somebody presses a key, in seconds. */
  readonly there: number;
  readonly wish?: number;
  readonly most?: number;
  readonly isOver?: boolean;
}
interface Moment {
  readonly since: number;
  readonly clock: number;
  readonly isDry: boolean;
  readonly again: Tempo["again"];
}
/** Plays a picture from its first moment until the brush is dry. */
function play({
  there,
  wish = Infinity,
  most = 120,
  isOver = false,
}: Case): Moment[] {
  const planned: Planned = { marks: isOver ? OVER : LOADING, dips };
  const tempo = new Tempo(planned, isOver);
  const seen: Moment[] = [];
  for (let since = 0; since < most && !tempo.isDry; since += BEAT) {
    tempo.step(BEAT, {
      since,
      share: Math.min(1, since / there),
      isReady: since >= there,
      isEager: since >= wish,
    });
    const { clock, isDry, again } = tempo;
    seen.push({ since, clock, isDry, again });
  }
  return seen;
}
const endOf = (one: Case): Moment => play(one).at(-1) as Moment;
/** Seconds that somebody waits once the place is ready. */
const waitOf = (one: Case): number => endOf(one).since - one.there;
/** The longest time without a mark. */
function longestRest(moments: readonly Moment[]): number {
  let longest = 0;
  let last = moments[0] as Moment;
  for (const moment of moments) {
    if (moment.clock > last.clock) last = moment;
    longest = Math.max(longest, moment.since - last.since);
  }
  return longest;
}
/** Seconds of the clock in the second after a moment, for a world that comes at `there`. */
const paceAt = (there: number, at: number): number => {
  const seen = play({ there, most: 600 });
  const clockAt = (since: number): number =>
    seen.find((moment) => moment.since > since)?.clock ?? 0;
  return clockAt(at + 1) - clockAt(at);
};

const CASES: readonly Case[] = [
  { there: 0 },
  { there: 0, wish: 0 },
  { there: 0.4, wish: 0.2 },
  { there: 1.5 },
  { there: 1.5, wish: 1 },
  { there: 3, wish: 2.9 },
  { there: 5 },
  { there: 6, wish: 6.2 },
  { there: 9, wish: 1 },
  { there: 30 },
  { there: 30, wish: 4 },
  { there: 90 },
];

describe("while a world loads", () => {
  it.each(CASES)("closes sky and land before the brush is dry: %j", (one) => {
    const end = endOf(one);
    expect(end.isDry).toBe(true);
    expect(end.clock).toBeGreaterThanOrEqual(LOADING.closed);
    expect(end.since).toBeGreaterThanOrEqual(one.there);
  });
  it.each([0, 1.5, 5, 9])(
    "lets somebody in soon after %d seconds, and sooner with a key",
    (there) => {
      const calm = waitOf({ there });
      const hurried = waitOf({ there, wish: there });
      expect(calm).toBeLessThan(2.6);
      expect(hurried).toBeLessThan(1.9);
      expect(hurried).toBeLessThanOrEqual(calm);
    },
  );
  it("hardly lets anybody wait once the coats are closed", () => {
    expect(waitOf({ there: 30 })).toBeLessThan(0.6);
    expect(waitOf({ there: 60 })).toBeLessThan(0.6);
  });
  it("empties the brush before it stops", () => {
    const { clock } = endOf({ there: 30 });
    const nearest = Math.min(...dips.map((dip) => Math.abs(dip - clock)));
    expect(nearest).toBeLessThan(0.05);
  });
  it.each([...CASES, { there: 600, most: 600 }])(
    "never stands still: %j",
    (one) => {
      expect(longestRest(play(one))).toBeLessThan(0.4);
    },
  );
  it("closes the coats soon, and then takes its time for a world that does", () => {
    const seen = play({ there: 600, most: 600 });
    const closed = seen.find(({ clock }) => clock >= LOADING.closed);
    expect(closed?.since).toBeLessThan(6);
    expect(paceAt(6, 4)).toBeGreaterThan(paceAt(600, 40) * 1.5);
    expect(paceAt(600, 150)).toBeCloseTo(1, 1);
  });
  it("lays the calm part again and again for one that takes ten minutes, whole and without a gap", () => {
    const again = play({ there: 600, most: 600 }).flatMap((moment) =>
      moment.again === undefined ? [] : [moment.again],
    );
    expect(again.at(-1)?.turn).toBeGreaterThan(1);
    again.forEach(({ from, to, turn }, i) => {
      expect(from).toBeGreaterThanOrEqual(LOADING.painted);
      expect(to).toBeGreaterThan(from);
      const before = again[i - 1];
      if (before?.turn === turn) expect(from).toBeCloseTo(before.to, 6);
    });
  });
});

describe("over another picture", () => {
  it("always finishes the first big shapes, in less than a second", () => {
    const end = endOf({ there: 0, isOver: true });
    expect(end.clock).toBeGreaterThanOrEqual(OVER.washed);
    expect(end.since).toBeLessThan(0.75);
  });
  it.each([0.7, 1.2, 4])("stops as soon as the place is ready: %d", (there) => {
    expect(waitOf({ there, isOver: true })).toBeLessThan(0.25);
  });
});
