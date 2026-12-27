import { expect, it } from "vitest";
import { KEYS, keysToldOf } from "./keys.ts";

it("the menu tells of every key that the world listens to", () => {
  const told = keysToldOf();
  const unlike = {
    " ": "Space",
    "/": "/",
    arrowup: "Up",
    pagedown: "Page Down",
  };
  for (const name of Object.values(unlike)) expect(told).toContain(name);
  const letters = Object.values(KEYS)
    .flat()
    .filter((key) => /^[a-z]$/.test(key));
  expect(letters.length).toBeGreaterThan(8);
  for (const letter of letters) {
    expect(told).toMatch(new RegExp(`\\b${letter.toUpperCase()}\\b`));
  }
});
