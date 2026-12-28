import { describe, expect, it } from "vitest";
import { type Form, formFor, hangingIn } from "./form.ts";

const WINDOWS = [
  [1440, 900],
  [2400, 900],
  [700, 700],
  [390, 844],
  [300, 900],
] as const;

/** Normalized horizontal coordinates of studio props in each room asset. */
const PROPS: Readonly<
  Record<
    Form,
    {
      readonly tubes: readonly [left: number, right: number];
      readonly lantern: number;
      readonly brushes: readonly [left: number, right: number];
    }
  >
> = {
  wide: { tubes: [0.018, 0.068], lantern: 0.0972, brushes: [0.878, 0.956] },
  even: { tubes: [0.032, 0.102], lantern: 0.1515, brushes: [0.812, 0.93] },
  tall: { tubes: [0.082, 0.142], lantern: 0.1862, brushes: [0.775, 0.865] },
};

const TARGET_VIEWPORTS = [
  [1280, 800],
  [1440, 900],
  [1920, 1080],
  [390, 844],
  [844, 390],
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
  it.each(TARGET_VIEWPORTS)(
    "frames paint tubes, lantern, and brush jar inside %d by %d while staying centered",
    (width, height) => {
      const form = formFor({ width, height });
      const { room } = hangingIn({ width, height }, form, 2);
      const props = PROPS[form];
      const atU = (u: number): number => room.x + u * room.width;

      expect(room.x + room.width / 2).toBeCloseTo(width / 2, 6);
      expect(room.y + room.height / 2).toBeCloseTo(height / 2, 6);
      expect(atU(props.tubes[0])).toBeGreaterThan(0);
      expect(atU(props.tubes[1])).toBeLessThan(width);
      expect(atU(props.lantern)).toBeGreaterThan(0);
      expect(atU(props.lantern)).toBeLessThan(width);
      expect(atU(props.brushes[0])).toBeGreaterThan(0);
      expect(atU(props.brushes[1])).toBeLessThan(width);
    },
  );
  it("keeps portrait phone form and canvas dimensions identical across mobile toolbar height shifts", () => {
    for (const [width, withBarsH, fullH] of [
      [390, 664, 844],
      [393, 655, 844],
      [430, 655, 740],
      [430, 655.4, 740],
    ] as const) {
      expect(formFor({ width, height: withBarsH })).toBe("tall");
      expect(formFor({ width, height: fullH })).toBe("tall");
      const withBars = hangingIn({ width, height: withBarsH }, "tall", 2);
      const fullHeight = hangingIn({ width, height: fullH }, "tall", 2);
      expect(withBars.canvas.width).toBe(fullHeight.canvas.width);
      expect(withBars.canvas.height).toBe(fullHeight.canvas.height);
    }
  });
});
