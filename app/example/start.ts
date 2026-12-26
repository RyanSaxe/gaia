// Where a person begins in the example, if its folder says so. The place was chosen for
// one land. When that is laid out anew, it may lie in the water or behind a tree, so it is
// checked against each world that is built.

import { type Land, type YardShape, isInYard } from "@gaia/land";
import type { Placed } from "@gaia/plan";
import type { ExampleStart } from "./read.ts";

/** Meters over the ground at which one sees, and at which one looks at a thing. */
const EYE = 1.6;
const TOP = 5;
/** Half of what a usual window shows, in radians. */
const WIDE = 0.45;
/** Meters to the nearest shore and to the edge of the land, at the least. */
const DRY = 1;
/** Meters between two looks at the ground. */
const PACE = 2;
/** The parts of a thing's front that one looks at, and how many of them nothing may hide. */
const PARTS = [-0.7, -0.35, 0, 0.35, 0.7] as const;
const FREE = 3;
/** Half the width of what a thing hides, in meters. One sees over rocks and flowers. */
const HIDES: Readonly<Record<Placed["stature"], number>> = {
  walls: 6,
  crown: 2,
  full: 1,
  hard: 0,
  low: 0,
};
/** Meters round the middle of a thing in which nobody can stand. */
const ROOM = 3;

type Place = Readonly<Record<"x" | "z", number>>;

/** Whether nothing stands and no ground rises between a person and a place at a thing. */
function isFree(
  land: Land,
  from: Place,
  to: Place,
  others: readonly Placed[],
): boolean {
  const far = Math.hypot(to.x - from.x, to.z - from.z);
  const [dx, dz] = [(to.x - from.x) / far, (to.z - from.z) / far];
  const isBefore = ({ x, z, stature, scale }: Placed): boolean => {
    const [ox, oz] = [x - from.x, z - from.z];
    const along = ox * dx + oz * dz;
    const aside = Math.abs(ox * dz - oz * dx);
    return along > 0 && along < far && aside < HIDES[stature] * scale;
  };
  if (others.some(isBefore)) return false;
  const eye = land.rough(from.x, from.z) + EYE;
  const rise = (land.rough(to.x, to.z) + TOP - eye) / far;
  for (let at = PACE; at < far; at += PACE) {
    const ground = land.rough(from.x + dx * at, from.z + dz * at);
    if (ground > eye + rise * at) return false;
  }
  return true;
}

function isSeen(land: Land, from: ExampleStart, goal: Placed): boolean {
  const far = Math.hypot(goal.x - from.x, goal.z - from.z);
  const [dx, dz] = [(goal.x - from.x) / far, (goal.z - from.z) / far];
  const ahead = -Math.sin(from.yaw) * dx - Math.cos(from.yaw) * dz;
  if (ahead < Math.cos(WIDE)) return false;
  const others = land.plan.placed.filter((own) => own !== goal);
  const free = PARTS.filter((part) => {
    const aside = part * goal.foot;
    const [x, z] = [
      goal.x - dx * goal.foot - dz * aside,
      goal.z - dz * goal.foot + dx * aside,
    ];
    return isFree(land, from, { x, z }, others);
  });
  return free.length >= FREE;
}

/** What is wrong with a start in a land with its yards, or nothing. */
export function wrongWith(
  land: Land,
  yards: readonly YardShape[],
  start: ExampleStart,
): string | undefined {
  const { x, z, sees } = start;
  if (land.past(x, z) > -DRY) return "It lies past the edge of the land.";
  if (land.water(x, z) !== undefined || land.shore(x, z) < DRY) {
    return "It lies in the water.";
  }
  const yard = yards.find((own) => isInYard(own, x, z));
  if (yard !== undefined) return `It lies in the yard of ${yard.id}.`;
  const near = land.plan.placed.find(
    (own) => own.stature !== "low" && Math.hypot(own.x - x, own.z - z) < ROOM,
  );
  if (near !== undefined) return `It lies at ${near.entity.id}.`;
  const hidden = sees.find((id) => {
    const goal = land.plan.placed.find(({ entity }) => entity.id === id);
    return goal === undefined || !isSeen(land, start, goal);
  });
  return hidden === undefined ? undefined : `One can't see ${hidden} from it.`;
}
