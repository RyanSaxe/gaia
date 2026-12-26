import { describe, expect, it } from "vitest";
import { type Form, formFor, hangingIn } from "./form.ts";

const WINDOWS = [
  [1440, 900],
  [2400, 900],
  [700, 700],
  [390, 844],
  [300, 900],
] as const;

describe("a canvas in its room", () => {
  it.each(WINDOWS)("hangs whole in a window of %d by %d", (width, height) => {
    const { canvas } = hangingIn(
      { width, height },
      formFor({ width, height }),
      2,
    );
    expect(canvas.x).toBeGreaterThan(0);
    expect(canvas.y).toBeGreaterThan(0);
    expect(canvas.x + canvas.width).toBeLessThan(width);
    expect(canvas.y + canvas.height).toBeLessThan(height);
  });
  it.each(["wide", "even", "tall"] satisfies Form[])(
    "keeps its form in every window: %s",
    (form) => {
      const forms = WINDOWS.map(([width, height]) => {
        const { canvas } = hangingIn({ width, height }, form, 2);
        return canvas.width / canvas.height;
      });
      expect(Math.max(...forms) / Math.min(...forms)).toBeLessThan(1.01);
    },
  );
  it("begins and ends at whole pixels of the screen", () => {
    const { canvas } = hangingIn({ width: 1111, height: 777 }, "wide", 1.5);
    for (const v of [canvas.x, canvas.y, canvas.width, canvas.height]) {
      expect((v * 1.5) % 1).toBeCloseTo(0, 6);
    }
  });
});
