import { expect, it } from "vitest";
import { Pace } from "./pace.ts";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** How often Jev is asked in ten days when a new commit comes every so often, and each asking takes so many requests. */
function askings(every: number, requests: number): number {
  const pace = new Pace();
  let count = 0;
  for (let now = 0; now < 10 * DAY; now += every) {
    if (pace.wait(now) > 0) continue;
    pace.asked(requests, now);
    count++;
  }
  return count;
}

it("asks at once for a commit that comes after a while", () => {
  const pace = new Pace();
  expect(pace.wait(0)).toBe(0);
  pace.asked(8, 0);
  expect(pace.wait(1_000)).toBeGreaterThan(0);
  expect(pace.wait(10 * MINUTE)).toBe(0);
});

it("asks less and less for a folder that never comes to rest", () => {
  // The most requests a day, for a small edit and for a whole project of 500 files.
  expect((askings(MINUTE, 8) * 8) / 10).toBeLessThan(600);
  expect((askings(MINUTE, 2_000) * 2_000) / 10).toBeLessThan(10_000);
});

it("doesn't wait when nothing went out", () => {
  const pace = new Pace();
  pace.asked(0, 0);
  expect(pace.wait(1)).toBe(0);
});
