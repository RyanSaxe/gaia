import { describe, expect, it } from "vitest";
import type { MapThing } from "../../easel/first/map.ts";
import { type Village, orderOf } from "./order.ts";

const FORM = 1.6;
const PLACES = [0.1, 0.3, 0.5, 0.7, 0.9];
const villages: Village[] = PLACES.map((x, i) => ({
  id: `dir:src/${i}`,
  x,
  y: 0.5,
  // The builder is through with the ones to the right first, and with all of them late.
  when: 0.9 - i / 50,
}));
const home = (folder: number): MapThing => ({
  id: `file:src/${folder}/index.ts`,
  is: "home",
  x: PLACES[folder] as number,
  y: 0.6,
  meter: 0.01,
  turn: 0,
  dark: [0, 0, 0],
  light: [1, 1, 1],
  when: 0.9,
});
const homes = PLACES.map((_, i) => home(i));

describe("the order in which the villages of a map are painted", () => {
  const order = orderOf(villages, homes, FORM);
  const whens = homes.map(({ x, y }) => order.thing(x, y));

  it("begins with the one that is built first, within a minute of half an hour", () => {
    expect(whens.at(-1)).toBeLessThan(1 / 30);
    expect(whens).toEqual(whens.toSorted((a, b) => b - a));
  });
  it("goes on evenly over the time, so that there is one more after each part of it", () => {
    for (const share of [0.3, 0.55, 0.8]) {
      const there = whens.filter((when) => when <= share).length;
      expect(Math.abs(there - share * PLACES.length)).toBeLessThanOrEqual(1);
    }
  });
  it("begins with a village of several houses, if there is one", () => {
    const street = [0, 1, 2].map((i) => ({
      ...home(2),
      id: `file:src/2/${i}.ts`,
    }));
    const { thing } = orderOf(villages, [...homes, ...street], FORM);
    expect(thing(0.5, 0.6)).toBeLessThan(1 / 30);
    expect(thing(0.9, 0.6)).toBeGreaterThan(1 / 30);
  });
  it("has the land of a village before its houses, and all before the end", () => {
    homes.forEach(({ x, y }, i) => {
      expect(order.land(x, y)).toBeLessThan(whens[i] as number);
    });
    expect(Math.max(...whens)).toBeLessThan(1);
  });
  it("takes its time with a world that is one village, or has none with a name", () => {
    for (const few of [villages.slice(0, 1), []]) {
      const { thing } = orderOf(few, homes, FORM);
      expect(thing(0.5, 0.6)).toBeGreaterThan(0.2);
    }
  });
});
