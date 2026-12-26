import {
  CLOUD_HOURS,
  Clouds,
  type StandingCloud,
  type WindTime,
  bodiesOf,
} from "@gaia/sky";
import { describe, expect, it } from "vitest";

const SECOND = 1 / 3600;
/** A clock that goes on from `hour` as fast as a real one. */
const from = (hour: number, seconds: number): WindTime => ({
  clock: (hour + seconds * SECOND) % 24,
  seconds,
  pace: SECOND,
});
const byBody = (clouds: readonly StandingCloud[]): Map<string, StandingCloud> =>
  new Map(clouds.map((cloud) => [cloud.body.key, cloud]));

/** How much paint a cloud gained or lost between two looks, and how far it moved where it could be seen. */
function changeOf(
  was: StandingCloud | undefined,
  is: StandingCloud | undefined,
): { readonly paint: number; readonly way: number } {
  const [before, now] = [was?.gone ?? 1.06, is?.gone ?? 1.06];
  const isSeen = was && is && Math.max(before, now) <= 0.85;
  const way = isSeen ? Math.abs(Math.sin(is.azimuth - was.azimuth)) : 0;
  return { paint: Math.abs(now - before), way };
}

const plain = (clouds: readonly StandingCloud[]): unknown =>
  clouds.map(({ body, ...rest }) => ({ body: body.key, ...rest }));

describe("the clouds over a walk", () => {
  it("never come, go or jump where somebody could see it, all day and night", () => {
    const clouds = new Clouds(5);
    let before = byBody(clouds.follow(from(10, 0)));
    let [mostPaint, farthest] = [0, 0];
    for (let seconds = 30; seconds <= 24 * 3600; seconds += 30) {
      const now = byBody(clouds.follow(from(10, seconds)));
      for (const key of new Set([...before.keys(), ...now.keys()])) {
        const [was, is] = [before.get(key), now.get(key)];
        const { paint, way } = changeOf(was, is);
        mostPaint = Math.max(mostPaint, paint);
        farthest = Math.max(farthest, way);
      }
      before = now;
    }
    expect(mostPaint).toBeLessThan(0.25);
    expect(farthest).toBeLessThan(0.06);
  });

  it("change as slowly as ever when the clock is set by hand", () => {
    const clouds = new Clouds(8);
    const day = byBody(clouds.follow(from(13, 0)));
    const evening = byBody(clouds.follow(from(19, 1)));
    for (const [key, { gone }] of day) {
      expect((evening.get(key)?.gone ?? 1.05) - gone).toBeLessThan(0.02);
    }
  });

  it("follow a clock that goes on by itself like one that is told anew", () => {
    const [walked, told] = [new Clouds(8), new Clouds(8)];
    let now = from(13, 0);
    const living: WindTime = {
      get clock(): number {
        return now.clock;
      },
      get seconds(): number {
        return now.seconds;
      },
      get pace(): number {
        return now.pace;
      },
    };
    for (const next of [from(13, 0), from(19, 60), from(19, 600)]) {
      now = next;
      expect(plain(walked.follow(living))).toEqual(plain(told.follow(next)));
      expect(plain(walked.at(living))).toEqual(plain(told.at(next)));
    }
  });

  it("stay as they are when a picture of another hour is made", () => {
    const [walked, alone] = [new Clouds(8), new Clouds(8)];
    for (let seconds = 0; seconds < 600; seconds += 60) {
      walked.at({ clock: 3, seconds: 9000, pace: 0 });
      expect(plain(walked.follow(from(16, seconds)))).toEqual(
        plain(alone.follow(from(16, seconds))),
      );
    }
  });
});

describe("the clouds of a picture", () => {
  it("are always among the bodies that were painted", () => {
    const painted = new Set(bodiesOf(12).map((body) => body.key));
    const clouds = new Clouds(12);
    for (let hour = 0; hour < 24; hour++) {
      for (const { body } of clouds.at(from(hour, hour * 977))) {
        expect(painted.has(body.key)).toBe(true);
      }
    }
  });

  it("never leave the sky empty by day or in the evening", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const clouds = new Clouds(seed);
      for (const hour of CLOUD_HOURS) {
        const large = clouds
          .at(from(hour, 0))
          .filter(({ gone, wide }) => gone < 0.5 && wide > 0.15);
        expect(large.length).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
