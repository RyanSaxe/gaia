import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { viewIn } from "./arrive/last/bytes.ts";
import { HOURS, type Remembered, type Standpoint } from "./arrive/last/view.ts";
import { type KeepingOrder, keepLastView } from "./last-view.ts";

const HERE: Standpoint = { x: 3, z: 4, yaw: 1, pitch: 0 };
const SEEN: Remembered = {
  frame: { upright: 0.4, form: 1 },
  width: 1,
  height: 1,
  kinds: Uint8Array.of(0),
  distances: Float32Array.of(1),
  materials: Uint8Array.of(0),
  lights: HOURS.map(() => Uint8Array.of(0, 0, 0)),
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** Somebody who goes where `place` says. Gives the places whose views were kept. */
function kept(
  place: { now: Standpoint | undefined },
  take: KeepingOrder["take"] = async () => SEEN,
  hasKept = true,
): Standpoint[] {
  const places: Standpoint[] = [];
  keepLastView({
    where: () => place.now,
    take,
    keep: (bytes) => places.push(viewIn(bytes).from),
    hasKept,
  });
  return places;
}

it("keeps what somebody sees where they stand still, and only once", async () => {
  const place = { now: HERE };
  const places = kept(place);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(places).toEqual([HERE]);
  place.now = { ...HERE, yaw: 2 };
  await vi.advanceTimersByTimeAsync(60_000);
  expect(places).toEqual([HERE, place.now]);
});

it("sees that somebody stands still who only just comes to rest", async () => {
  const place = { now: HERE };
  const places = kept(place);
  for (let i = 0; i < 250; i++) {
    place.now = { ...HERE, x: HERE.x + 5 - 2 ** -i };
    await vi.advanceTimersByTimeAsync(100);
  }
  expect(places).toHaveLength(1);
  expect(places[0]?.x).toBeCloseTo(HERE.x + 5, 2);
});

it("leaves somebody alone who only pauses on a walk", async () => {
  const place = { now: HERE };
  const take = vi.fn(async () => SEEN);
  kept(place, take);
  for (let x = 0; x < 5; x++) {
    place.now = { ...HERE, x };
    await vi.advanceTimersByTimeAsync(4_000);
  }
  expect(take).not.toHaveBeenCalled();
});

it("keeps nothing while somebody walks, or does something else", async () => {
  const place: { now: Standpoint | undefined } = { now: HERE };
  const places = kept(place);
  for (let x = 0; x < 100; x++) {
    place.now = { ...HERE, x };
    await vi.advanceTimersByTimeAsync(500);
  }
  place.now = undefined;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(places).toEqual([]);
});

it("goes on after a view that could not be taken", async () => {
  const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
  const place = { now: HERE };
  const take = vi.fn(async () => SEEN);
  take.mockRejectedValueOnce(new Error("The world was left."));
  const places = kept(place, take);
  await vi.advanceTimersByTimeAsync(30_000);
  place.now = { ...HERE, x: 9 };
  await vi.advanceTimersByTimeAsync(30_000);
  expect(places).toEqual([place.now]);
  expect(warned).toHaveBeenCalledOnce();
});

it("breaks off when somebody walks on, and begins anew where they stop", async () => {
  const place = { now: HERE };
  const steps = vi.fn();
  const places = kept(place, async (isStill) => {
    for (let step = 0; step < 30; step++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      if (!isStill()) throw new Error("Nobody wants the picture any more.");
      steps();
    }
    return SEEN;
  });
  await vi.advanceTimersByTimeAsync(6_500);
  const before = steps.mock.calls.length;
  expect(before).toBeGreaterThan(0);
  place.now = { ...HERE, x: 9 };
  await vi.advanceTimersByTimeAsync(150);
  expect(steps.mock.calls.length).toBe(before);
  expect(places).toEqual([]);
  await vi.advanceTimersByTimeAsync(30_000);
  expect(places).toEqual([place.now]);
});

it("keeps an initial arrival view immediately when none exists yet, then returns to stillness updates", async () => {
  const place = { now: HERE };
  const places = kept(place, async () => SEEN, false);
  await vi.advanceTimersByTimeAsync(0);
  expect(places).toEqual([HERE]);
  // Subsequent moves still wait for stillness rather than saving on every pause.
  place.now = { ...HERE, yaw: 2 };
  await vi.advanceTimersByTimeAsync(3_000);
  expect(places).toEqual([HERE]);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(places).toEqual([HERE, place.now]);
});

it("retries the initial view after a brief pause if somebody walks away on landing", async () => {
  const place = { now: HERE };
  const places = kept(
    place,
    async (isStill) => {
      await new Promise((resolve) => setTimeout(resolve, 100));
      if (!isStill()) throw new Error("Walked away.");
      return SEEN;
    },
    false,
  );
  place.now = { ...HERE, x: 5 };
  await vi.advanceTimersByTimeAsync(200);
  expect(places).toEqual([]);
  // Stops at the new spot: saved after a brief pause rather than waiting for full stillness.
  await vi.advanceTimersByTimeAsync(2500);
  expect(places).toEqual([place.now]);
});
