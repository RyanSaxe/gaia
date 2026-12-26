// The composition of a world's sky: the places where clouds may stand, and
// every body that its clouds ever have.

import { seedOf } from "@gaia/schema";
import {
  type Draw,
  between,
  clamp,
  drawsOf,
  lerp,
  noise,
  smooth,
  strokeDraws,
} from "./numbers.ts";
import type { CloudKind } from "./cloud.ts";
import { WIND, sunAt, wayToward } from "./sun.ts";
import type { Way } from "./volume.ts";

/**
 * The seed of a project's sky. The engine names a repository after its first
 * commit, so its sky stays the same through every later commit, rename and clone.
 */
export const skySeedOf = (projectId: string): number =>
  ((seedOf(`${projectId}|world`) >>> 1) % 90000) + 1;

const TURN = Math.PI * 2;
const DEG = Math.PI / 180;

type Role =
  | "row"
  | "great"
  | "leader"
  | "follower"
  | "long"
  | "high"
  | "wisp"
  | "family";

type Range = readonly [number, number];
type Shares = Partial<Readonly<Record<CloudKind, number>>>;

/** The clouds a place is given to: how high they stand and how wide they are, in degrees, and the share of each kind. */
interface Taste {
  readonly el: Range;
  readonly wide: Range;
  readonly kinds: Shares;
}

/** How a place's clouds move and follow one another. */
interface Course {
  /** How long a cloud lives there, in minutes. */
  readonly minutes: number;
  /** Where in its life the first cloud is when the world opens. */
  readonly phase: number;
  /** A quarter of a wind-borne cloud's path, in minutes. */
  readonly path: number;
  /** Degrees a second, for a place that hardly moves. Left out, the wind carries the cloud. */
  readonly pace?: number;
}

/**
 * A place in the sky. One cloud after another lives there, each a little
 * elsewhere. It has a taste for the day and one for the evening and night, so the
 * sky turns from heaps to torn slabs one cloud at a time.
 */
export interface Slot extends Course {
  readonly id: number;
  readonly role: Role;
  readonly azimuth: number;
  /** How far from its place a cloud may stand, in radians. */
  readonly sway: number;
  readonly day: Taste | null;
  readonly late: Taste | null;
}

type SlotOf = Omit<Slot, "id">;

/** Where a body stands at an age from 0 to 1. */
interface Standing {
  readonly azimuth: number;
  readonly elevation: number;
  /** How much larger it looks because the wind has brought it nearer, 1 for not at all. */
  readonly grown: number;
}

/** One body that clouds have, the same in every life. */
export interface Body {
  readonly key: string;
  readonly kind: CloudKind;
  readonly seed: number;
  /** Its width in radians. */
  readonly wide: number;
  /** Where the composition wants it. */
  readonly azimuth: number;
  readonly elevation: number;
  /** How far along the sky it comes from there, in radians. */
  readonly reach: number;
  readonly at: (life: number) => Standing;
}

const taste = (el: Range, wide: Range, kinds: Shares): Taste => ({
  el,
  wide,
  kinds,
});

/** The course of a place whose clouds the wind carries. */
function windborne(d: Draw): Course {
  const phase = d();
  const path = between(d, 12, 25);
  return { phase, path, minutes: path * 2 };
}

/** The evening's small clouds over the horizon: smaller and closer together the farther off they are. */
function rows(seed: number, d: Draw): SlotOf[] {
  const slots: SlotOf[] = [];
  for (const [el, wide, count] of [
    [0.9, 3.6, 60],
    [2, 5.6, 42],
    [3.6, 8.6, 26],
    [6, 13, 14],
  ] as const) {
    for (let i = 0; i < count; i++) {
      const azimuth = ((i + d() * 1.3) / count) * TURN;
      const near = noise(
        Math.cos(azimuth + el) * 1.7 + 4,
        Math.sin(azimuth + el) * 1.7 + 4,
        seed,
      );
      if (near < 0.34 + 0.2 * d()) continue;
      slots.push({
        role: "row",
        azimuth,
        sway: 0.03,
        day: null,
        late: taste([el * 0.75, el * 1.25], [wide * 0.8, wide * 1.9], {
          low: 0.4,
          street: 0.25,
          scud: 0.35,
        }),
        ...windborne(d),
      });
    }
  }
  return slots;
}

/** The evening's companies, with bare sky between them: a leader drawn out into a long line, and a few that follow it. */
function companies(start: number, d: Draw): SlotOf[] {
  const slots: SlotOf[] = [];
  const sizes = shuffled([1, 0.85, 0.6, 0.5, 0.42, 0.36, 0.3, 0.24], () => d());
  for (const [i, big] of sizes.entries()) {
    const azimuth =
      start + ((i + between(d, 0.25, 0.75)) / sizes.length) * TURN;
    const side = d() < 0.5 ? -1 : 1;
    const wide = lerp(12, 38, big);
    const high = between(d, 7, 16);
    const long = big > 0.45 ? between(d, 34, 56) : between(d, 14, 28);
    const kinds: Shares = big > 0.45 ? { line: 1 } : { slab: 0.5, scud: 0.5 };
    slots.push({
      role: big > 0.7 ? "great" : "leader",
      azimuth,
      sway: 0.04,
      day: null,
      late: taste([high * 0.9, high * 1.1], [long * 0.9, long * 1.1], kinds),
      ...windborne(d),
    });
    const followers = 1 + Math.floor(d() * 3);
    for (let k = 0; k < followers; k++) {
      // This number has no use of its own, but every later place depends on its being drawn.
      d();
      const at = side * (d() < 0.8 ? 1 : -1) * (0.42 + 0.36 * k + 0.1 * d());
      slots.push({
        role: "follower",
        azimuth: azimuth + at * wide * DEG,
        sway: 0.05,
        day: null,
        late: taste([high * 0.7, high * 1.25], [long * 0.35, long * 0.65], {
          slab: 0.55,
          scud: 0.45,
        }),
        ...windborne(d),
      });
    }
  }
  return slots;
}

/** From late afternoon on, long torn bodies lie in three loose rows, wider and farther apart the higher they are. */
function longBodies(d: Draw): SlotOf[] {
  const slots: SlotOf[] = [];
  for (const [el, wide, count] of [
    [6.5, 26, 7],
    [12.5, 36, 7],
    [20, 46, 6],
  ] as const) {
    const from = d() * TURN;
    for (let i = 0; i < count; i++) {
      slots.push({
        role: "long",
        azimuth: from + ((i + 0.5 * d()) / count) * TURN,
        sway: 0.08,
        day: null,
        late: taste([el * 0.82, el * 1.2], [wide * 0.7, wide * 1.25], {
          line: 0.45,
          slab: 0.4,
          scud: 0.15,
        }),
        ...windborne(d),
      });
    }
  }
  return slots;
}

/** Overhead: larger torn scraps in the evening, and at every hour a few soft wisps. */
function overhead(d: Draw): SlotOf[] {
  const scraps = Array.from({ length: 6 }, (_, i): SlotOf => ({
    role: "high",
    azimuth: ((i + d()) / 6) * TURN,
    sway: 0.25,
    day: null,
    late: taste([22, 52], [15, 32], { scud: 1 }),
    ...windborne(d),
  }));
  const wispy = taste([18, 60], [16, 36], { wisp: 1 });
  const wisps = Array.from({ length: 5 }, (_, i): SlotOf => ({
    role: "wisp",
    azimuth: ((i + d()) / 5) * TURN,
    sway: 0.3,
    day: wispy,
    late: wispy,
    ...windborne(d),
  }));
  return [...scraps, ...wisps];
}

/** Puts values in an order of chance. */
const shuffled = (
  values: readonly number[],
  chance: (i: number) => number,
): number[] =>
  values
    .map((value, i) => ({ value, at: chance(i) }))
    .toSorted((a, b) => a.at - b.at)
    .map(({ value }) => value);

/** A place of the day's composition, which hardly moves. */
interface Stand {
  readonly role: Role;
  /** Degrees round the sky from where the composition starts. */
  readonly around: number;
  readonly el: number;
  readonly wide: number;
  readonly kinds: Shares;
  readonly pace: number;
  readonly sway: number;
}

/**
 * The day's composition, one clear idea all the way round: five companies, each
 * with one great cumulus low behind the land, a family that steps down from it to
 * one side on a floor of its own, and then open blue. Every layer has one height
 * for its floors, and far rows thin out toward the horizon. Two clouds share each
 * place half a life apart, so while one falls apart the next already stands.
 */
function summer(seed: number, wind: Draw): SlotOf[] {
  const slots: SlotOf[] = [];
  const d = drawsOf(seed * 13 + 5);
  const from = d() * TURN;
  const hand = d() < 0.5 ? -1 : 1;
  const floor = between(d, 6.4, 8.4);
  const sizes = shuffled([1, 0.35, 0.75, 0.15, 0.6], (i) =>
    i === 0 ? 0 : d(),
  );
  const stand = (s: Stand): void => {
    const phase = d();
    const minutes =
      s.role === "great" ? between(d, 44, 60) : between(d, 24, 36);
    for (let k = 0; k < 2; k++) {
      slots.push({
        role: s.role,
        azimuth: from + hand * s.around * DEG,
        sway: s.sway,
        day: taste([s.el, s.el], [s.wide * 0.92, s.wide * 1.08], s.kinds),
        late: null,
        path: windborne(wind).path,
        phase: phase + 0.5 * k,
        minutes,
        pace: s.pace,
      });
    }
  };
  const family = (around: number, wide: number, big: number): void => {
    let x = wide * 1.02;
    for (const [k, share] of (big > 0.7
      ? [1, 0.42]
      : [1, 0.42, 0.66]
    ).entries()) {
      const w = between(d, 9.5, 14) * share;
      stand({
        role: "family",
        around: around + x + w / 2,
        el: floor,
        wide: w,
        kinds: { hump: 1 },
        pace: 0.014,
        sway: 0.01,
      });
      x += w + (k === 0 ? between(d, 1.2, 2.6) : between(d, 3.5, 7));
    }
  };
  const wisp = (around: number, el: Range, wide: Range, low: boolean): void =>
    stand({
      role: "wisp",
      around,
      el: between(d, ...el),
      wide: between(d, ...wide),
      kinds: { wisp: 1 },
      pace: low ? 0.03 : 0.04,
      sway: low ? 0.05 : 0.1,
    });
  const farRow = (
    around: number,
    wide: number,
    [el, size, count]: readonly [number, number, number],
  ): void => {
    for (let k = 0; k < count; k++) {
      stand({
        role: "row",
        around: around + lerp(wide * 0.8, 70, (k + d()) / count),
        el,
        wide: size * between(d, 0.7, 1.25),
        kinds: { hump: 0.6, street: 0.4 },
        pace: 0.008,
        sway: 0.02,
      });
    }
  };
  for (const [i, big] of sizes.entries()) {
    const wide = lerp(19, 36, big);
    const around = i * 72;
    stand({
      role: "great",
      around: around + wide / 2,
      el: 2.4,
      wide,
      kinds: { cumulus: 1 },
      pace: 0.01,
      sway: 0.015,
    });
    family(around, wide, big);
    // Something small for whoever looks up: a wisp over the open blue, and another higher still.
    wisp(around + between(d, 44, 62), [21, 27], [11, 17], true);
    if (i % 2 === 1) {
      wisp(around + between(d, 10, 40), [36, 50], [16, 24], false);
    }
    farRow(around, wide, [3.7, 7, 2]);
    farRow(around, wide, [2.1, 4.4, 3]);
    farRow(around, wide, [1.1, 2.8, 4]);
  }
  return slots;
}

/** Every place of a sky. */
export function slotsOf(seed: number): Slot[] {
  const d = drawsOf(seed * 7 + 3);
  const start = d() * TURN;
  return [
    ...rows(seed, d),
    ...companies(start, d),
    ...longBodies(d),
    ...overhead(d),
    ...summer(seed, d),
  ].map((slot, id) => ({ ...slot, id }));
}

/** An angle brought between half a turn left and half a turn right. */
export const turned = (angle: number): number =>
  ((((angle + Math.PI) % TURN) + TURN) % TURN) - Math.PI;

/** How fast the wind carries a cloud, in degrees a second: slower at the horizon, faster overhead. */
const windAt = (elevation: number): number =>
  lerp(0.045, 0.1, smooth(2, 40, elevation / DEG));

function kindOf(kinds: Shares, chance: number): CloudKind {
  const shares = Object.entries(kinds) as [CloudKind, number][];
  let left = chance * shares.reduce((sum, [, share]) => sum + share, 0);
  const chosen = shares.find(([, share]) => (left -= share) <= 0);
  const last = shares.at(-1);
  if (last === undefined) throw new Error("A place in the sky has no kinds.");
  return (chosen ?? last)[0];
}

function bodyOf(seed: number, slot: Slot, of: Taste, key: string): Body {
  const first = Math.floor(slot.phase);
  const d = strokeDraws(seed * 131 + slot.id, first + 5000);
  // The first chance of a life chooses between its day and its evening body.
  d();
  const azimuth = slot.azimuth + (d() - 0.5) * 2 * slot.sway;
  const elevation = between(d, ...of.el) * DEG;
  const wide = between(d, ...of.wide) * DEG;
  const kind = kindOf(of.kinds, d());
  const { pace } = slot;
  const carried = pace ?? windAt(elevation) * (slot.role === "wisp" ? 0.8 : 1);
  const off = turned(Math.atan2(WIND.z, WIND.x) - azimuth);
  const path = slot.path * 60 * carried * DEG;
  const opens = slot.phase - first;
  const slow = pace === undefined ? 0.5 : 1;
  const nearing = slot.role === "great" ? 0.1 : 0.25;
  return {
    key,
    kind,
    seed: 1 + Math.floor(d() * 1e6),
    wide,
    azimuth,
    elevation,
    reach: 0.35 * path,
    // The wind carries it along its path, and when the world opens it stands where the composition wants it.
    at: (life): Standing => {
      const blown = path * (opens - 0.5 + (life - opens) * slow);
      const grown =
        pace === undefined
          ? 1 - nearing * Math.cos(off) * clamp(blown, -1.2, 1.2)
          : 1;
      return {
        azimuth: turned(
          azimuth +
            (blown * Math.sin(off)) / Math.cos(Math.min(1.2, elevation)),
        ),
        elevation: elevation * grown,
        grown: lerp(1, grown, 0.6),
      };
    },
  };
}

/** The bodies that a place's clouds have by day and late, the same one where its taste is the same, or null where it stays empty. */
export interface Tenants {
  readonly day: Body | null;
  readonly late: Body | null;
}

export function tenantsOf(seed: number, slot: Slot): Tenants {
  const { id } = slot;
  const day = slot.day && bodyOf(seed, slot, slot.day, `${id}d`);
  if (slot.late === slot.day) return { day, late: day };
  return { day, late: slot.late && bodyOf(seed, slot, slot.late, `${id}e`) };
}

/** Every body that the clouds of a sky ever have. */
export const bodiesOf = (seed: number): Body[] =>
  slotsOf(seed).flatMap((slot) => {
    const { day, late } = tenantsOf(seed, slot);
    return [...new Set([day, late])].filter((body) => body !== null);
  });

/** The way toward the sun from a body at an age, when the sun stands where it does at `hour`. */
export function wayAt(body: Body, life: number, hour: number): Way {
  const { azimuth, elevation } = body.at(life);
  return wayToward(sunAt(hour), azimuth, elevation + 0.1 * body.wide);
}
