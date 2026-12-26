import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { FromRenderer, Standing } from "../../world-service/protocol.ts";
import { beginsAt, tellStanding } from "./standing.ts";
import type { Ground } from "./walk/ground.ts";

/** Level land around a house, ten meters wide, that ends 100 meters from its middle. */
const ground: Ground = {
  floor: () => 0,
  water: () => undefined,
  adrift: () => 0,
  beyond: (x, z) => Math.hypot(x, z) - 100,
  clear: (x, z) =>
    Math.max(Math.abs(x), Math.abs(z)) < 5
      ? { x: 5 * (Math.sign(x) || 1), z, lift: 0 }
      : { x, z, lift: 0 },
  wall: (x, z) => ({ x, z }),
  isWalled: () => false,
};
const START = { x: 50, z: 50, yaw: 1 };
const last: Standing = { x: 20, z: -8, yaw: 2, pitch: 0.3 };

it("somebody begins where they stood last, with their eyes on the same thing", () => {
  expect(beginsAt(ground, START, last)).toEqual(last);
});

it("somebody in whose place a house was built begins beside it", () => {
  const { x, z, yaw, pitch } = beginsAt(ground, START, { ...last, x: 1, z: 1 });
  expect(Math.max(Math.abs(x), Math.abs(z))).toBeGreaterThanOrEqual(5);
  expect(Math.hypot(x, z)).toBeLessThan(8);
  expect({ yaw, pitch }).toEqual({ yaw: 2, pitch: 0.3 });
});

it("everybody starts at the same place the first time, and when the land is gone where they stood", () => {
  expect(beginsAt(ground, START, undefined)).toBe(START);
  expect(beginsAt(ground, START, { ...last, x: 900 })).toBe(START);
});

let page = new EventTarget();
beforeEach(() => {
  vi.useFakeTimers();
  page = new EventTarget();
  vi.stubGlobal("window", page);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("the page tells where somebody stands as they walk and when it goes away, and nothing twice", () => {
  const sent: FromRenderer[] = [];
  let now = last;
  tellStanding({ send: (message) => void sent.push(message) }, () => now);
  vi.advanceTimersByTime(60_000);
  page.dispatchEvent(new Event("pagehide"));
  expect(sent).toEqual([]);
  now = { ...last, x: 25 };
  vi.advanceTimersByTime(10_000);
  expect(sent).toEqual([{ type: "world.standing", standing: now }]);
  now = { ...last, x: 26 };
  page.dispatchEvent(new Event("pagehide"));
  expect(sent.at(-1)).toEqual({ type: "world.standing", standing: now });
  expect(sent).toHaveLength(2);
});
