// The way on foot from one place to another.

import type { Flat } from "../walk/ground.ts";
import {
  AIR,
  type Bit,
  type Cell,
  type Chart,
  type Straight,
  type Tight,
} from "./chart.ts";
import { searched } from "./search.ts";

/** The corners of a way, from where one stands to the goal. */
export interface Way {
  readonly points: readonly Flat[];
  /** False where nobody can come to the goal: then it ends as near as one gets. */
  readonly isReached: boolean;
  /** Where one climbs over something low. */
  readonly climbs: readonly Flat[];
  /** Where there is little room to both sides, and how much. */
  readonly tight: readonly Tight[];
}

export interface Seeking {
  /** How near to the goal is near enough, in meters. */
  readonly within: number;
  /** Places where somebody got stuck: nobody is led there again. */
  readonly shut?: readonly Flat[];
  /** What one still goes until the way begins. */
  readonly before?: readonly Flat[];
}

const [ROOMY, SNUG] = AIR;

/** Finds the way in small pieces. */
export function* seekWay(
  chart: Chart,
  from: Flat,
  to: Flat,
  { within, shut = [], before = [] }: Seeking,
): Bit<Way> {
  const isClosed = ({ x, z }: Flat): boolean =>
    shut.some((s) => Math.hypot(x - s.x, z - s.z) < 0.8);
  const goal = yield* chart.ask(to.x, to.z);
  const isOpen =
    goal.kind === "free" && !goal.wades && Math.hypot(goal.px, goal.pz) < 0.05;
  // Where open ground lies all the way there is nothing to search, and one sets off at once.
  const plain = { kind: "free", air: ROOMY, isDry: true, isClosed } as const;
  if (isOpen && (yield* chart.straight(from, goal, plain))) {
    const points = yield* rounded(chart, [...before, from, goal], isClosed);
    return { points, isReached: true, climbs: [], tight: [] };
  }
  const { line, isReached } = yield* searched(chart, from, {
    to,
    within,
    isClosed,
  });
  const { corners, tight } = yield* pulled(chart, from, line, isClosed);
  return {
    points: yield* rounded(chart, [...before, ...corners], isClosed),
    isReached,
    tight,
    climbs: line.filter(
      ({ kind }, k) => kind === "low" && line[k + 1]?.kind !== "low",
    ),
  };
}

type IsClosed = Straight["isClosed"];

/** How far along the cells one can go straight, from the one that comes next. */
function* leapt(
  chart: Chart,
  here: Flat,
  all: readonly Cell[],
  first: number,
  how: Omit<Straight, "kind">,
): Bit<number> {
  const { kind } = all[first] as Cell;
  const isStraight = function* (to: number): Bit<boolean> {
    const cell = all[to];
    if (cell?.kind !== kind) return false;
    return yield* chart.straight(here, cell, { ...how, kind });
  };
  let next = first;
  for (let leap = 1; yield* isStraight(next + leap); leap *= 2) next += leap;
  for (let leap = 32; leap > 0; leap >>= 1) {
    if (yield* isStraight(next + leap)) next += leap;
  }
  return next;
}

/** The corners of a line of cells that is pulled straight. Over something low one goes from before it to behind it. */
function* pulled(
  chart: Chart,
  from: Flat,
  line: readonly Cell[],
  isClosed: IsClosed,
): Bit<{
  readonly corners: readonly Flat[];
  readonly tight: readonly Tight[];
}> {
  const all = line.filter(({ kind }) => kind !== "low");
  const corners: Flat[] = [{ x: from.x, z: from.z }];
  const tight: Tight[] = [];
  let here: Flat = from;
  let i = -1;
  while (i < all.length - 1) {
    let next = i + 1;
    let room: number = ROOMY;
    for (const air of AIR) {
      room = air;
      const start = next;
      next = yield* leapt(chart, here, all, start, { air, isClosed });
      // Only in narrow places one makes do with less.
      if (next - start >= 4 || next === all.length - 1) break;
    }
    const corner = all[next] as Cell;
    if (room < ROOMY) tight.push(...(yield* chart.pinched(here, corner)));
    i = next;
    here = corner;
    corners.push({ x: corner.x, z: corner.z });
  }
  return { corners, tight };
}

/** The same way with its corners rounded as widely as the land lets it, since nobody turns on the spot. */
function* rounded(
  chart: Chart,
  points: readonly Flat[],
  isClosed: IsClosed,
): Bit<readonly Flat[]> {
  const all: Flat[] = [points[0] as Flat];
  for (let k = 1; k < points.length - 1; k++) {
    const [a, p, b] = points.slice(k - 1, k + 2) as [Flat, Flat, Flat];
    all.push(...((yield* bent(chart, a, p, b, isClosed)) ?? [p]));
  }
  if (points.length > 1) all.push(points.at(-1) as Flat);
  return all;
}

/** A curve from the way to a corner over to the way from it, if there is room for one. */
function* bent(
  chart: Chart,
  a: Flat,
  p: Flat,
  b: Flat,
  isClosed: IsClosed,
): Bit<readonly Flat[] | undefined> {
  const la = Math.hypot(a.x - p.x, a.z - p.z);
  const lb = Math.hypot(b.x - p.x, b.z - p.z);
  const kind = chart.look(p.x, p.z)?.kind;
  for (const wide of [5, 3, 1.8, 1, 0.5]) {
    const cut = Math.min(wide, la / 2, lb / 2);
    if (cut < 0.2) return undefined;
    const toward = (q: Flat, long: number): Flat => ({
      x: p.x + ((q.x - p.x) / long) * cut,
      z: p.z + ((q.z - p.z) / long) * cut,
    });
    const [from, to] = [toward(a, la), toward(b, lb)];
    // The curve lies between the corner and the straight cut across it.
    const air = wide > 1 ? ROOMY : SNUG;
    if (kind && !(yield* chart.straight(from, to, { kind, air, isClosed }))) {
      continue;
    }
    return Array.from({ length: 9 }, (_, k): Flat => {
      const t = k / 8;
      const at = (u: number, v: number, w: number): number =>
        u * (1 - t) ** 2 + 2 * v * t * (1 - t) + w * t * t;
      return { x: at(from.x, p.x, to.x), z: at(from.z, p.z, to.z) };
    });
  }
  return undefined;
}
