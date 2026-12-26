import { expect, it } from "vitest";
import { Solids } from "./solids.ts";

/** A body as it walks: it reaches a third of a meter and steps over low things. */
const BODY = { feet: 0, reach: 0.35, step: 0.55 };

it("a long wall stops whoever comes to its far end, and nobody past it", () => {
  const solids = new Solids();
  const wall = { at: [0, 1, 0], half: [10, 1, 0.2], turn: 0 } as const;
  const [x, z] = [40, -7];
  solids.add([wall], { at: [x, 0, z], yaw: 0, scale: 1.5, lean: [0, 0] });
  for (const end of [-14.8, 14.8]) {
    const at = solids.clear(x + end, z + 0.4, BODY);
    expect(at.z - z).toBeGreaterThan(0.64);
  }
  const past = { x: x + 15.6, z };
  expect(solids.clear(past.x, past.z, BODY)).toMatchObject(past);
});

it("whoever steps on a low thing stands on its top", () => {
  const solids = new Solids();
  const step = { at: [0, 0.2, 0], half: [1, 0.2, 1], turn: 0 } as const;
  solids.add([step], { at: [3, 0, 3], yaw: 0.4, scale: 1, lean: [0, 0] });
  expect(solids.clear(3.4, 3.2, BODY).top).toBeCloseTo(0.4);
});
