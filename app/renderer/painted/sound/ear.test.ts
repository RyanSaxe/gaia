import { UNDERFOOT } from "@gaia/land";
import { clamp, drawsFrom, fbm, totalOf } from "@gaia/numbers";
import { describe, expect, it } from "vitest";
import { type Sheet, WIDE } from "../../../builder/earshot.ts";
import { Birds, type Song } from "./birds.ts";
import { type Beginning, Tunes } from "./tune.ts";
import { Crowns } from "./leaves.ts";
import { Ear, type Instrument } from "./ear.ts";
import { Flows } from "./waters.ts";
import { Gates } from "./gates.ts";
import { GUSTS, WIND, gustAt } from "./gust.ts";
import type { Walks } from "./moment.ts";
import type { Places } from "./places.ts";
import { CUTS, RECORDED } from "./recordings.ts";
import { type Heard, hear } from "./space.ts";
import { type Footfall, Footfalls } from "./steps.ts";
import type { Dip, SplashCuts } from "./swim.ts";

const HALF = 40;
function sheet(step: number, ask: (x: number, z: number) => number): Sheet {
  const side = (2 * HALF) / step + 1;
  const data = Uint8Array.from({ length: side * side }, (_, k) =>
    ask((k % side) * step - HALF, Math.floor(k / side) * step - HALF),
  );
  return { step, side, data };
}

const gusts = Uint8Array.from({ length: GUSTS * GUSTS }, (_, k) => {
  const x = (k % GUSTS) / 64;
  const swell = fbm(x, Math.floor(k / GUSTS) / 64, 4);
  return 255 * clamp((swell - 0.5) * 1.8 + 0.5);
});

/** Grass south of z = 0, and planks north of it. The land west of x = 0 is well kept, and that to the east is ruined. */
const PLACES: Places = {
  half: HALF,
  under: sheet(0.5, (_, z) => UNDERFOOT.indexOf(z < 0 ? "wood" : "grass")),
  crowns: sheet(2, () => 0),
  health: sheet(4, (x) => (x < 0 ? 255 : 0)),
  weight: sheet(4, (x, z) => {
    const off = Math.hypot(Math.abs(x) - 10, z + 30);
    return 255 * Math.max(0, 0.9 - off / 20);
  }),
  open: sheet(4, (_, z) => (z > 20 ? 150 : 10)),
  toward: sheet(4, () => 128),
  lists: {
    houses: Float32Array.of(-10, -30, 0.9, 10, -30, 0.9),
    trees: Float32Array.of(-20, 20, 4.3, 0.9, 20, 20, 4.3, 0.1),
    brooks: Float32Array.from({ length: 32 }, (_, k) =>
      k % 2 === 0 ? k * 2.5 - 38 : 30,
    ),
    shores: Float32Array.of(30, 30, 30, 36),
    coast: new Float32Array(),
    gates: Float32Array.of(-20, 0, 20, 0),
  },
};

/** The moments of so many seconds, some a second. */
const clock = (seconds: number, each: number): number[] =>
  Array.from({ length: seconds * each }, (_, k) => k / each);

const STANDS: Walks = {
  x: 0,
  z: 0,
  pace: [0, 0],
  rise: 0,
  steps: 0,
  strokes: 0,
  floats: 0,
  swims: 0,
  on: 0,
  time: 0,
};

interface Walk {
  readonly from: readonly [x: number, z: number];
  /** To the north, in meters a second. */
  readonly pace: number;
  readonly deep?: number;
  readonly swims?: boolean;
  readonly water?: SplashCuts;
}

const nothing = (): void => undefined;

const SILENT: Instrument = {
  step: nothing,
  swim: nothing,
  air: nothing,
  leaves: nothing,
  birds: nothing,
  gate: nothing,
  waters: nothing,
  tune: nothing,
};

/** All that one hears of oneself in ten seconds. */
function heardOn({ from, pace, deep = 0, swims = false, water }: Walk): {
  readonly steps: readonly Footfall[];
  readonly dips: readonly Dip[];
  readonly last: Walks;
} {
  const steps: Footfall[] = [];
  const dips: Dip[] = [];
  const play: Instrument = {
    ...SILENT,
    step: (footfall) => steps.push(footfall),
    swim: ({ begins }) => dips.push(...begins),
  };
  const recorded = { ...RECORDED, water: water ?? RECORDED.water };
  const random = drawsFrom(1);
  const ear = new Ear({ places: PLACES, gusts, recorded, random });
  const at = (time: number): Walks => ({
    ...STANDS,
    x: from[0],
    z: from[1] - pace * time,
    pace: [0, -pace],
    time,
    ...(swims
      ? { floats: 1, swims: pace > 0 ? 1 : 0, strokes: 0.5 * time }
      : { steps: 0.5 * pace * time }),
  });
  const dt = 1 / 60;
  let now = at(0);
  for (const time of clock(10, 60)) {
    const was = now;
    now = at(time + dt);
    ear.hear({ was, now, yaw: 0, time, hour: 12, dt, deep: () => deep }, play);
  }
  return { steps, dips, last: now };
}

/** All grounds that somebody hears under their feet. */
const grounds = (walk: Walk): Set<string> =>
  new Set(heardOn(walk).steps.map(({ ground }) => ground));

describe("one's own steps", () => {
  it("are heard once each, on the ground they fall on, left and right in turn", () => {
    const { steps, last } = heardOn({ from: [-20, 20], pace: 4 });
    expect(steps).toHaveLength(Math.floor(last.steps));
    expect(steps[0]?.ground).toBe("grass");
    expect(steps.at(-1)?.ground).toBe("wood");
    for (const [k, { side }] of steps.entries()) {
      if (k > 0) expect(side).toBe(-(steps[k - 1] as Footfall).side);
    }
  });

  it("never sound the same twice within eight", () => {
    const { steps } = heardOn({ from: [-20, 39], pace: 8 });
    const cuts = steps
      .filter(({ ground }) => ground === "grass")
      .map(({ cut }) => cut);
    expect(cuts.length).toBeGreaterThan(16);
    for (const [k, cut] of cuts.entries()) {
      expect(cuts.slice(Math.max(0, k - 8), k)).not.toContain(cut);
    }
  });

  it("are dry on failing land and splash in the shallows", () => {
    expect(grounds({ from: [20, 39], pace: 3 })).toEqual(new Set(["dry"]));
    const shallows = { from: [-20, 39], pace: 3, deep: 0.3 } as const;
    expect(grounds(shallows)).toEqual(new Set(["water"]));
  });
});

/** How loud two hundred falls on wood are, in dB. */
const landings = (fall: number): number[] => {
  const feet = new Footfalls(() => 16, drawsFrom(7));
  return clock(200, 1).map(
    (time) => feet.next({ time, on: "wood", pace: 6, fall }).dB,
  );
};

it("lands hard on wood without going past what the recording bears", () => {
  const steps = landings(0);
  expect(Math.max(...landings(1))).toBeLessThan(5.5);
  for (const [k, dB] of landings(0.2).entries()) {
    const step = steps[k] as number;
    if (step < 4) expect(dB).toBeCloseTo(step + 1.2);
    expect(dB).toBeGreaterThanOrEqual(step);
  }
});

describe("in the water", () => {
  const lake = { from: [-20, 38], swims: true, deep: 3 } as const;

  it("takes no step, and goes on without a recording of strokes", () => {
    const { steps, dips } = heardOn({ ...lake, pace: 1 });
    expect(steps).toEqual([]);
    expect(dips.filter(({ of }) => of !== "wave")).toEqual([]);
  });

  it("hears every stroke once when strokes are recorded", () => {
    const stroke = Array.from({ length: 6 }, () => ({ long: 1.2, peak: 0.2 }));
    const water = { ...RECORDED.water, calm: stroke, fast: stroke };
    const { dips, last } = heardOn({ ...lake, pace: 1, water });
    const strokes = dips.filter(({ of }) => of !== "wave");
    expect(strokes).toHaveLength(Math.floor(last.strokes + 0.88));
  });

  it("only hears the water move at rest", () => {
    const { dips } = heardOn({ ...lake, pace: 0 });
    expect(dips.length).toBeGreaterThan(1);
    expect(new Set(dips.map(({ of }) => of))).toEqual(new Set(["wave"]));
  });
});

it("hears what stands to the right on the right, and what is near louder and brighter", () => {
  const carries = { home: 2, falls: 1, dulls: [5, 50], answer: 0.1 } as const;
  const from = (heading: number, far: number): Heard =>
    hear({ x: 0, z: 0, heading }, far, 0, carries);
  expect(from(0, 10).side).toBeCloseTo(1);
  expect(from(Math.PI, 10).side).toBeCloseTo(-1);
  expect(from(Math.PI / 2, 10).side).toBeCloseTo(0);
  expect(from(0, 40).level).toBeLessThan(from(0, 10).level / 3.9);
  expect(from(0, 40).top).toBeLessThan(from(0, 10).top / 3);
});

it("lets a gust travel with the wind of the picture", () => {
  // `wind()` of the shaders: so much passes in a second, and so much lies on a meter.
  const far = (10 * 0.037) / 0.012;
  const strong = clock(400, 1).map((k) => gustAt(gusts, 5 * k, 2 * k, 3));
  const later = clock(400, 1).map((k) =>
    gustAt(gusts, 5 * k + far * WIND[0], 2 * k + far * WIND[1], 13),
  );
  for (const [k, gust] of strong.entries()) {
    expect(later[k]).toBeCloseTo(gust, 6);
  }
  expect(Math.min(...strong)).toBe(0);
  expect(Math.max(...strong)).toBeGreaterThan(0.6);
});

/** When trees rustle for somebody close by, and how thinly. */
const rustlesNear = (x: number): { times: number[]; thin: Set<number> } => {
  const crowns = new Crowns(PLACES, gusts, RECORDED.leaves, drawsFrom(3));
  const times: number[] = [];
  const thin = new Set<number>();
  for (const t of clock(1500, 10)) {
    const { begins } = crowns.at({ x, z: 22, heading: 0 }, t, t);
    for (const rustle of begins) {
      times.push(t);
      thin.add(rustle.thin);
    }
  }
  return { times, thin };
};

/** How strong the gusts are in the western tree at these times. */
const meanGust = (times: readonly number[]): number =>
  totalOf(times.map((t) => gustAt(gusts, -20, 20, t))) / times.length;

/** When the gate creaks for somebody close by. */
const creaksNear = (x: number): number[] => {
  const gates = new Gates(PLACES, gusts, RECORDED.gate, drawsFrom(2));
  const at = { x, z: 5, heading: 0 };
  return clock(900, 10).filter((t) => gates.at(at, t, t).begins !== undefined);
};

describe("what grows and hangs loose", () => {
  it("rustles where a gust is, and seldom and thinly where a tree fails", () => {
    const well = rustlesNear(-20);
    const ill = rustlesNear(20);
    expect(meanGust(well.times)).toBeGreaterThan(
      1.3 * meanGust(clock(1500, 1)),
    );
    expect(ill.times.length).toBeLessThan(well.times.length / 2);
    expect(Math.min(...ill.thin)).toBeGreaterThan(Math.max(...well.thin));
  });

  it("creaks only where nobody looks after a gate, and then hangs still for a while", () => {
    expect(creaksNear(-20)).toEqual([]);
    const creaks = creaksNear(20);
    expect(creaks.length).toBeGreaterThan(5);
    for (const [k, t] of creaks.entries()) {
      if (k > 0) expect(t - (creaks[k - 1] as number)).toBeGreaterThan(9);
    }
  });
});

describe("birds", () => {
  const trees = Float32Array.from(
    Array.from({ length: 400 }, (_, k) => [
      (k % 20) * 4 - 38,
      Math.floor(k / 20) * 4 - 38,
      4,
      0.9,
    ]).flat(),
  );
  const wood = { ...PLACES, lists: { ...PLACES.lists, trees } };
  /** The songs of ten minutes, and when each begins. */
  const songs = (hour: number, land = wood): (Song & { t: number })[] => {
    const birds = new Birds(land, RECORDED.birds, drawsFrom(5));
    return clock(600, 10).flatMap((t) =>
      birds
        .at({ x: -30, z: 0, heading: 0 }, hour, t)
        .begins.map((song) => ({ ...song, t })),
    );
  };

  it("sing by day and at dusk, never at night, and not over ruined land", () => {
    const day = songs(12);
    expect(day.length).toBeGreaterThan(50);
    expect(new Set(day.map(({ choir }) => choir))).toEqual(new Set(["day"]));
    const dusk = songs(19);
    expect(new Set(dusk.map(({ choir }) => choir))).toEqual(new Set(["dusk"]));
    expect(songs(23.5)).toEqual([]);
    expect(songs(12, { ...wood, health: sheet(4, () => 0) })).toEqual([]);
  });

  it("sing now and then for as long as one is near a single one", () => {
    // Of the first six trees only one has a bird.
    const lists = { ...wood.lists, trees: trees.subarray(0, 6 * WIDE.trees) };
    const all = songs(12, { ...wood, lists });
    const pauses = all.slice(1).map(({ t }, k) => t - (all[k]?.t ?? 0));
    expect(all.at(-1)?.t).toBeGreaterThan(480);
    expect(pauses.filter((pause) => pause > 25).length).toBeGreaterThan(4);
    expect(Math.max(...pauses)).toBeLessThan(120);
  });

  it("never sing the same song twice running", () => {
    const cuts = songs(12).map(({ cut }) => cut);
    for (const [k, cut] of cuts.entries()) {
      if (k > 0) expect(cut).not.toBe(cuts[k - 1]);
    }
  });
});

it("keeps a brook as loud as it is while one walks beside it", () => {
  const flows = new Flows(PLACES);
  const powerAt = (x: number, z: number, t: number): number =>
    totalOf(
      flows
        .at({ x, z, heading: 0 }, t)
        .brook.map((heard) => (heard?.level ?? 0) ** 2),
    );
  for (const t of clock(2, 10)) powerAt(-20, 26, t);
  const walked = clock(10, 10).map((t) => powerAt(-20 + 4 * t, 26, 2 + t));
  for (const [k, power] of walked.entries()) {
    const change = 10 * Math.log10(power / (walked[k - 1] ?? power));
    expect(Math.abs(change)).toBeLessThan(1.5);
  }
  expect(powerAt(0, 0, 99)).toBeLessThan(Math.min(...walked) / 4);
});

const onRing = (radius: number, turn: number): [x: number, z: number] => [
  radius * Math.sin(turn),
  radius * Math.cos(turn),
];

it("lets no lake cut out while one walks along its shore", () => {
  const RADIUS = 30;
  const POINTS = 31;
  const shores = Float32Array.from(
    Array.from({ length: POINTS }, (_, k) =>
      onRing(RADIUS, (k * 2 * Math.PI) / POINTS),
    ).flat(),
  );
  const flows = new Flows({ lists: { ...PLACES.lists, shores } });
  const levels = clock(50, 10).map((t) => {
    const [x, z] = onRing(RADIUS + 3, (4 * t) / RADIUS);
    const { lake } = flows.at({ x, z, heading: t }, t);
    const power = totalOf(lake.map((heard) => (heard?.level ?? 0) ** 2));
    return 10 * Math.log10(power);
  });
  expect(Math.max(...levels) - Math.min(...levels)).toBeLessThan(2);
});

type Told = Beginning & { readonly t: number; readonly side: number };
/** All tunes that somebody hears on a way, in seconds of it. */
function tunes(
  seconds: number,
  wayAt: (t: number) => readonly [x: number, z: number],
  hourAt: (t: number) => number = () => 12,
): Told[] {
  const all = new Tunes(PLACES);
  return clock(seconds, 15).flatMap((t) => {
    const [x, z] = wayAt(t);
    const mood = { health: x < 0 ? 1 : 0, hour: hourAt(t), now: t };
    const { begins, parts } = all.at({ x, z, heading: 0 }, mood);
    return begins && parts ? [{ ...begins, t, side: parts.alone.side }] : [];
  });
}
/** What somebody hears who walks up to a great place and stays. */
const atPlace = (x: number): Told[] =>
  tunes(900, (t) => [x, Math.max(-24, 10 - t * 0.6)]);

describe("the tune", () => {
  it("needs a reason: a meadow and a view that was always there are none", () => {
    expect(tunes(1200, () => [-20, 0])).toEqual([]);
    expect(tunes(1200, () => [-30, 30])).toEqual([]);
  });

  it("comes with all players when the land opens", () => {
    const all = tunes(300, (t) => [-20, clamp(t - 60, -10, 34)]);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ band: "6", hasBell: false });
    expect(all[0]?.t).toBeGreaterThan(70);
  });

  it("comes from a great place, and one player is left where that lies in ruin", () => {
    const well = atPlace(-16);
    expect(well).toHaveLength(1);
    expect(well[0]).toMatchObject({ band: "6", hasBell: true });
    expect(well[0]?.side).toBeGreaterThan(0.1);
    const ruin = atPlace(16);
    expect(ruin[0]).toMatchObject({ band: "worn", hasBell: false });
    expect(ruin[0]?.side).toBeLessThan(-0.1);
  });

  it("comes once when the day ends, and rests for minutes after every time", () => {
    const dusk = tunes(
      400,
      () => [-20, 0],
      (t) => 18.7 + t / 3600,
    );
    expect(dusk).toHaveLength(1);
    const often = tunes(1900, (t) => [-20, 12 + 20 * Math.sin(t / 30)]);
    expect(often.length).toBeGreaterThan(1);
    for (const [k, { t }] of often.entries()) {
      if (k > 0) expect(t - (often[k - 1] as Told).t).toBeGreaterThan(239);
    }
  });
});

it("lets a creaking gate give way to the tune", () => {
  // Every creak is so long that the tune begins in the middle of one.
  const recorded = { ...RECORDED, gate: [60] };
  const ear = new Ear({
    places: PLACES,
    gusts,
    recorded,
    random: drawsFrom(2),
  });
  let creaks = false;
  let plays = false;
  const both: boolean[] = [];
  const play: Instrument = {
    ...SILENT,
    gate: ({ slot }) => (creaks = slot !== undefined),
    tune: ({ parts }) => {
      // By now the gate has been told of the moment before.
      if (plays) both.push(creaks);
      plays = parts !== undefined;
    },
  };
  const now = { ...STANDS, x: 16, z: -24 };
  let before = false;
  for (const time of clock(120, 30)) {
    ear.hear(
      { was: now, now, yaw: 0, time, hour: 12, dt: 1 / 30, deep: () => 0 },
      play,
    );
    if (!plays) before = creaks;
  }
  expect(before).toBe(true);
  expect(both.length).toBeGreaterThan(100);
  expect(both).not.toContain(true);
});

it("has recordings for every ground, one after another in their file", () => {
  expect(Object.keys(CUTS.steps).toSorted()).toEqual(
    [...UNDERFOOT, "dry", "water"].toSorted(),
  );
  let end = 0;
  for (const cuts of Object.values(CUTS.steps)) {
    expect(cuts.length).toBeGreaterThanOrEqual(8);
    for (const [from, long] of cuts) {
      expect(from).toBeGreaterThanOrEqual(end);
      end = from + long;
    }
  }
});
