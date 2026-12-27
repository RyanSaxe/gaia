import { describe, expect, it } from "vitest";
import { PARTS, type Portrait } from "@gaia/draw";
import type { Stand } from "@gaia/pieces";
import { KINDS, MATERIALS } from "../../arrive/seen.ts";
import { STUDY, frameFor, seenFromPortrait } from "./framing.ts";
import { portraitLayout } from "./hung.ts";

const standAt = (overrides: Partial<Stand> = {}): Stand => ({
  at: [10, 2, -8],
  yaw: 0.5,
  scale: 1,
  lean: [0, 0],
  colors: [0, 0, 0],
  ...overrides,
});

describe("code portrait framing", () => {
  it("frames tall homes, landmarks, trees and low rocks/flowers cleanly without near-clipping", () => {
    const home = frameFor(
      {
        kind: "home",
        radius: 5,
        height: 9,
        look: { low: [-4, 0, -4], high: [4, 9, 4] },
      },
      standAt(),
    );
    const landmark = frameFor(
      {
        kind: "landmark",
        radius: 9,
        height: 24,
        look: { low: [-8, 0, -8], high: [8, 24, 8] },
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

    expect(landmark.distance).toBeGreaterThan(home.distance);
    expect(home.distance).toBeGreaterThan(rock.distance);
    // Low items tilt gently downward so the cluster reads clearly; tall items stay level/heroic.
    expect(rock.eye.pitch).toBeLessThan(-0.2);
    expect(landmark.eye.pitch).toBeGreaterThan(rock.eye.pitch);
    // Near plane stays safely positive and shorter than distance to the front edge.
    for (const framed of [home, landmark, rock]) {
      expect(framed.near).toBeGreaterThan(0);
      expect(framed.near).toBeLessThan(framed.distance);
      expect(framed.horizon).toBeGreaterThanOrEqual(0.64);
      expect(framed.horizon).toBeLessThanOrEqual(0.86);
    }
  });

  it("composites a portrait over real hour sky & ground with accurate kinds and materials", () => {
    const width = 20;
    const height = 24;
    const colors = new Uint8Array(8 * 8 * 4);
    const faces = new Uint8Array(8 * 8 * 4);
    const roof = PARTS.indexOf("roof");
    const wall = PARTS.indexOf("wall");
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const at = (y * 8 + x) * 4;
        colors.set(y < 4 ? [190, 92, 68, 255] : [230, 220, 198, 255], at);
        faces[at] = y < 4 ? roof : wall;
      }
    }
    const portrait: Portrait = {
      x: 6,
      y: 8,
      width: 8,
      height: 8,
      colors,
      faces,
    };

    const day = seenFromPortrait(
      portrait,
      { width, height },
      {
        kind: "home",
        hour: 12,
        colors: [0, 0, 0],
        distance: 18,
        horizon: 0.75,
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
        horizon: 0.75,
      },
    );

    // Top row is sky ("air"), bottom row is "ground", subject roof/wall are "house" with red/wall materials.
    expect(KINDS[day.kinds[0] as number]).toBe("air");
    expect(day.distances[0]).toBe(Infinity);
    expect(KINDS[day.kinds[(height - 1) * width + 2] as number]).toBe("ground");
    const roofSpot = 9 * width + 8;
    const wallSpot = 14 * width + 8;
    expect(KINDS[day.kinds[roofSpot] as number]).toBe("house");
    expect(MATERIALS[day.materials[roofSpot] as number]).toBe("red");
    expect(MATERIALS[day.materials[wallSpot] as number]).toBe("wall");
    // Daytime sky is significantly brighter than night sky.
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

  it("keeps code board layout responsive without overlapping or clipping on narrow viewports", () => {
    const wide = { left: 100, top: 60, width: 960, height: 640 };
    const laidWide = portraitLayout(wide, true);
    expect(laidWide.mountBox).toBeDefined();
    expect(laidWide.codeBox.left).toBeGreaterThan(
      (laidWide.mountBox?.left ?? 0) + (laidWide.mountBox?.width ?? 0) - 20,
    );
    expect(laidWide.codeBox.width).toBeGreaterThan(wide.width * 0.74);

    // Narrow viewports omit the side portrait rail so code keeps full width.
    const narrow = { left: 10, top: 20, width: 520, height: 600 };
    const laidNarrow = portraitLayout(narrow, true);
    expect(laidNarrow.mountBox).toBeUndefined();
    expect(laidNarrow.codeBox).toEqual(narrow);

    // Files without a world item also give full width to code.
    expect(portraitLayout(wide, false)).toEqual({ codeBox: wide });
    expect(STUDY.aspect).toBeCloseTo(480 / 576, 5);
  });
});
