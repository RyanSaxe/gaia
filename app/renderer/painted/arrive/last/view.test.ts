import { describe, expect, it } from "vitest";
import type { Seen } from "../seen.ts";
import { bytesOf, viewIn } from "./bytes.ts";
import { type Frame, HOURS, type LastView, seenAt } from "./view.ts";

const [WIDTH, HEIGHT] = [32, 18];
const FRAME: Frame = { upright: 0.4, form: WIDTH / HEIGHT };
/** Red grows from left to right, green is the hour, and the upper half is sky. */
function look(hour: number): Seen {
  const count = WIDTH * HEIGHT;
  const isSky = (i: number): boolean => i < count / 2;
  const list = Array.from({ length: count }, (_, i) => i);
  return {
    width: WIDTH,
    height: HEIGHT,
    colors: Float32Array.from(
      list.flatMap((i) => [(i % WIDTH) / WIDTH, hour / 24, 0.5]),
    ),
    kinds: Uint8Array.from(list, (i) => (isSky(i) ? 0 : 4)),
    distances: Float32Array.from(list, (i) => (isSky(i) ? Infinity : 20)),
    materials: Uint8Array.from(list, (i) => i % 8),
  };
}
const VIEW: LastView = {
  from: { x: 12.5, z: -3.25, yaw: 1, pitch: 0.1 },
  frame: FRAME,
  looks: HOURS.map(look),
};
const at = (seen: Seen | undefined, k: number): number =>
  seen?.colors[k] as number;

describe("the last view of a world", () => {
  it("comes back from its file as it was", () => {
    const { from, frame, looks } = viewIn(bytesOf(VIEW));
    expect({ from, frame }).toEqual({ from: VIEW.from, frame: FRAME });
    expect(looks.map(({ distances }) => distances)).toEqual(
      VIEW.looks.map(({ distances }) => distances),
    );
    for (const [i, { colors, kinds, materials }] of looks.entries()) {
      const was = VIEW.looks[i] as Seen;
      expect([kinds, materials]).toEqual([was.kinds, was.materials]);
      const off = colors.map((v, k) => Math.abs(v - at(was, k)));
      expect(Math.max(...off)).toBeLessThan(0.003);
    }
  });
  it("is not read from a file that was cut off", () => {
    expect(() => viewIn(bytesOf(VIEW).slice(0, -5))).toThrow("no view");
  });
  it("shows the light of now, also between two that were kept", () => {
    const [dawn, morning] = [6.7, 8];
    expect(at(seenAt(VIEW, dawn, FRAME), 1) * 24).toBeCloseTo(dawn);
    expect(at(seenAt(VIEW, 7.35, FRAME), 1) * 24).toBeCloseTo(
      (dawn + morning) / 2,
    );
  });
  it("has one light all night long", () => {
    const [night = 0] = HOURS;
    for (const hour of [0, 3, 22, 23.9]) {
      expect(at(seenAt(VIEW, hour, FRAME), 1) * 24).toBeCloseTo(night);
    }
  });
  it("shows less of it in a window that has become slimmer", () => {
    const slim = seenAt(VIEW, 12, { ...FRAME, form: FRAME.form / 2 }) as Seen;
    expect(slim.width / slim.height).toBeCloseTo(FRAME.form / 2, 1);
    expect(at(slim, 0)).toBeCloseTo(0.25, 1);
    expect(at(slim, (slim.width - 1) * 3)).toBeCloseTo(0.75, 1);
  });
  it("is no use in a window that needs far more than was kept", () => {
    expect(seenAt(VIEW, 12, { ...FRAME, form: FRAME.form * 2 })).toBe(
      undefined,
    );
  });
});
