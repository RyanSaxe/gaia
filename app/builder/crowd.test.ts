import { expect, it } from "vitest";
import { Crowd } from "./crowd.ts";

const GB = 2 ** 30;

/** Works with threads that each take so much, beside what they share, and tells how many worked after each look. */
function worked(
  room: number,
  { offered = 12, shared = 0.5 * GB, each = 0.3 * GB } = {},
): readonly number[] {
  let working = 0;
  const crowd = new Crowd({
    room,
    offered,
    look: (): number => shared + working * each,
  });
  working = crowd.first;
  const counts = [working];
  for (let k = 0; k < 60; k++) {
    crowd.look();
    working = crowd.after(working);
    counts.push(working);
  }
  return counts;
}

const last = (counts: readonly number[]): number => counts.at(-1) as number;

it("as many threads work as there is memory for, and no more than are offered", () => {
  expect(last(worked(100 * GB))).toBe(12);
  const some = worked(3 * GB);
  // 0.5 and 8 times 0.3 are 2.9.
  expect(last(some)).toBe(8);
  expect(Math.max(...some)).toBe(8);
  expect(last(worked(3 * GB, { offered: 3 }))).toBe(3);
});

it("goes on with one where there is hardly any memory", () => {
  expect(new Set(worked(0.1 * GB))).toEqual(new Set([1]));
});

it("lets threads go that turn out to need more, and doesn't call them back", () => {
  let held = 1 * GB;
  const crowd = new Crowd({
    room: 2 * GB,
    offered: 4,
    look: (): number => held,
  });
  const looked = (working: number): number => {
    crowd.look();
    crowd.look();
    return crowd.after(working);
  };
  expect(looked(3)).toBe(4);
  held = 2.1 * GB;
  expect(looked(4)).toBe(3);
  held = 1 * GB;
  expect(looked(3)).toBe(3);
});
