import { afterEach, describe, expect, it, vi } from "vitest";
import { Ending, type LeapPose, PORTAL_LEAP, portalLeapAt } from "./ending.ts";

describe("first-person easel portal leap (Clean Leap, zero fade)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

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

  it("tapers vertical lift continuously into t = total without a landing snap", () => {
    const beforeEnd = portalLeapAt(PORTAL_LEAP.total - 0.016, 2.2);
    const justBefore = portalLeapAt(PORTAL_LEAP.total - 0.001, 2.2);
    const atEnd = portalLeapAt(PORTAL_LEAP.total, 2.2);

    expect(Math.abs(beforeEnd.lift - atEnd.lift)).toBeLessThan(0.005);
    expect(Math.abs(justBefore.lift - atEnd.lift)).toBeLessThan(0.001);
    expect(atEnd.lift).toBe(0);
  });

  it("emits onLeap with isDone: true exactly once when a leap completes", () => {
    let finishAside: (() => void) | undefined;
    const fakeAnimation = {
      addEventListener: (event: string, listener: () => void): void => {
        if (event === "finish") finishAside = listener;
      },
      updatePlaybackRate: (): void => {},
      cancel: (): void => {},
    } as unknown as Animation;
    const makeElement = (): HTMLElement =>
      ({
        style: {} as CSSStyleDeclaration,
        getBoundingClientRect: () => ({
          left: 200,
          top: 120,
          width: 880,
          height: 480,
        }),
        animate: () => fakeAnimation,
      }) as unknown as HTMLElement;

    let now = 1000;
    let nextRafId = 1;
    const frames = new Map<number, FrameRequestCallback>();
    vi.stubGlobal("innerWidth", 1280);
    vi.stubGlobal("innerHeight", 720);
    vi.stubGlobal("performance", { now: (): number => now });
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      const id = nextRafId++;
      frames.set(id, cb);
      return id;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => {
      frames.delete(id);
    });

    const poses: LeapPose[] = [];
    let endedCount = 0;
    const ending = new Ending({
      around: [makeElement()],
      canvas: makeElement(),
      isCalm: false,
      isHurried: false,
      onLeap: (pose): void => void poses.push(pose),
      ended: (): void => void endedCount++,
    });

    finishAside?.();
    for (let step = 0; step < 80 && frames.size > 0; step++) {
      now += 16;
      const pending = [...frames.entries()];
      frames.clear();
      for (const [, cb] of pending) cb(now);
    }
    ending.finish();

    const donePoses = poses.filter((pose) => pose.isDone);
    expect(poses.length).toBeGreaterThan(10);
    expect(donePoses).toEqual([
      { forward: PORTAL_LEAP.maxForward, lift: 0, isDone: true },
    ]);
    expect(endedCount).toBe(1);
    expect(ending.isAway).toBe(true);
  });
});
