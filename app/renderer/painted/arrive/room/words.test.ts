import { expect, it } from "vitest";
import { lightAt } from "./hours.ts";
import { wallIn } from "./room.ts";
import { contrast, wordsOn } from "./words.ts";

it("words on the wall can be read at every hour", () => {
  for (let hour = 0; hour < 24; hour += 0.25) {
    const wall = wallIn(lightAt(hour));
    expect(contrast(wordsOn(wall), wall)).toBeGreaterThan(3.5);
  }
});
