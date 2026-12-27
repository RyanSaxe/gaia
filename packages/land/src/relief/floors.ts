// Level ground for homes and landmarks. The land about each lies back as a bank, and
// below a home it falls away in a hollow slope, so nothing hides the house from
// whoever climbs to it.

import { TAU, clamp, lerp, smooth, totalOf } from "@gaia/numbers";
import {
  type BareLand,
  type Box,
  type Files,
  type Notes,
  type Plan,
  type Placed,
  drawerOf,
  filed,
  leeway,
} from "@gaia/plan";

/** The steepest that a bank is left standing where no cliff is, in meters up for each meter along: about 35 degrees. */
export const TURF = 0.72;

/** Meters from a brook's waterline within which it limits how high a floor may lie. */
const BROOK = 22;
/** Meters past a home's floor over which the land below it is hollowed, and at how many points round it that is measured. */
const HOLLOW = 36;
const ROUND = 20;
/** Meters before a home that stay below its doorstep. */
const COURT = 15;

type Pad = Plan["ground"]["pads"][number];

export interface Floor {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  /** Meters from its middle to where the land is as it was. */
  readonly far: number;
  readonly height: number;
  /** The way its home looks, and how many meters it looks over. */
  readonly sin: number;
  readonly cos: number;
  readonly court: number;
  /** For a home, the land's height `HOLLOW` meters past its edge, all the way round. */
  readonly round?: readonly number[];
}

/** How many times steeper than `leeway` a bank must be to take up `rise` meters within `room`. */
export const strain = (rise: number, room: number): number =>
  Math.max(1, (1.15 * Math.abs(rise)) / leeway(room));

/** Keeps a height between two others, and rounds the bend where it meets either. */
export function kept(h: number, lo: number, hi: number, soft: number): number {
  const under = clamp(0.5 + (h - hi) / (2 * soft));
  const a = lerp(h, hi, under) - soft * under * (1 - under);
  const over = clamp(0.5 + (lo - a) / (2 * soft));
  return lerp(a, lo, over) + soft * over * (1 - over);
}

interface Laying {
  readonly pad: Pad;
  readonly floor: Omit<Floor, "height">;
  /** The highest it may lie. */
  readonly most: number;
  /** Whether this house stood at the same spot before, so a newcomer levels itself to it rather than shifting the old street. */
  readonly settled: boolean;
  height: number;
}

function laying(
  { waters: { run, shore, wetted }, dry }: BareLand,
  pad: Pad,
  turn: number | undefined,
): Laying {
  const watered = (x: number, z: number): number => wetted(x, z, dry(x, z));
  const { x, z, radius, blend } = pad;
  let most = 1e9;
  const ring = Array.from({ length: 12 }, (_, k) => {
    const a = (k / 12) * Math.PI * 2;
    const q = (k % 2 === 1 ? 0.45 : 0.9) * radius;
    const px = x + Math.cos(a) * q;
    const pz = z + Math.sin(a) * q;
    const brook = run(px, pz);
    // Beside a brook it stands no higher over the water than a bank of turf can climb on the way.
    if (brook.d < BROOK) {
      most = Math.min(most, brook.level + 0.8 + TURF * Math.max(0, brook.d));
    }
    return watered(px, pz);
  });
  const mean = totalOf(ring) / ring.length;
  const isHome = turn !== undefined;
  // A home stands proud of a slope rather than cut into it, so the hill behind never swallows it.
  let height = isHome ? lerp(mean, Math.max(...ring), 0.2) : mean;
  height = Math.min(height, most);
  const still = shore(x, z);
  if (still.water !== undefined && still.d < radius + blend) {
    height = Math.max(height, still.water.level + 0.6);
  }
  const court = isHome ? COURT : 0;
  const roundAt = (k: number): number => {
    const a = (k / ROUND) * Math.PI * 2;
    const px = x + Math.sin(a) * (radius + HOLLOW);
    const pz = z + Math.cos(a) * (radius + HOLLOW);
    const { water, d } = shore(px, pz);
    const brim = water !== undefined && d < 1 ? water.level + 0.4 : -1e9;
    return Math.max(watered(px, pz), brim);
  };
  return {
    pad,
    most,
    settled: false,
    height,
    floor: {
      x,
      z,
      radius,
      far: radius + blend + 12 + court,
      sin: Math.sin(turn ?? 0),
      cos: Math.cos(turn ?? 0),
      court,
      ...(isHome && {
        round: Array.from({ length: ROUND }, (_, k) => roundAt(k)),
      }),
    },
  };
}

/** Brings two neighbors to nearly one level, so there is no wall of earth between two gardens and none looks into another's cellar. One beside a brook is not lifted by those up the slope: they come down to it. A newcomer yields to a house that already stood here. */
function evened(a: Laying, b: Laying): void {
  const gap =
    Math.hypot(a.pad.x - b.pad.x, a.pad.z - b.pad.z) -
    a.pad.radius -
    b.pad.radius;
  if (gap > 18) return;
  const over = Math.abs(a.height - b.height) - (0.3 + 0.17 * Math.max(0, gap));
  if (over <= 0) return;
  if (a.settled && b.settled) return;
  const sign = Math.sign(a.height - b.height);
  if (a.settled && !b.settled) {
    b.height = Math.min(b.most, b.height + over * sign);
    return;
  }
  if (b.settled && !a.settled) {
    a.height = Math.min(a.most, a.height - over * sign);
    return;
  }
  const by = 0.5 * over * sign;
  a.height = Math.min(a.most, a.height - by);
  b.height = Math.min(b.most, b.height + by);
}

const spotOf = ({
  x,
  z,
  radius,
  sin,
  cos,
}: Pick<Floor, "x" | "z" | "radius" | "sin" | "cos">): string =>
  [x, z, radius, sin, cos].join();

/** The floor under every pad of the plan. */
export function floorsOf(
  bare: BareLand,
  pads: readonly Pad[],
  placed: readonly Pick<Placed, "entity" | "stature" | "seat" | "turn">[],
  before?: readonly Floor[],
): Floor[] {
  const turns = new Map(
    placed
      .filter((p) => p.stature === "walls" && p.seat !== "heart")
      .map((p) => [p.entity.id, p.turn]),
  );
  const prior = new Map((before ?? []).map((f) => [spotOf(f), f.height]));
  const all = pads.map((pad) => {
    const one = laying(bare, pad, turns.get(pad.entity));
    const had = prior.get(spotOf(one.floor));
    return had === undefined ? one : { ...one, height: had, settled: true };
  });
  for (let t = 0; t < 8; t++) {
    for (const [i, a] of all.entries()) {
      for (const b of all.slice(0, i)) evened(a, b);
    }
  }
  return all.map(({ floor, height }): Floor => {
    const { water, d } = bare.waters.shore(floor.x, floor.z);
    const isWet = water !== undefined && d < floor.far;
    return {
      ...floor,
      height: isWet ? Math.max(height, water.level + 0.6) : height,
    };
  });
}

const reachOf = ({ far, radius, round }: Floor): number =>
  round === undefined ? far : Math.max(far, radius + HOLLOW);

/** The ground with every floor in it. */
export interface Floored {
  height(x: number, z: number): number;
  /** Whether a point lies on a floor, a meter in from its edge. */
  isOn(x: number, z: number): boolean;
}

/** Which floors have a say about the ground near a place. */
export const floorFiles = (all: readonly Floor[]): Files =>
  filed(
    24,
    all.map((f): Box => {
      const reach = reachOf(f);
      return [f.x - reach, f.z - reach, f.x + reach, f.z + reach];
    }),
  );

export function flooredOf(
  bare: BareLand,
  all: readonly Floor[],
  notes: Notes,
): Floored {
  const { run, shore, wetted } = bare.waters;
  const files = floorFiles(all);
  const lists = Array.from({ length: files.starts.length - 1 }, (_, drawer) =>
    Array.from(
      files.things.subarray(files.starts[drawer], files.starts[drawer + 1]),
      (i) => all[i] as Floor,
    ),
  );
  const drawerAt = drawerOf(files, notes);
  const near = (x: number, z: number): readonly Floor[] =>
    lists[drawerAt(x, z)] as readonly Floor[];
  /** Below a home the land falls away steep at the garden's edge and easy at its foot, never in the round back of a mound. It only takes land away, and only where the land goes down. */
  const hollowed = (
    f: Floor,
    x: number,
    z: number,
    h: number,
    toBrook: number,
  ): number => {
    if (f.round === undefined) return h;
    const dx = x - f.x;
    const dz = z - f.z;
    const t = (Math.hypot(dx, dz) - f.radius) / HOLLOW;
    if (t <= 0 || t >= 1) return h;
    const a = (Math.atan2(dx, dz) / TAU + 1) * ROUND;
    const k = Math.floor(a);
    const low = lerp(
      f.round[k % ROUND] as number,
      f.round[(k + 1) % ROUND] as number,
      a - k,
    );
    if (low > f.height) return h;
    const line = lerp(low, f.height, (1 - t) ** 1.5);
    const dry = smooth(3, 14, Math.min(toBrook, shore(x, z).d));
    return lerp(h, Math.min(h, kept(h, -1e9, line, 0.5)), dry);
  };
  /** The land `h` about a floor, `d` meters from its middle. No floor is laid over a brook: it gives way to the bank. `own` is the land without any floor. */
  const laid = (
    f: Floor,
    x: number,
    z: number,
    d: number,
    h: number,
    own: number,
    toBrook: number,
  ): number => {
    // The higher a floor stands over the water, the farther back its edge gives way, so the bank between them stays a slope and not a wall of earth.
    const back =
      2.6 +
      clamp(2.6 * Math.abs(f.height - own), 0, 8) *
        smooth(0.5 * f.radius, 0.95 * f.radius, d);
    const wet = 1 - smooth(0, back, toBrook);
    const dx = x - f.x;
    const dz = z - f.z;
    const ahead = clamp(dx * f.sin + dz * f.cos, 0, f.court);
    const steep = strain(own - f.height, f.far - f.court - f.radius - 6);
    const past = Math.hypot(dx - f.sin * ahead, dz - f.cos * ahead) - f.radius;
    return lerp(
      kept(
        h,
        f.height - steep * leeway(d - f.radius),
        f.height + steep * leeway(past),
        1.4 * smooth(0, 7, d - f.radius) + 0.01,
      ),
      h,
      Math.max(wet, smooth(f.far - 9, f.far, d)),
    );
  };
  return {
    height: (x, z): number => {
      let h = wetted(x, z, bare.dry(x, z));
      const floors = near(x, z);
      if (floors.length === 0) return h;
      const toBrook = run(x, z).d;
      for (const f of floors) h = hollowed(f, x, z, h, toBrook);
      const own = h;
      let nearest = floors[0] as Floor;
      let least = 1e9;
      for (const f of floors) {
        const d = Math.hypot(x - f.x, z - f.z);
        if (d - f.radius < least) {
          least = d - f.radius;
          nearest = f;
        }
        if (d < f.far) h = laid(f, x, z, d, h, own, toBrook);
      }
      if (floors.length === 1 || least >= 3) return h;
      // Where the banks of two floors cross, the nearer one keeps its floor level.
      const level = laid(
        nearest,
        x,
        z,
        least + nearest.radius,
        h,
        own,
        toBrook,
      );
      return lerp(level, h, smooth(0, 3, least));
    },
    isOn: (x, z) =>
      near(x, z).some((f) => Math.hypot(x - f.x, z - f.z) < f.radius - 1),
  };
}
