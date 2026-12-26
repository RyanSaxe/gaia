import { describe, expect, it } from "vitest";
import type { Seen } from "../seen.ts";
import { bytesOf, viewIn } from "./bytes.ts";
import { type Frame, HOURS, type LastView, seenAt } from "./view.ts";

const [WIDTH, HEIGHT] = [32, 18];
const COUNT = WIDTH * HEIGHT;
const FRAME: Frame = { upright: 0.4, form: WIDTH / HEIGHT };
const SPOTS = Array.from({ length: COUNT }, (_, i) => i);
const isSky = (i: number): boolean => i < COUNT / 2;
/** Red grows from left to right, green is ten times the hour, and the upper half is sky. */
const VIEW: LastView = {
  from: { x: 12.5, z: -3.25, yaw: 1, pitch: 0.1 },
  frame: FRAME,
  width: WIDTH,
  height: HEIGHT,
  kinds: Uint8Array.from(SPOTS, (i) => (isSky(i) ? 0 : 4)),
  distances: Float32Array.from(SPOTS, (i) => (isSky(i) ? Infinity : 20)),
  materials: Uint8Array.from(SPOTS, (i) => i % 8),
  lights: HOURS.map((hour) =>
    Uint8Array.from(SPOTS.flatMap((i) => [8 * (i % WIDTH), 10 * hour, 128])),
  ),
};
const redAt = (seen: Seen, x: number): number =>
  ((seen.colors[x * 3] as number) * 255) / 8;
const hourOf = (seen: Seen | undefined): number =>
  ((seen?.colors[1] as number) * 255) / 10;

describe("the last view of a world", () => {
  it("comes back from its file as it was", () => {
    expect(viewIn(bytesOf(VIEW))).toEqual(VIEW);
  });
  it("is not read from a file that was cut off", () => {
    expect(() => viewIn(bytesOf(VIEW).slice(0, -5))).toThrow("no view");
  });
  it("shows the light of now, also between two that were kept", () => {
    const [dawn, morning] = [6.7, 8];
    expect(hourOf(seenAt(VIEW, dawn, FRAME))).toBeCloseTo(dawn);
    const between = hourOf(seenAt(VIEW, (dawn + morning) / 2, FRAME));
    expect(between).toBeCloseTo((dawn + morning) / 2);
  });
  it("has one light all night long", () => {
    const [night = 0] = HOURS;
    for (const hour of [0, 3, 22, 23.9]) {
      expect(hourOf(seenAt(VIEW, hour, FRAME))).toBeCloseTo(night);
    }
  });
  it("shows less of it in a window that has become slimmer", () => {
    const slim = seenAt(VIEW, 12, { ...FRAME, form: FRAME.form / 2 }) as Seen;
    expect(slim.width / slim.height).toBeCloseTo(FRAME.form / 2, 1);
    expect(redAt(slim, 0)).toBeCloseTo(WIDTH / 4, -1);
    expect(redAt(slim, slim.width - 1)).toBeCloseTo((WIDTH * 3) / 4, -1);
  });
  it("is no use in a window that needs far more than was kept", () => {
    expect(seenAt(VIEW, 12, { ...FRAME, form: FRAME.form * 2 })).toBe(
      undefined,
    );
  });
});
