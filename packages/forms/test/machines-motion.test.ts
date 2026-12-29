import {
  type Age,
  type Form,
  type Motion,
  type MovingPart,
  Parts,
  R,
  TRADITIONS,
  bellTower,
  home,
  landmark,
  lighthouse,
  observatory,
  planHome,
  plotWindmill,
  watermill,
  waterwheel,
} from "@gaia/forms";
import { streamOf } from "@gaia/numbers";
import { describe, expect, it } from "vitest";

/** Monument and home builders synthesize full geometry and foliage. */
const SLOW = 120_000;

function movingPartsOf(form: Form): readonly MovingPart[] {
  return form.paints.flatMap((paint) => paint.movingParts);
}

function assertFiniteVec3(v: readonly [number, number, number]): void {
  expect(Number.isFinite(v[0])).toBe(true);
  expect(Number.isFinite(v[1])).toBe(true);
  expect(Number.isFinite(v[2])).toBe(true);
}

function assertUnitVec3(v: readonly [number, number, number]): void {
  assertFiniteVec3(v);
  expect(Math.hypot(v[0], v[1], v[2])).toBeCloseTo(1, 5);
}

function assertValidMovingPart(part: MovingPart): void {
  const { motion, wood, built, washes } = part;
  assertFiniteVec3(motion.pivot);
  if (motion.phase !== undefined) {
    expect(Number.isFinite(motion.phase)).toBe(true);
  }
  if (motion.kind === "spin") {
    assertUnitVec3(motion.axis);
    expect(Number.isFinite(motion.speed)).toBe(true);
    expect(Math.abs(motion.speed)).toBeGreaterThan(0);
  } else if (motion.kind === "sway") {
    assertUnitVec3(motion.axis);
    expect(Number.isFinite(motion.amp)).toBe(true);
    expect(motion.amp).toBeGreaterThan(0);
    if (motion.speed !== undefined) {
      expect(Number.isFinite(motion.speed)).toBe(true);
      expect(motion.speed).toBeGreaterThan(0);
    }
  } else {
    expect(Number.isFinite(motion.amp)).toBe(true);
  }
  const verts =
    wood.positions.length +
    built.positions.length +
    washes.reduce((sum, w) => sum + w.mesh.positions.length, 0);
  expect(verts).toBeGreaterThan(0);
  for (const arr of [
    wood.positions,
    wood.normals,
    built.positions,
    built.normals,
  ]) {
    for (let i = 0; i < arr.length; i++) {
      expect(Number.isFinite(arr[i] as number)).toBe(true);
    }
  }
}

type SpinMotion = Extract<Motion, { readonly kind: "spin" }>;
type SwayMotion = Extract<Motion, { readonly kind: "sway" }>;

function soleSpinOf(form: Form): {
  readonly part: MovingPart;
  readonly motion: SpinMotion;
} {
  const parts = movingPartsOf(form);
  expect(parts).toHaveLength(1);
  const part = parts[0] as MovingPart;
  assertValidMovingPart(part);
  expect(part.motion.kind).toBe("spin");
  return { part, motion: part.motion as SpinMotion };
}

describe("Wave B machine rigid GPU motion", () => {
  it(
    "spins plot windmill sails with cloth flex, slows with age, and stops at age 4",
    () => {
      const parts = new Parts();
      const thriving = plotWindmill(
        { weight: 2, age: 0, rand: streamOf("motion-plot-mill") },
        parts,
      );
      const worn = plotWindmill(
        { weight: 2, age: 2, rand: streamOf("motion-plot-mill") },
        parts,
      );
      const failing = plotWindmill(
        { weight: 2, age: 3, rand: streamOf("motion-plot-mill") },
        parts,
      );
      const ruined = plotWindmill(
        { weight: 2, age: 4, rand: streamOf("motion-plot-mill") },
        parts,
      );

      const { part: rotor, motion: spin } = soleSpinOf(thriving);
      expect(spin.axis[2]).toBeCloseTo(1, 5);
      expect(spin.pivot[1]).toBeGreaterThan(3);
      expect(spin.pivot[2]).toBeGreaterThan(1);
      expect(spin.speed).toBeGreaterThanOrEqual(0.35);
      expect(spin.speed).toBeLessThanOrEqual(0.55);
      // Spinning sail cloth keeps its wind billowing flex weights.
      expect(rotor.built.flex).toBeDefined();
      expect(Math.max(...(rotor.built.flex ?? [0]))).toBeGreaterThan(0.2);

      // Worn (age 2) and failing (age 3) sails slow down compared to thriving.
      const wornSpin = soleSpinOf(worn).motion;
      const failSpin = soleSpinOf(failing).motion;
      expect(wornSpin.speed).toBeLessThan(spin.speed);
      expect(wornSpin.speed).toBeGreaterThanOrEqual(0.18);
      expect(wornSpin.speed).toBeLessThanOrEqual(0.28);
      expect(failSpin.speed).toBeGreaterThanOrEqual(0.18);
      expect(failSpin.speed).toBeLessThanOrEqual(0.28);

      // Ruined (age 4) stops spinning completely.
      expect(movingPartsOf(ruined)).toHaveLength(0);
    },
    SLOW,
  );

  it(
    "spins landmark mill sails when standing and leaves fallen age-4 sails static",
    () => {
      const parts = new Parts();
      const base = {
        form: "mill",
        stone: "honey",
        roof: "tile",
        build: "slender",
        weight: 1,
      } as const;
      const thriving = landmark(
        { ...base, age: 0, rand: streamOf("motion-landmark-mill") },
        parts,
      );
      const worn = landmark(
        { ...base, age: 2, rand: streamOf("motion-landmark-mill") },
        parts,
      );
      const ruined = landmark(
        { ...base, age: 4, rand: streamOf("motion-landmark-mill") },
        parts,
      );

      const parts0 = movingPartsOf(thriving);
      expect(parts0).toHaveLength(1);
      const rotor = parts0[0] as MovingPart;
      assertValidMovingPart(rotor);
      expect(rotor.motion.kind).toBe("spin");
      const spin0 = rotor.motion as SpinMotion;
      expect(spin0.axis).toEqual([0, 0, 1]);
      expect(spin0.speed).toBeGreaterThanOrEqual(0.35);
      expect(spin0.speed).toBeLessThanOrEqual(0.55);
      expect(Math.max(...(rotor.built.flex ?? [0]))).toBeGreaterThan(0.2);

      const spin2 = movingPartsOf(worn)[0]?.motion as SpinMotion | undefined;
      expect(spin2?.kind).toBe("spin");
      expect(spin2?.speed).toBeLessThan(spin0.speed);
      expect(spin2?.speed).toBeGreaterThanOrEqual(0.18);
      expect(spin2?.speed).toBeLessThanOrEqual(0.28);

      expect(movingPartsOf(ruined)).toHaveLength(0);
    },
    SLOW,
  );

  it(
    "spins flowing waterwheels in the physically correct flow direction and stops at age >= 3",
    () => {
      const parts = new Parts();
      const over0 = waterwheel(
        { age: 0, seed: 11, style: "overshot", radius: 1.65 },
        parts,
      );
      const over2 = waterwheel(
        { age: 2, seed: 11, style: "overshot", radius: 1.65 },
        parts,
      );
      const under0 = waterwheel(
        { age: 0, seed: 11, style: "undershot", radius: 1.65 },
        parts,
      );
      const dry3 = waterwheel({ age: 3, seed: 11, style: "overshot" }, parts);
      const ruined4 = waterwheel(
        { age: 4, seed: 11, style: "overshot" },
        parts,
      );

      const overPart = movingPartsOf(over0)[0] as MovingPart;
      assertValidMovingPart(overPart);
      expect(overPart.motion.kind).toBe("spin");
      const overSpin = overPart.motion as SpinMotion;
      // Overshot turns around +X so the top moves toward +Z with falling launder water.
      expect(overSpin.axis[0]).toBeGreaterThan(0.99);
      expect(overSpin.pivot[0]).toBeCloseTo(0, 5);
      expect(overSpin.pivot[1]).toBeCloseTo(1.65 * 0.96 + 0.18, 5);
      expect(overSpin.pivot[2]).toBeCloseTo(0, 5);
      expect(overSpin.speed).toBeGreaterThan(0.5);

      const underPart = movingPartsOf(under0)[0] as MovingPart;
      assertValidMovingPart(underPart);
      const underSpin = underPart.motion as SpinMotion;
      // Undershot turns around -X so the bottom paddles move toward +Z with brook flow.
      expect(underSpin.axis[0]).toBeLessThan(-0.99);
      expect(underSpin.speed).toBeGreaterThan(0.5);

      // Tired wheel (age 2) still turns, slower than age 0, with zero static moss floating on rim paddles.
      const over2Part = movingPartsOf(over2)[0] as MovingPart;
      assertValidMovingPart(over2Part);
      const over2Spin = over2Part.motion as SpinMotion;
      expect(over2Spin.speed).toBeLessThan(overSpin.speed);
      const highMoss = (over2.paints[0]?.placed ?? []).filter(
        (u) => u.id.startsWith("parts/wheel-moss") && u.p[1] > 0.7,
      );
      expect(highMoss).toHaveLength(0);

      // Dry/ruined wheels (age >= 3) stop spinning.
      expect(movingPartsOf(dry3)).toHaveLength(0);
      expect(movingPartsOf(ruined4)).toHaveLength(0);

      // Mounting inside a watermill transforms the wheel pivot off-center onto the mill flank.
      const mill0 = watermill(
        { weight: 2, age: 0, rand: streamOf("motion-watermill") },
        parts,
      );
      const mill4 = watermill(
        { weight: 2, age: 4, rand: streamOf("motion-watermill") },
        parts,
      );
      const millSpins = movingPartsOf(mill0).filter(
        (p) => p.motion.kind === "spin",
      );
      expect(millSpins.length).toBeGreaterThanOrEqual(1);
      for (const p of millSpins) assertValidMovingPart(p);
      expect(Math.abs(millSpins[0]?.motion.pivot[0] ?? 0)).toBeGreaterThan(1.5);
      expect(
        movingPartsOf(mill4).filter((p) => p.motion.kind === "spin"),
      ).toHaveLength(0);
    },
    SLOW,
  );

  it(
    "spins lighthouse Fresnel prism beacon at age 0..3 and extinguishes it at age 4",
    () => {
      const parts = new Parts();
      for (const age of [0, 3] as const satisfies readonly Age[]) {
        const form = lighthouse(
          { weight: 1, age, rand: streamOf("motion-lighthouse") },
          parts,
        );
        const moving = movingPartsOf(form);
        expect(moving).toHaveLength(1);
        const beacon = moving[0] as MovingPart;
        assertValidMovingPart(beacon);
        expect(beacon.motion.kind).toBe("spin");
        const spin = beacon.motion as SpinMotion;
        expect(spin.axis).toEqual([0, 1, 0]);
        expect(spin.pivot[0]).toBeCloseTo(0, 5);
        expect(spin.pivot[2]).toBeCloseTo(0, 5);
        expect(spin.pivot[1]).toBeGreaterThan(8);
        expect(spin.speed).toBeCloseTo(0.75, 5);
        expect(beacon.wood.rows).toContain(R.lamp);
      }
      const ruined = lighthouse(
        { weight: 1, age: 4, rand: streamOf("motion-lighthouse") },
        parts,
      );
      expect(movingPartsOf(ruined)).toHaveLength(0);
    },
    SLOW,
  );

  it(
    "animates bell tower clock hands (12:1 ratio), bronze bell sway, and spire weathervane, stopping at age 4",
    () => {
      const parts = new Parts();
      const small = bellTower(
        { weight: 1, age: 0, rand: streamOf("motion-bell-tower") },
        parts,
      );
      const grand = bellTower(
        { weight: 3, age: 0, rand: streamOf("motion-bell-tower") },
        parts,
      );
      const ruined = bellTower(
        { weight: 1, age: 4, rand: streamOf("motion-bell-tower") },
        parts,
      );

      // Weight 1 has 1 clock face (hour + minute spin), 1 bronze bell sway, 1 spire vane sway.
      const smallParts = movingPartsOf(small);
      expect(smallParts).toHaveLength(4);
      for (const p of smallParts) assertValidMovingPart(p);

      const spins = smallParts
        .filter((p) => p.motion.kind === "spin")
        .map((p) => p.motion as SpinMotion)
        .toSorted((a, b) => a.speed - b.speed);
      expect(spins).toHaveLength(2);
      const [hourSpin, minSpin] = spins as [SpinMotion, SpinMotion];
      expect(minSpin.speed).toBeCloseTo(0.105, 5);
      expect(hourSpin.speed).toBeCloseTo(0.105 / 12, 6);
      expect(minSpin.speed / hourSpin.speed).toBeCloseTo(12, 5);
      // Front dial (+Z) turns clockwise about inward normal [0, 0, -1].
      expect(minSpin.axis[2]).toBeCloseTo(-1, 5);
      expect(hourSpin.axis[2]).toBeCloseTo(-1, 5);

      const sways = smallParts
        .filter((p) => p.motion.kind === "sway")
        .map((p) => p.motion as SwayMotion);
      expect(sways).toHaveLength(2);
      const bellSway = sways.find((m) => Math.abs(m.axis[0]) > 0.99);
      const vaneSway = sways.find((m) => Math.abs(m.axis[1]) > 0.99);
      expect(bellSway).toBeDefined();
      expect(bellSway?.amp).toBeCloseTo(0.08, 5);
      expect(bellSway?.speed).toBeCloseTo(1.1, 5);
      expect(vaneSway).toBeDefined();
      expect(vaneSway?.amp).toBeCloseTo(0.22, 5);
      expect(vaneSway?.speed).toBeCloseTo(0.65, 5);

      // Weight 3 has 2 opposite clock faces (4 spinning hands) + bell + spire vane = 6 moving parts.
      const grandParts = movingPartsOf(grand);
      expect(grandParts).toHaveLength(6);
      for (const p of grandParts) assertValidMovingPart(p);

      // Ruined (age 4) stops all hands, bell, and spire weathervane.
      expect(movingPartsOf(ruined)).toHaveLength(0);
    },
    SLOW,
  );

  it(
    "sways observatory celestial weathervane and home turret weathervane around vertical axis, stopping in ruin",
    () => {
      const parts = new Parts();
      const obs0 = observatory(
        {
          weight: 2,
          age: 0,
          rand: streamOf("motion-observatory"),
          crownStyle: "copper-split-dome",
        },
        parts,
      );
      const obs4 = observatory(
        {
          weight: 2,
          age: 4,
          rand: streamOf("motion-observatory"),
          crownStyle: "copper-split-dome",
        },
        parts,
      );
      const obsParts = movingPartsOf(obs0);
      expect(obsParts).toHaveLength(1);
      const obsVane = obsParts[0] as MovingPart;
      assertValidMovingPart(obsVane);
      expect(obsVane.motion.kind).toBe("sway");
      const obsSway = obsVane.motion as SwayMotion;
      expect(obsSway.axis).toEqual([0, 1, 0]);
      expect(obsSway.amp).toBeCloseTo(0.24, 5);
      expect(obsSway.speed).toBeCloseTo(0.7, 5);
      expect(movingPartsOf(obs4)).toHaveLength(0);

      // Find a deterministic slate home plan with a round turret drum so drum.ts builds its weathervane.
      let turretSeed = "";
      for (let i = 0; i < 40; i++) {
        const candidate = `motion-home-turret-${i}`;
        const plan = planHome(
          streamOf(candidate).fork("plan"),
          3,
          "climbed",
          TRADITIONS.slate,
        );
        if (plan.volumes.some((v) => v.round)) {
          turretSeed = candidate;
          break;
        }
      }
      expect(turretSeed).not.toBe("");

      const home0 = home(
        {
          tradition: "slate",
          growth: "climbed",
          climber: "ivy",
          weight: 3,
          age: 0,
          rand: streamOf(turretSeed),
        },
        parts,
      );
      const home4 = home(
        {
          tradition: "slate",
          growth: "climbed",
          climber: "ivy",
          weight: 3,
          age: 4,
          rand: streamOf(turretSeed),
        },
        parts,
      );
      const homeVanes = movingPartsOf(home0);
      expect(homeVanes.length).toBeGreaterThanOrEqual(1);
      for (const vane of homeVanes) {
        assertValidMovingPart(vane);
        expect(vane.motion.kind).toBe("sway");
        const sway = vane.motion as SwayMotion;
        expect(sway.axis).toEqual([0, 1, 0]);
        expect(sway.amp).toBeCloseTo(0.24, 5);
        expect(sway.speed).toBeCloseTo(0.7, 5);
      }
      expect(movingPartsOf(home4)).toHaveLength(0);
    },
    SLOW,
  );
});
