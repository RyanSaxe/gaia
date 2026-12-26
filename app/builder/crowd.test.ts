import { expect, it } from "vitest";
import { Crowd, type Memory } from "./crowd.ts";

const GB = 2 ** 30;

interface Computer {
  readonly all: number;
  /** What other programs hold, by the number of the look. */
  readonly others?: (look: number) => number;
  readonly offered?: number;
  /** What all threads share, and what each takes. */
  readonly shared?: number;
  readonly each?: number;
}

/** How many threads work after each look. */
function worked({
  all,
  others = (): number => 0,
  offered = 12,
  shared = 0.5 * GB,
  each = 0.3 * GB,
}: Computer): readonly number[] {
  let working = 0;
  let looks = 0;
  const crowd = new Crowd({
    offered,
    look: (): Memory => {
      const held = shared + working * each;
      return { held, free: Math.max(0, all - held - others(looks++)), all };
    },
  });
  working = crowd.begin();
  crowd.stop();
  const counts = [working];
  for (let k = 0; k < 90; k++) {
    crowd.look();
    working = crowd.after(working);
    counts.push(working);
  }
  return counts;
}

const last = (counts: readonly number[]): number => counts.at(-1) as number;

it("as many threads work as there is memory for, and no more than are offered", () => {
  // 0.5 and 10 times 0.3 are 3.5.
  const counts = worked({ all: 128 * GB });
  expect(last(counts)).toBe(10);
  expect(Math.max(...counts)).toBe(10);
  expect(last(worked({ all: 128 * GB, each: 0.1 * GB }))).toBe(12);
  expect(last(worked({ all: 128 * GB, offered: 3 }))).toBe(3);
});

it("threads that begin on what others left behind have only the rest", () => {
  const counts = worked({ all: 128 * GB, shared: 2.8 * GB });
  expect(counts[0]).toBe(1);
  // 2.8 and twice 0.3 are 3.4.
  expect(Math.max(...counts)).toBe(2);
});

it("a small computer has fewer", () => {
  expect(last(worked({ all: 8 * GB }))).toBe(4);
  expect(new Set(worked({ all: GB }))).toEqual(new Set([1]));
});

it("threads go when other programs need the memory, and come back after them", () => {
  const others = (look: number): number =>
    look > 30 && look < 60 ? 14 * GB : 6 * GB;
  const counts = worked({ all: 16 * GB, others });
  expect(counts[30]).toBeGreaterThan(8);
  expect(counts[59]).toBeLessThan(3);
  expect(last(counts)).toBe(counts[30]);
});

it("threads that turn out to need more go, and aren't called back", () => {
  let held = 1 * GB;
  const look = (): Memory => ({
    held,
    free: 64 * GB,
    all: 128 * GB,
  });
  const crowd = new Crowd({ offered: 4, look });
  const looked = (working: number): number => {
    crowd.look();
    crowd.look();
    return crowd.after(working);
  };
  expect(looked(3)).toBe(4);
  held = 3.7 * GB;
  expect(looked(4)).toBe(3);
  held = 1 * GB;
  expect(looked(3)).toBe(3);
});
