import { expect, it } from "vitest";
import { type LeftOpen, dialogSays } from "./judging.ts";

const says = (why: LeftOpen | null, spentUsd: number): string | null =>
  dialogSays({ why, spentUsd });

it("the dialog says what a project has cost and what a person can mend, and nothing else", () => {
  expect(says(null, 1.5)).toBe("This project has cost $1.50 this month.");
  expect(says("cost", 1.5)).toBe(
    "This project has cost $1.50 this month. The limit for this month is reached.",
  );
  expect(says("refused", 0)).toMatch(/refused the key/);
  expect(says("credit", 0)).toMatch(/openrouter\.ai\/settings\/credits/);
  for (const why of ["key", "time", "failed", null] as const) {
    expect(says(why, 0.004)).toBeNull();
  }
});
