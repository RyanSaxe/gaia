import { describe, expect, it } from "vitest";
import { formFor } from "./form.ts";
import { lightAt } from "./hours.ts";

describe("the room a window shows", () => {
  it.each([
    ["wide", 1600, 900],
    ["wide", 1024, 768],
    ["wide", 844, 390],
    ["even", 700, 700],
    ["even", 768, 1024],
    ["tall", 320, 480],
    ["tall", 375, 540],
    ["tall", 375, 667],
    ["tall", 390, 664],
    ["tall", 393, 600],
    ["tall", 393, 655],
    ["tall", 430, 655],
    ["tall", 430, 740],
    ["tall", 390, 844],
    ["tall", 360, 740],
  ])("is the %s one at %d by %d", (form, width, height) => {
    expect(formFor({ width, height })).toBe(form);
  });
});

describe("the light of the hour", () => {
  it("leaves the colors of noon as they are", () => {
    expect(lightAt(12)).toEqual([1, 1, 1]);
  });
  it("is dark and blue at night, but never black", () => {
    const [red, , blue] = lightAt(1);
    expect(red).toBeLessThan(blue);
    expect(red).toBeGreaterThan(0.4);
  });
  it("goes on over midnight without a jump", () => {
    const [before] = lightAt(23.99);
    const [after] = lightAt(0);
    expect(before).toBeCloseTo(after, 3);
  });
});
