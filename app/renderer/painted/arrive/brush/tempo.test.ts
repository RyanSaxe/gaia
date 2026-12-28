import { describe, expect, it } from "vitest";
import { LOAD_BEAT, OVER_STUDY, type Planned, Tempo } from "./tempo.ts";

const BEAT = 1 / 60;
const LOADING = {
  sketched: 5,
  washed: 5,
  covered: 12,
  closed: 20,
  painted: 90,
  refined: 180,
  ended: 280,
};
const OVER = {
  sketched: 0,
  washed: 2.9,
  covered: 7.6,
  closed: 13.6,
  painted: 61.6,
  refined: 191.6,
  ended: 400,
};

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
  const planned: Planned = {
    marks: isOver ? OVER : LOADING,
  };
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
  it.each(CASES)(
    "lets somebody in at once when the world is there, however far he is: %j",
    (one) => {
      const end = endOf(one);
      expect(end.isDry).toBe(true);
      expect(end.since).toBeGreaterThanOrEqual(one.there);
      expect(waitOf(one)).toBeLessThan(0.2);
    },
  );
  it("closes sky and land in a world that takes a while", () => {
    for (const there of [9, 30, 90]) {
      expect(endOf({ there }).clock).toBeGreaterThanOrEqual(LOADING.closed);
    }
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
      expect(from).toBeGreaterThanOrEqual(LOADING.refined);
      expect(to).toBeGreaterThan(from);
      const before = again[i - 1];
      if (before?.turn === turn) expect(from).toBeCloseTo(before.to, 6);
    });
  });
});

describe("over another picture", () => {
  it("paints a balanced 7-second study through full detail before opening the portal", () => {
    const end = endOf({ there: 0, isOver: true });
    expect(end.clock).toBeGreaterThanOrEqual(OVER.closed);
    expect(end.since).toBeGreaterThanOrEqual(OVER_STUDY - 0.1);
    expect(end.since).toBeLessThanOrEqual(OVER_STUDY + 0.1);
  });
  it("stops early once refined when a shorter study finishes before 7 seconds", () => {
    const compact = {
      ...OVER,
      washed: 1.2,
      covered: 2.4,
      closed: 3.6,
      painted: 5.0,
      refined: 7.0,
    };
    const tempo = new Tempo({ marks: compact }, true);
    let since = 0;
    while (!tempo.isDry && since < 9) {
      tempo.step(BEAT, { since, share: 1, isReady: true, isEager: false });
      since += BEAT;
    }
    expect(tempo.isDry).toBe(true);
    expect(tempo.clock).toBeGreaterThanOrEqual(compact.refined);
    expect(since).toBeLessThanOrEqual(OVER_STUDY + 0.1);
  });
  it.each([0.7, 1.2, 4])(
    "skips the map study immediately when the person taps or presses a key once ready: %d",
    (there) => {
      expect(waitOf({ there, wish: there, isOver: true })).toBeLessThan(0.1);
    },
  );
});

describe("finishing the brush load in hand", () => {
  it("begins searching graphite lines immediately and finishes them within half a second", () => {
    const seen = play({ there: 10 });
    expect(seen[0]?.clock).toBeGreaterThan(0);
    const sketched = seen.find(({ clock }) => clock >= LOADING.sketched);
    expect(sketched?.since).toBeLessThan(0.5);
  });
  it("completes the current brush load within the finish beat when the world is ready", () => {
    const tempo = new Tempo({ marks: LOADING }, false);
    let since = 0;
    while (since < 2) {
      tempo.step(BEAT, { since, share: 0.5, isReady: false, isEager: false });
      since += BEAT;
    }
    const target = tempo.clock + 0.9;
    const readyAt = since;
    while (!tempo.isDry && since < 5) {
      tempo.step(BEAT, {
        since,
        share: 1,
        isReady: true,
        isEager: false,
        loadEnd: target,
      });
      since += BEAT;
    }
    expect(tempo.isDry).toBe(true);
    expect(tempo.clock).toBeCloseTo(target, 2);
    expect(since - readyAt).toBeLessThanOrEqual(LOAD_BEAT + BEAT * 2);
  });
  it("caps the finish beat even when a brush load would run longer", () => {
    const tempo = new Tempo({ marks: LOADING }, false);
    let since = 0;
    while (since < 2) {
      tempo.step(BEAT, { since, share: 0.5, isReady: false, isEager: false });
      since += BEAT;
    }
    const readyAt = since;
    const target = tempo.clock + 20;
    while (!tempo.isDry && since < 5) {
      tempo.step(BEAT, {
        since,
        share: 1,
        isReady: true,
        isEager: false,
        loadEnd: target,
      });
      since += BEAT;
    }
    expect(tempo.isDry).toBe(true);
    expect(since - readyAt).toBeLessThan(0.7);
  });
  it("skips the finish beat immediately on any key press or click", () => {
    const tempo = new Tempo({ marks: LOADING }, false);
    let since = 0;
    while (since < 2) {
      tempo.step(BEAT, { since, share: 0.5, isReady: false, isEager: false });
      since += BEAT;
    }
    const target = tempo.clock + 1.5;
    // Enter the finish beat, then interrupt it with eager input on the next beat.
    tempo.step(BEAT, {
      since,
      share: 1,
      isReady: true,
      isEager: false,
      loadEnd: target,
    });
    expect(tempo.isDry).toBe(false);
    since += BEAT;
    tempo.step(BEAT, {
      since,
      share: 1,
      isReady: true,
      isEager: true,
      loadEnd: target,
    });
    expect(tempo.isDry).toBe(true);
  });
});
