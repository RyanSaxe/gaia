import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { viewIn } from "./arrive/last/bytes.ts";
import { HOURS, type LastView, type Standpoint } from "./arrive/last/view.ts";
import { keepLastView } from "./last-view.ts";

const HERE: Standpoint = { x: 3, z: 4, yaw: 1, pitch: 0 };
const look = {
  width: 1,
  height: 1,
  colors: Float32Array.of(0, 0, 0),
  kinds: Uint8Array.of(0),
  distances: Float32Array.of(1),
};
const SEEN: Omit<LastView, "from"> = {
  frame: { upright: 0.4, form: 1 },
  looks: HOURS.map(() => look),
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** Somebody who goes where `place` says. Gives the places whose views were kept. */
function kept(
  place: { now: Standpoint | undefined },
  take = async (): Promise<typeof SEEN> => SEEN,
): Standpoint[] {
  const places: Standpoint[] = [];
  keepLastView({
    where: () => place.now,
    take,
    keep: (bytes) => places.push(viewIn(bytes).from),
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

it("sees soon that somebody stands still who only just comes to rest", async () => {
  const place = { now: HERE };
  const places = kept(place);
  for (let i = 0; i < 40; i++) {
    place.now = { ...HERE, x: HERE.x + 5 - 2 ** -i };
    await vi.advanceTimersByTimeAsync(100);
  }
  expect(places).toHaveLength(1);
  expect(places[0]?.x).toBeCloseTo(HERE.x + 5, 2);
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
  await vi.advanceTimersByTimeAsync(10_000);
  place.now = { ...HERE, x: 9 };
  await vi.advanceTimersByTimeAsync(10_000);
  expect(places).toEqual([place.now]);
  expect(warned).toHaveBeenCalledOnce();
});
