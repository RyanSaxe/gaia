import { describe, expect, it } from "vitest";
import { flushWindow, pacer } from "./pace.ts";

describe("the wait's pace", () => {
  it("never draws anything before it has happened", () => {
    const p = pacer<string>({ everyMs: 100, spreadMs: [1000, 5000] });
    expect(p.due(1000)).toEqual([]);
    p.add(["a"], 2000);
    expect(p.due(1999)).toEqual([]);
    expect(p.due(2000)).toEqual(["a"]);
  });

  it("spreads a burst over the time the device is expected to take", () => {
    const p = pacer<number>({ everyMs: 1000, spreadMs: [12000, 25000] });
    p.expect(2000);
    p.add([1, 2, 3, 4], 0);
    expect(p.due(0)).toEqual([1]);
    expect(p.due(1999)).toEqual([2, 3]);
    expect(p.due(2000)).toEqual([4]);
  });

  it("speeds up to finish what is left once its work is over", () => {
    const p = pacer<number>({ everyMs: 1000, spreadMs: [12000, 25000] });
    p.add([1, 2, 3, 4, 5], 0);
    expect(p.due(0)).toEqual([1]);
    p.flush(100, flushWindow(2000));
    expect(p.due(100 + flushWindow(2000))).toEqual([2, 3, 4, 5]);
    // A flush after long work takes longer than one after short work.
    expect(flushWindow(60000)).toBeGreaterThan(flushWindow(2000));
  });
});
