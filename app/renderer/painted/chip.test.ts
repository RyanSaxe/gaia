import { expect, it } from "vitest";
import { Chip, SOON } from "./chip.ts";

/** A window whose page can load again, on a clock of its own. */
function windowOf(): {
  readonly page: () => Chip;
  readonly wait: (ms: number) => void;
  readonly loads: () => number;
} {
  const all = new Map<string, string>();
  let [time, loads] = [1000, 0];
  const page = (): Chip =>
    new Chip({
      kept: {
        getItem: (key) => all.get(key) ?? null,
        setItem: (key, value) => void all.set(key, value),
        removeItem: (key) => void all.delete(key),
      },
      now: () => time,
      reload: () => void loads++,
    });
  return { page, wait: (ms) => void (time += ms), loads: () => loads };
}

it("a page that loses the chip loads again, and says so if that happens once more soon", () => {
  const { page, wait, loads } = windowOf();
  page().lost();
  const again = page();
  expect([loads(), again.hasGivenUp]).toEqual([1, false]);
  wait(SOON / 2);
  again.lost();
  expect([loads(), page().hasGivenUp]).toEqual([2, true]);
  // Somebody has the page load once more, and it tries from the beginning.
  const third = page();
  expect(third.hasGivenUp).toBe(false);
  third.lost();
  expect(page().hasGivenUp).toBe(false);
});

it("a page that loses the chip now and then goes on each time", () => {
  const { page, wait, loads } = windowOf();
  for (let i = 0; i < 4; i++) {
    const own = page();
    expect(own.hasGivenUp).toBe(false);
    own.lost();
    wait(SOON * 2);
  }
  expect(loads()).toBe(4);
});
