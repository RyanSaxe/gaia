import { describe, expect, it } from "vitest";
import { PARTS, type Portrait } from "@gaia/draw";
import type { Stand } from "@gaia/pieces";
import type { Stage, Stroke } from "../../arrive/hand/stroke.ts";
import { KINDS, MATERIALS } from "../../arrive/seen.ts";
import {
  STUDY,
  STUDY_DURATION_S,
  type StagedStroke,
  frameFor,
  isBoxInFront,
  scheduleStudyStrokes,
  seenFromPortrait,
} from "./framing.ts";
import { portraitLayout } from "./hung.ts";

const standAt = (overrides: Partial<Stand> = {}): Stand => ({
  at: [10, 2, -8],
  yaw: 0.5,
  scale: 1,
  lean: [0, 0],
  colors: [0, 0, 0],
  ...overrides,
});

const dummyStroke = (dip = 1): Stroke => ({
  tool: "brush",
  way: [
    [10, 10],
    [40, 20],
  ],
  width: 12,
  from: [0.6, 0.5, 0.4],
  to: [0.65, 0.55, 0.45],
  isFlat: true,
  seed: 1,
  dip,
  on: "house",
  load: 1.2,
  dry: 0.2,
  pick: 0.05,
  body: 0.3,
  wet: 0.15,
});

const hillHeight = (x: number, _z: number): number => 2 + (x - 10) * 0.45;

function paintRect(
  colors: Uint8Array,
  faces: Uint8Array,
  bounds: readonly [x0: number, y0: number, x1: number, y1: number],
  rgba: readonly [number, number, number, number],
  part: number,
): void {
  const [x0, y0, x1, y1] = bounds;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const at = (y * 12 + x) * 4;
      colors.set(rgba, at);
      faces[at] = part;
    }
  }
}

function cottagePortraitWithGround(): Portrait {
  const colors = new Uint8Array(12 * 12 * 4);
  const faces = new Uint8Array(12 * 12 * 4);
  paintRect(
    colors,
    faces,
    [0, 9, 12, 12],
    [110, 140, 80, 255],
    PARTS.indexOf("ground"),
  );
  paintRect(
    colors,
    faces,
    [3, 2, 9, 5],
    [190, 92, 68, 255],
    PARTS.indexOf("roof"),
  );
  paintRect(
    colors,
    faces,
    [3, 5, 9, 9],
    [230, 220, 198, 255],
    PARTS.indexOf("wall"),
  );
  paintRect(
    colors,
    faces,
    [6, 6, 7, 7],
    [52, 74, 96, 255],
    PARTS.indexOf("window"),
  );
  return { x: 6, y: 6, width: 12, height: 12, colors, faces };
}

describe("code portrait framing", () => {
  it("frames tall towers, wide workshops, trees and low rocks cleanly without clipping or back-of-eye errors", () => {
    const home = frameFor(
      {
        kind: "home",
        radius: 5,
        height: 9,
        look: { low: [-4, 0, -4], high: [4, 9, 4] },
      },
      standAt(),
    );
    const tower = frameFor(
      {
        kind: "landmark",
        radius: 5,
        height: 24,
        look: { low: [-4.5, 0, -4.5], high: [4.5, 24, 4.5] },
      },
      standAt(),
    );
    const wideWorkshop = frameFor(
      {
        kind: "working",
        radius: 10,
        height: 6,
        front: Math.PI / 2,
        look: { low: [-3, 0, -9], high: [5, 6, 9] },
      },
      standAt(),
    );
    const rock = frameFor(
      {
        kind: "rock",
        radius: 0.7,
        height: 0.8,
        look: { low: [-0.7, 0, -0.7], high: [0.7, 0.8, 0.7] },
      },
      standAt(),
    );

    expect(tower.distance).toBeGreaterThan(home.distance);
    expect(wideWorkshop.distance).toBeGreaterThan(rock.distance);
    expect(home.distance).toBeGreaterThan(rock.distance);
    // Low items tilt gently downward; tall towers stay poised and level (never pitching upward into slopes).
    expect(rock.eye.pitch).toBeLessThan(-0.2);
    expect(tower.eye.pitch).toBeGreaterThan(rock.eye.pitch);
    expect(tower.eye.pitch).toBeLessThanOrEqual(0);
    for (const framed of [home, tower, wideWorkshop, rock]) {
      expect(framed.near).toBeGreaterThan(0);
      expect(framed.near).toBeLessThan(framed.distance);
      expect(framed.horizon).toBeGreaterThanOrEqual(0.66);
      expect(framed.horizon).toBeLessThanOrEqual(0.86);
    }
  });

  it("steers camera clear of uphill slopes and rejects yards reaching behind the lens", () => {
    // Steep uphill slope toward +x, downhill toward -x.
    const framed = frameFor(
      {
        kind: "home",
        radius: 4.5,
        height: 7,
        look: { low: [-4, -1.5, -3.5], high: [4, 7, 3.5] },
      },
      standAt({ yaw: 0, lean: [0.45, 0] }),
      STUDY.aspect,
      { heightAt: hillHeight },
    );
    // Eye should choose the downhill -THREE_QUARTER azimuth (x < 10) and clear local terrain.
    expect(framed.eye.at[0]).toBeLessThan(10);
    expect(framed.eye.at[1]).toBeGreaterThan(
      hillHeight(framed.eye.at[0], framed.eye.at[2]),
    );

    // A compact yard around stand.at clears the camera; a sprawling yard enclosing the eye does not.
    expect(
      isBoxInFront({ low: [6, 1.5, -12], high: [14, 5, -4] }, framed),
    ).toBe(true);
    expect(
      isBoxInFront(
        {
          low: [framed.eye.at[0] - 4, 0, framed.eye.at[2] - 4],
          high: [framed.eye.at[0] + 4, 6, framed.eye.at[2] + 4],
        },
        framed,
      ),
    ).toBe(false);
  });

  it("composites a portrait over region-matched sky & ground, excluding peripheral ground pixels from subject bounds", () => {
    const width = 24;
    const height = 24;
    const portrait = cottagePortraitWithGround();

    const day = seenFromPortrait(
      portrait,
      { width, height },
      {
        kind: "home",
        hour: 12,
        colors: [0, 0, 0],
        distance: 18,
        horizon: 0.78,
      },
    );
    const night = seenFromPortrait(
      portrait,
      { width, height },
      {
        kind: "home",
        hour: 23,
        colors: [0, 0, 0],
        distance: 18,
        horizon: 0.78,
      },
    );

    expect(KINDS[day.kinds[0] as number]).toBe("air");
    expect(day.distances[0]).toBe(Infinity);
    expect(KINDS[day.kinds[(height - 1) * width + 2] as number]).toBe("ground");
    // Subject should contain house roof, wall, glass window, and white window frame around glass.
    const materials = Array.from(day.materials, (m) => MATERIALS[m]);
    expect(materials).toContain("red");
    expect(materials).toContain("wall");
    expect(materials).toContain("glass");
    expect(materials).toContain("white");

    const daySky =
      (day.colors[0] as number) +
      (day.colors[1] as number) +
      (day.colors[2] as number);
    const nightSky =
      (night.colors[0] as number) +
      (night.colors[1] as number) +
      (night.colors[2] as number);
    expect(daySky).toBeGreaterThan(nightSky * 1.5);
  });

  it("schedules alla-prima strokes smoothly across ~0.80s with strictly monotonic end times", () => {
    const stages: Stage[] = [
      "sketched",
      "covered",
      "closed",
      "painted",
      "refined",
    ];
    const staged: StagedStroke[] = [];
    for (const stage of stages) {
      for (let i = 0; i < 40; i++) {
        staged.push({ stroke: dummyStroke(i), stage });
      }
    }
    const { timed, duration } = scheduleStudyStrokes(staged);
    expect(timed).toHaveLength(staged.length);
    expect(duration).toBeGreaterThanOrEqual(0.6);
    expect(duration).toBeLessThanOrEqual(0.95);
    expect(duration).toBeCloseTo(STUDY_DURATION_S, 1);

    // Every stroke has a real tip-to-tail sweep window and strictly increasing `ends` for `Notes.between`.
    let prevEnd = -1;
    for (const item of timed) {
      expect(item.ends).toBeGreaterThan(item.begins);
      expect(item.ends).toBeGreaterThan(prevEnd);
      prevEnd = item.ends;
    }
    // Sketch strokes begin before refined strokes.
    expect(timed[0]?.begins).toBeLessThan(timed.at(-1)?.begins ?? 0);
  });

  it("keeps code board layout responsive without overlapping or clipping on narrow viewports", () => {
    const wide = { left: 100, top: 60, width: 960, height: 640 };
    const laidWide = portraitLayout(wide, true);
    expect(laidWide.mountBox).toBeDefined();
    expect(laidWide.codeBox.left).toBeGreaterThan(
      (laidWide.mountBox?.left ?? 0) + (laidWide.mountBox?.width ?? 0) - 20,
    );
    expect(laidWide.codeBox.width).toBeGreaterThan(wide.width * 0.72);

    const narrow = { left: 10, top: 20, width: 350, height: 500 };
    const laidNarrow = portraitLayout(narrow, true);
    expect(laidNarrow.mountBox).toBeDefined();
    expect(laidNarrow.codeBox.width).toBe(narrow.width);
    expect(laidNarrow.codeBox.top).toBeGreaterThanOrEqual(
      (laidNarrow.mountBox?.top ?? 0) + (laidNarrow.mountBox?.height ?? 0) - 8,
    );
    expect(laidNarrow.codeBox.height).toBeGreaterThan(narrow.height * 0.6);

    const tiny = { left: 10, top: 20, width: 180, height: 220 };
    expect(portraitLayout(tiny, true)).toEqual({ codeBox: tiny });

    expect(portraitLayout(wide, false)).toEqual({ codeBox: wide });
    expect(STUDY.aspect).toBe(1);
  });
});
