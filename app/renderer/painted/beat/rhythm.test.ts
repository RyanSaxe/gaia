import { describe, expect, it } from "vitest";
import { type Rhythm, STEADY, isInRhythm, rhythmAt } from "./rhythm.ts";

/** A screen with 120 beats a second. */
const BEAT = 1000 / 120;

/** Goes on for so many seconds with a chip that needs so many milliseconds for a picture. */
function painting(
  seconds: number,
  needs: number,
  start: { readonly rhythm: Rhythm; readonly from: number } = {
    rhythm: STEADY,
    from: 0,
  },
): {
  readonly rhythm: Rhythm;
  readonly from: number;
  readonly pictures: number[];
} {
  let { rhythm } = start;
  const pictures: number[] = [];
  let [last, done] = [-Infinity, -Infinity];
  const end = start.from + seconds * 1000;
  for (let now = start.from; now < end; now += BEAT) {
    const since = now - last;
    const isIdle = done <= now;
    // One picture may wait behind the one that is being painted.
    const hasRoom = done - now < needs;
    rhythm = rhythmAt(rhythm, { now, since, isIdle, hasRoom });
    if (!hasRoom || !isInRhythm(rhythm, since)) continue;
    pictures.push(now);
    done = Math.max(done, now) + needs;
    last = now;
  }
  return { rhythm, from: end, pictures };
}

const steps = (pictures: readonly number[]): Set<number> =>
  new Set(
    pictures
      .slice(1)
      .map((at, i) => Math.round((at - (pictures[i] ?? 0)) / BEAT)),
  );

describe("the rhythm of pictures", () => {
  it("is every second beat on a chip that has no time to spare", () => {
    expect(steps(painting(30, 12).pictures)).toEqual(new Set([2]));
  });

  it("becomes every beat once a chip has shown that it can", () => {
    const start = painting(8, 3);
    const later = painting(4, 3, start);
    expect(steps(later.pictures)).toEqual(new Set([1]));
  });

  it("goes back to every second beat when the chip falls behind, and trusts it later than before", () => {
    const quick = painting(8, 3);
    const slow = painting(3, 14, quick);
    expect(steps(slow.pictures.slice(-20))).toEqual(new Set([2]));
    const after = painting(8, 3, slow);
    expect(after.rhythm.isEvery).toBe(false);
    expect(painting(20, 3, after).rhythm.isEvery).toBe(true);
  });
});
