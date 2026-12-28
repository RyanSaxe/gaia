import { describe, expect, it } from "vitest";
import { PORTAL_LEAP, portalLeapAt } from "./ending.ts";

describe("first-person easel portal leap (Clean Leap, zero fade)", () => {
  it("starts at standing eye height with scale 1 and zero forward offset", () => {
    const start = portalLeapAt(0, 2.2);
    expect(start.forward).toBe(0);
    expect(start.lift).toBeCloseTo(0, 6);
    expect(start.easelScale).toBeCloseTo(1, 6);
    expect(start.easelCleared).toBe(false);
    expect(start.isDone).toBe(false);
  });

  it("dips gently into the knees, leaps cleanly over the bottom rail, and clears the wooden frame", () => {
    const dip = portalLeapAt(PORTAL_LEAP.dip * 0.8, 2.2);
    const apex = portalLeapAt(PORTAL_LEAP.dip + PORTAL_LEAP.flight * 0.5, 2.2);
    const landing = portalLeapAt(
      PORTAL_LEAP.dip + PORTAL_LEAP.flight + 0.08,
      2.2,
    );
    const done = portalLeapAt(PORTAL_LEAP.total, 2.2);

    expect(dip.lift).toBeLessThan(0);
    expect(apex.lift).toBeGreaterThan(0.2);
    expect(apex.easelScale).toBeGreaterThan(1.4);
    expect(landing.easelCleared).toBe(true);
    expect(landing.lift).toBeLessThan(0);
    expect(done.isDone).toBe(true);
    expect(done.lift).toBe(0);
    expect(done.forward).toBeCloseTo(PORTAL_LEAP.maxForward, 4);
  });

  it("strictly increases forward travel and easel perspective scale before clearance", () => {
    let prevForward = -1;
    let prevScale = 0;
    for (let t = 0; t <= PORTAL_LEAP.total; t += 0.02) {
      const sample = portalLeapAt(t, 2.5);
      expect(sample.forward).toBeGreaterThanOrEqual(prevForward - 1e-6);
      prevForward = sample.forward;
      if (!sample.easelCleared) {
        expect(sample.easelScale).toBeGreaterThanOrEqual(prevScale - 1e-6);
        prevScale = sample.easelScale;
      }
    }
  });
});
