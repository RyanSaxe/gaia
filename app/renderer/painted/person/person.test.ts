import { describe, expect, it } from "vitest";
import { PORTAL_LEAP } from "../arrive/ending.ts";
import { HeldKeys } from "../easel/held.ts";
import { Person, type PersonGround } from "./person.ts";

/** Level, dry and empty. */
const MEADOW: PersonGround = {
  floor: () => 0,
  water: () => undefined,
  adrift: () => -1,
  beyond: () => -1,
  clear: (x, z) => ({ x, z, lift: 0 }),
  wall: (x, z) => ({ x, z }),
  isWalled: () => false,
  prepare: () => {},
  ready: () => {},
};

const key = (name: string, more: Partial<KeyboardEvent> = {}): KeyboardEvent =>
  ({ key: name, code: name, ...more }) as KeyboardEvent;

function set(isCalm = false): {
  readonly person: Person;
  readonly keys: HeldKeys;
} {
  const keys = new HeldKeys();
  const start = { x: 0, z: 0, yaw: 0, pitch: 0 };
  const person = new Person(MEADOW, start, {
    keys,
    isCalm: (): boolean => isCalm,
  });
  return { person, keys };
}
function goOn(person: Person, seconds: number): void {
  for (let i = 0; i < seconds * 60; i++) person.goOn(1 / 60);
}

describe("a person", () => {
  it("walks where they look, and stops when the key is let go", () => {
    const { person, keys } = set();
    keys.press(key("w"));
    goOn(person, 2);
    keys.release(key("w"));
    goOn(person, 1);
    const [x, , z] = person.eye.at;
    expect(z).toBeLessThan(-5);
    expect(Math.abs(x)).toBeLessThan(0.1);
    goOn(person, 1);
    expect(person.eye.at[2]).toBeCloseTo(z, 1);
  });

  it("stands where they stopped to look at something, until a key is held again", () => {
    const { person, keys } = set();
    keys.press(key("w"));
    goOn(person, 2);
    person.halt();
    keys.forget();
    const { x, z } = person.place;
    goOn(person, 1);
    expect(person.place.x).toBeCloseTo(x, 3);
    expect(person.place.z).toBeCloseTo(z, 3);
    keys.press(key("w"));
    goOn(person, 1);
    expect(person.place.z).toBeLessThan(z - 1);
  });

  it("turns a little with a tap that is over before the next picture", () => {
    const { person, keys } = set();
    keys.press(key("ArrowLeft"));
    keys.release(key("ArrowLeft"));
    goOn(person, 1);
    const { yaw } = person.eye;
    expect(yaw).toBeGreaterThan(0.02);
    goOn(person, 1);
    expect(person.eye.yaw).toBe(yaw);
  });

  it("looks up with Alt and an arrow without walking, and levels the head once they walk on", () => {
    const { person, keys } = set(true);
    keys.press(key("Alt", { altKey: true }));
    keys.press(key("ArrowUp", { altKey: true }));
    goOn(person, 0.6);
    keys.forget();
    goOn(person, 1);
    const up = person.eye.pitch;
    expect(up).toBeGreaterThan(0.2);
    expect(person.eye.at[2]).toBeCloseTo(0, 5);
    goOn(person, 2);
    expect(person.eye.pitch).toBe(up);
    keys.press(key("w"));
    goOn(person, 5);
    expect(Math.abs(person.eye.pitch)).toBeLessThan(0.06);
  });

  it("keeps the look that somebody dragged", () => {
    const { person, keys } = set(true);
    person.hold(true);
    person.drag(-100, -80);
    person.hold(false);
    const { yaw, pitch } = person.eye;
    expect(yaw).toBeGreaterThan(0.3);
    expect(pitch).toBeGreaterThan(0.2);
    keys.press(key("w"));
    goOn(person, 3);
    expect(person.eye).toMatchObject({ yaw, pitch });
  });

  it("walks smoothly with analog steer() input and clears it on halt()", () => {
    const { person } = set();
    person.steer(0.8, 0.25, false);
    goOn(person, 2);
    const [x, , z] = person.eye.at;
    expect(z).toBeLessThan(-4);
    expect(x).toBeGreaterThan(0.5);

    person.halt();
    const afterHalt = person.place;
    goOn(person, 1);
    expect(person.place.x).toBeCloseTo(afterHalt.x, 3);
    expect(person.place.z).toBeCloseTo(afterHalt.z, 3);
  });

  it("makes leapThroughPortal strictly idempotent on repeated isDone: true", () => {
    const { person } = set();
    person.leapThroughPortal({ forward: 0.5, lift: 0.1, isDone: false });
    person.leapThroughPortal({
      forward: PORTAL_LEAP.maxForward,
      lift: 0,
      isDone: true,
    });
    const landed = person.place;
    expect(landed.z).toBeCloseTo(-PORTAL_LEAP.maxForward, 5);

    // A second isDone: true must not spawn a new leap or advance 2× distance.
    person.leapThroughPortal({
      forward: PORTAL_LEAP.maxForward,
      lift: 0,
      isDone: true,
    });
    expect(person.place).toEqual(landed);
    expect(person.isLeaping).toBe(false);
  });

  it("matches person.eye seamlessly across the final leap frame into standing", () => {
    // Sloped terrain with a slight lateral clear push and destination porch lift.
    const porchGround: PersonGround = {
      ...MEADOW,
      floor: (x, z) => 0.15 * x - 0.1 * z,
      clear: (x, z) => ({
        x: x + (z < -1.5 ? 0.06 : 0),
        z,
        lift: z < -1.5 ? 0.22 : 0,
      }),
    };
    const keys = new HeldKeys();
    const person = new Person(
      porchGround,
      { x: 0, z: 0, yaw: 0, pitch: 0.12 },
      { keys, isCalm: (): boolean => false },
    );
    // Advance breathing/sway before the leap starts.
    goOn(person, 0.7);
    person.leapThroughPortal({ forward: 0.4, lift: 0.15, isDone: false });
    // goOn() during an active leap must not drift the walker or eye.
    keys.press(key("w"));
    expect(person.goOn(1 / 60)).toBeUndefined();
    keys.forget();

    person.leapThroughPortal({
      forward: PORTAL_LEAP.maxForward,
      lift: 0,
      isDone: false,
    });
    const beforeDone = person.eye;
    person.leapThroughPortal({
      forward: PORTAL_LEAP.maxForward,
      lift: 0,
      isDone: true,
    });
    const afterDone = person.eye;

    expect(Math.abs(beforeDone.at[0] - afterDone.at[0])).toBeLessThan(1e-6);
    expect(Math.abs(beforeDone.at[1] - afterDone.at[1])).toBeLessThan(1e-6);
    expect(Math.abs(beforeDone.at[2] - afterDone.at[2])).toBeLessThan(1e-6);
    expect(Math.abs(beforeDone.yaw - afterDone.yaw)).toBeLessThan(1e-6);
    expect(Math.abs(beforeDone.pitch - afterDone.pitch)).toBeLessThan(1e-6);
    expect(
      Math.abs((beforeDone.roll ?? 0) - (afterDone.roll ?? 0)),
    ).toBeLessThan(1e-6);
  });
});
