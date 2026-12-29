import {
  type Form,
  type Motion,
  type MovingPart,
  Parts,
  R,
  dock,
  granary,
  landmark,
  marketStall,
  sailboat,
  streetLantern,
  tree,
  watermill,
} from "@gaia/forms";
import { streamOf } from "@gaia/numbers";
import { describe, expect, it } from "vitest";

const SLOW = 60_000;

function movingPartsOf(form: Form): MovingPart[] {
  return form.paints.flatMap((paint) => paint.movingParts);
}

function checkFiniteArray(arr: ArrayLike<number>): void {
  for (let i = 0; i < arr.length; i++) {
    expect(Number.isFinite(arr[i] as number)).toBe(true);
  }
}

function assertBobMotion(motion: Extract<Motion, { kind: "bob" }>): void {
  expect(Number.isFinite(motion.amp)).toBe(true);
  expect(motion.amp).toBeGreaterThan(0);
  if (motion.roll !== undefined) {
    expect(Number.isFinite(motion.roll)).toBe(true);
    expect(motion.roll).toBeGreaterThan(0);
  }
  if (motion.speed !== undefined) {
    expect(Number.isFinite(motion.speed)).toBe(true);
    expect(motion.speed).toBeGreaterThan(0);
  }
}

function assertValidMovingPart(part: MovingPart): void {
  const { motion, wood, built, washes } = part;
  const vertexCount =
    wood.positions.length +
    built.positions.length +
    washes.reduce((sum, w) => sum + w.mesh.positions.length, 0);
  expect(vertexCount).toBeGreaterThan(0);

  checkFiniteArray(wood.positions);
  checkFiniteArray(wood.normals);
  checkFiniteArray(built.positions);
  checkFiniteArray(built.normals);
  for (const wash of washes) {
    checkFiniteArray(wash.mesh.positions);
    checkFiniteArray(wash.mesh.normals);
  }

  checkFiniteArray(motion.pivot);
  expect(motion.pivot).toHaveLength(3);
  if (motion.phase !== undefined) {
    expect(Number.isFinite(motion.phase)).toBe(true);
  }

  if (motion.kind === "bob") {
    assertBobMotion(motion);
    return;
  }

  checkFiniteArray(motion.axis);
  expect(motion.axis).toHaveLength(3);
  expect(Math.hypot(...motion.axis)).toBeCloseTo(1, 5);
  if (motion.kind === "sway") {
    expect(Number.isFinite(motion.amp)).toBe(true);
    expect(motion.amp).toBeGreaterThan(0);
  }
}

function expectBob(part: MovingPart): Extract<Motion, { kind: "bob" }> {
  assertValidMovingPart(part);
  if (part.motion.kind !== "bob") {
    throw new Error(`Expected bob motion, got ${part.motion.kind}`);
  }
  return part.motion;
}

function expectSway(part: MovingPart): Extract<Motion, { kind: "sway" }> {
  assertValidMovingPart(part);
  if (part.motion.kind !== "sway") {
    throw new Error(`Expected sway motion, got ${part.motion.kind}`);
  }
  return part.motion;
}

function assertSailboatParts(form: Form): void {
  const parts = movingPartsOf(form);
  expect(parts).toHaveLength(2);
  const hullMotion = expectBob(parts[0] as MovingPart);
  const buoyMotion = expectBob(parts[1] as MovingPart);

  expect(hullMotion.pivot).toEqual([0, 0.05, -0.35]);
  expect(hullMotion.amp).toBeCloseTo(0.05, 5);
  expect(hullMotion.roll).toBeCloseTo(0.042, 5);
  expect(hullMotion.speed).toBeCloseTo(1.35, 5);

  expect(buoyMotion.pivot[1]).toBeCloseTo(0.02, 5);
  expect(buoyMotion.amp).toBeCloseTo(0.045, 5);
  expect(buoyMotion.roll).toBeCloseTo(0.075, 5);
  expect(buoyMotion.speed).toBeCloseTo(1.75, 5);
  expect(buoyMotion.phase).toBeCloseTo((hullMotion.phase ?? 0) + 1.9, 5);

  const paint = form.paints[0];
  expect(paint?.wood.positions.length).toBeGreaterThan(0);
  expect(paint?.wood.flex?.length).toBeGreaterThan(0);
  expect(paint?.bags.bloom.count).toBeGreaterThan(0);
  const floating = (paint?.placed ?? []).filter(
    (p) =>
      p.id.startsWith("waterfront/sail-weave|") ||
      p.id.startsWith("waterfront/moss-cap|"),
  );
  expect(floating).toHaveLength(0);
}

function assertDockRowboat(form: Form): MovingPart {
  const parts = movingPartsOf(form);
  expect(parts).toHaveLength(1);
  const boat = parts[0] as MovingPart;
  const motion = expectBob(boat);
  expect(motion.pivot[1]).toBeCloseTo(0.04, 5);
  expect(motion.amp).toBeCloseTo(0.04, 5);
  expect(motion.roll).toBeCloseTo(0.038, 5);
  expect(motion.speed).toBeCloseTo(1.55, 5);

  const paint = form.paints[0];
  expect(paint?.built.positions.length).toBeGreaterThan(0);
  expect(paint?.wood.positions.length).toBeGreaterThan(0);
  expect(paint?.bags.bloom.count).toBeGreaterThan(0);
  return boat;
}

describe("Wave B boats & pendulums GPU rigid motion", () => {
  it("sailboat emits 2 bob parts (sloop hull + buoy) with cloth flex intact and zero floating hull marks", () => {
    const fresh = sailboat({ weight: 2, age: 0, seed: 7 }, new Parts());
    const ruined = sailboat({ weight: 2, age: 4, seed: 7 }, new Parts());
    assertSailboatParts(fresh);
    assertSailboatParts(ruined);

    const freshHullFlex = movingPartsOf(fresh)[0]?.wood.flex ?? [];
    expect(Math.min(...freshHullFlex)).toBe(0);
    expect(Math.max(...freshHullFlex)).toBeCloseTo(1, 2);

    const ruinedHull = movingPartsOf(ruined)[0];
    const ruinedHullFlex = ruinedHull?.wood.flex ?? [];
    expect(Math.min(...ruinedHullFlex)).toBe(0);
    expect(Math.max(...ruinedHullFlex)).toBeGreaterThanOrEqual(0.85);
    const ruinedEmissive = (ruinedHull?.wood.rows ?? []).filter(
      (r) => r === R.lamp || r === R.glass || r === R.room,
    );
    expect(ruinedEmissive).toEqual([]);
  });

  it("dock emits 1 bob part for the moored clinker rowboat (including age-4 bilge water) while keeping the pier static", () => {
    const freshBoat = assertDockRowboat(
      dock({ weight: 2, age: 0, seed: 19 }, new Parts()),
    );
    const ruinedBoat = assertDockRowboat(
      dock({ weight: 2, age: 4, seed: 19 }, new Parts()),
    );
    expect(freshBoat.washes).toHaveLength(0);
    expect(ruinedBoat.washes).toHaveLength(1);
    expect(ruinedBoat.washes[0]?.row).toBe(R.water);
  });

  it(
    "tree gifts swing and elder landmark swing emit valid rigid pendulum sway parts",
    () => {
      let oakSwing: MovingPart | undefined;
      for (let i = 0; i < 8 && oakSwing === undefined; i++) {
        const oak = tree(
          {
            species: "oak",
            stance: "spreading",
            foot: "clear",
            weight: 4,
            age: 0,
            rand: streamOf(`swing-oak-${i}`),
          },
          new Parts(),
        );
        oakSwing = movingPartsOf(oak).find((p) => p.motion.kind === "sway");
      }
      expect(oakSwing).toBeDefined();
      const oakMotion = expectSway(oakSwing as MovingPart);
      expect(oakMotion.amp).toBeCloseTo(0.09, 5);
      expect(oakMotion.speed).toBeCloseTo(1.15, 5);
      expect(oakSwing?.wood.positions.length).toBeGreaterThan(0);
      expect(oakSwing?.built.positions.length).toBeGreaterThan(0);

      const elderFresh = landmark(
        {
          form: "tree",
          stone: "honey",
          roof: "slate",
          build: "stout",
          weight: 1,
          age: 0,
          rand: streamOf("elder-swing-fresh"),
        },
        new Parts(),
      );
      const elderSways = movingPartsOf(elderFresh).filter(
        (p) => p.motion.kind === "sway",
      );
      expect(elderSways.length).toBeGreaterThanOrEqual(1);
      for (const part of elderSways) expectSway(part);

      const elderRuined = landmark(
        {
          form: "tree",
          stone: "honey",
          roof: "slate",
          build: "stout",
          weight: 1,
          age: 4,
          rand: streamOf("elder-swing-fresh"),
        },
        new Parts(),
      );
      expect(
        movingPartsOf(elderRuined).filter((p) => p.motion.kind === "sway"),
      ).toHaveLength(0);
    },
    SLOW,
  );

  it("streetLantern hanging sign sways at weight >= 2 and age <= 3, and lies static at age 4", () => {
    const small = streetLantern(
      { weight: 1, age: 0, rand: streamOf("sl-small") },
      new Parts(),
    );
    expect(movingPartsOf(small)).toHaveLength(0);

    const fresh = streetLantern(
      { weight: 2, age: 0, rand: streamOf("sl-sign") },
      new Parts(),
    );
    const weathered = streetLantern(
      { weight: 2, age: 2, rand: streamOf("sl-sign") },
      new Parts(),
    );
    const ruined = streetLantern(
      { weight: 2, age: 4, rand: streamOf("sl-sign") },
      new Parts(),
    );

    for (const form of [fresh, weathered]) {
      const parts = movingPartsOf(form);
      expect(parts).toHaveLength(1);
      const sign = parts[0] as MovingPart;
      const motion = expectSway(sign);
      expect(motion.amp).toBeCloseTo(0.085, 5);
      expect(motion.speed).toBeCloseTo(1.45, 5);
      expect(sign.wood.positions.length).toBeGreaterThan(0);
      expect(sign.built.positions.length).toBeGreaterThan(0);
    }
    expect(movingPartsOf(ruined)).toHaveLength(0);
  });

  it("marketStall hanging merchant sign sways at age <= 2 and disappears at age >= 3", () => {
    const fresh = marketStall(
      { weight: 2, age: 0, rand: streamOf("ms-sign") },
      new Parts(),
    );
    const old = marketStall(
      { weight: 2, age: 3, rand: streamOf("ms-sign") },
      new Parts(),
    );
    const ruined = marketStall(
      { weight: 2, age: 4, rand: streamOf("ms-sign") },
      new Parts(),
    );

    const sways = movingPartsOf(fresh).filter((p) => p.motion.kind === "sway");
    expect(sways).toHaveLength(1);
    const motion = expectSway(sways[0] as MovingPart);
    expect(motion.axis).toEqual([1, 0, 0]);
    expect(motion.amp).toBeCloseTo(0.08, 5);
    expect(motion.speed).toBeCloseTo(1.5, 5);

    expect(
      movingPartsOf(old).filter((p) => p.motion.kind === "sway"),
    ).toHaveLength(0);
    expect(
      movingPartsOf(ruined).filter((p) => p.motion.kind === "sway"),
    ).toHaveLength(0);
  });

  it(
    "granary grain bale and watermill flour sack sway below their pulleys and stop at age 4",
    () => {
      const gran0 = granary(
        { weight: 1, age: 0, rand: streamOf("gran-bale") },
        new Parts(),
      );
      const gran4 = granary(
        { weight: 1, age: 4, rand: streamOf("gran-bale") },
        new Parts(),
      );
      const granSways = movingPartsOf(gran0).filter(
        (p) => p.motion.kind === "sway",
      );
      expect(granSways).toHaveLength(1);
      const baleMotion = expectSway(granSways[0] as MovingPart);
      expect(baleMotion.axis).toEqual([0, 0, 1]);
      expect(baleMotion.amp).toBeCloseTo(0.055, 5);
      expect(baleMotion.speed).toBeCloseTo(0.95, 5);
      expect(baleMotion.pivot[1]).toBeGreaterThan(3);
      expect(
        movingPartsOf(gran4).filter((p) => p.motion.kind === "sway"),
      ).toHaveLength(0);

      const mill0 = watermill(
        { weight: 1, age: 0, rand: streamOf("mill-sack") },
        new Parts(),
      );
      const mill4 = watermill(
        { weight: 1, age: 4, rand: streamOf("mill-sack") },
        new Parts(),
      );
      const millSways = movingPartsOf(mill0).filter(
        (p) => p.motion.kind === "sway",
      );
      expect(millSways).toHaveLength(1);
      const sackMotion = expectSway(millSways[0] as MovingPart);
      expect(sackMotion.axis).toEqual([0, 0, 1]);
      expect(sackMotion.amp).toBeCloseTo(0.055, 5);
      expect(sackMotion.speed).toBeCloseTo(1.0, 5);
      expect(sackMotion.pivot[1]).toBeGreaterThan(4);
      expect(sackMotion.pivot[2]).toBeGreaterThan(2);
      expect(
        movingPartsOf(mill4).filter((p) => p.motion.kind === "sway"),
      ).toHaveLength(0);
    },
    SLOW,
  );
});
