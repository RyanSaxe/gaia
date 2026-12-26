import { power } from "@gaia/numbers";
import { expect, it } from "vitest";

it("rounds to the nearest number, where the systems' own powers disagree", () => {
  // Worked out to 60 digits.
  expect(power(0.1660936495956995, 0.7)).toBe(0.28460801059796476);
  expect(power(1.4328361795334503, 3.3640273036435246)).toBe(
    3.3531225171830807,
  );
  expect(power(7.648263807989679, 20)).toBe(469091095294791230);
});

it("is exact where a power is", () => {
  expect(power(0.5, 3)).toBe(0.125);
  expect(power(144 ** 4, 0.25)).toBe(144);
  expect(power(1, 3.6)).toBe(1);
  expect(power(0, 0.8)).toBe(0);
  expect(power(2.5, 0)).toBe(1);
});
