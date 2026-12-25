import type { Stream } from "@gaia/numbers";
import { R } from "../paint/light.ts";
import type { Care } from "./care.ts";
import type { HomePlan } from "./plan.ts";
import type { Tradition } from "./traditions.ts";

export type Climber = "ivy" | "roses" | "wisteria" | "vine" | "swept";

/** The colors and habits one household chose. Colors are ramps, by number. */
export interface Taste {
  readonly climber: Climber;
  /** Whether a creeper has turned to autumn. */
  readonly isTurned: boolean;
  /** The climber seen as one color, under its leaves and from far away. */
  readonly mass: number;
  /** How much of the roof is grown over, and of the walls. */
  readonly green: number;
  readonly climb: number;
  readonly wall: number;
  readonly door: number;
  readonly barn: number;
  readonly shutter: number | undefined;
  readonly curtain: number;
  readonly flower: number;
  readonly second: number;
  readonly trim: number;
  /** How ready it is to put dormers on its roofs. */
  readonly dormers: number;
}

const GREEN = { ivy: 0.33, vine: 0.3, roses: 0.2, wisteria: 0.2, swept: 0 };
const CLIMB = { ivy: 0.3, vine: 0.36, roses: 0.2, wisteria: 0.1, swept: -0.5 };

/** How much of a roof is green. Straw stays straw until nobody mends it. */
function greenOf(
  { cover }: Tradition,
  climber: Climber,
  isGrown: boolean,
  wild: number,
): number {
  if (cover === "thatch") return 0.5 * wild;
  if (cover === "turf") return 0;
  return Math.min(0.95, (isGrown ? 0.93 : GREEN[climber]) + 0.42 * wild);
}

function massOf(climber: Climber, isTurned: boolean): number {
  if (isTurned) return R.rust;
  return climber === "vine" ? R.leaf : R.ivy;
}

export function tasteOf(
  rand: Stream,
  t: Tradition,
  care: Care,
  climber: Climber,
  plan: HomePlan,
): Taste {
  const one = (name: string, of: readonly number[]): number =>
    rand.fork(name).pick(of);
  const chance = (name: string): number => rand.fork(name).next();
  // A thriving old house under ivy may be wholly green, roof and all, where somebody trims it. Thatch, turf and slate stay themselves.
  const isGrown =
    climber === "ivy" &&
    t.cover === "tile" &&
    plan.weight > 0 &&
    care.tended > 0.8 &&
    chance("green") < 0.6;
  const wild = Math.max(0, care.wild - 0.3);
  // A creeper is green in most years and in most yards.
  const isTurned = climber === "vine" && chance("autumn") < 0.34;
  return {
    climber,
    isTurned,
    mass: massOf(climber, isTurned),
    green: greenOf(t, climber, isGrown, wild),
    climb: CLIMB[climber] + (climber === "swept" ? 0.95 : 0.3) * wild,
    wall: one("wall", t.walls),
    door: one("door", [R.blue, R.clay, R.sky, R.canna, R.rosy, R.gold]),
    barn: one("barn", [R.timber, R.clay, R.bark, R.canna]),
    shutter:
      chance("shutters?") < 0.62
        ? one("shutter", [R.blue, R.canna, R.clay, R.sky, R.canna])
        : undefined,
    curtain: one("curtain", [R.clay, R.rosy, R.cream, R.sky]),
    flower: one("flower", [R.rose, R.coral, R.daisy, R.gold, R.rose]),
    second: one("second", [R.daisy, R.violet, R.sun, R.sky, R.coral]),
    trim: t.coat === "boards" ? t.sash : R.timber,
    dormers: rand.fork("dormers").range(0.35, 1.1),
  };
}
