import { TAU, smooth } from "@gaia/numbers";
import type { Draw } from "../beds/chance.ts";
import { reachOf } from "./growth.ts";
import type { Mass } from "./grow.ts";
import type { Tint } from "./leafing.ts";

/** What care, or the want of it, has done to a crown. */
export interface Fate {
  /** The share of masses with no leaves any more, and the leaves left on the rest. */
  readonly lost: number;
  readonly full: number;
  /** How many dead limbs have broken off short, and the share of masses turning before their time. */
  readonly torn: number;
  readonly turning: number;
  /** 0 when it dies from the top, 1 when one whole side has gone. */
  readonly lopsided?: number;
}

/** Normalized 3D ellipsoid separation between two crown masses; < 1 means they touch or overlap. */
function ellipsoidGap(a: Mass, b: Mass): number {
  const rx = Math.max(0.01, a.r[0] + b.r[0]);
  const ry = Math.max(0.01, a.r[1] + b.r[1]);
  const dx = (a.c[0] - b.c[0]) / rx;
  const dy = (a.c[1] - b.c[1]) / ry;
  const dz = (a.c[2] - b.c[2]) / rx;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/** Finds connected components of living crown masses by 3D ellipsoid adjacency. */
function livingComponents(
  masses: readonly Mass[],
  dead: ReadonlySet<number>,
): readonly (readonly number[])[] {
  const seen = new Set<number>();
  const components: number[][] = [];
  const isAlive = (i: number): boolean =>
    !dead.has(i) && (masses[i] as Mass).full > 0;
  for (let start = 0; start < masses.length; start++) {
    if (!isAlive(start) || seen.has(start)) continue;
    const group: number[] = [];
    const queue = [start];
    seen.add(start);
    while (queue.length > 0) {
      const i = queue.pop() as number;
      group.push(i);
      const cur = masses[i] as Mass;
      for (let j = 0; j < masses.length; j++) {
        if (seen.has(j) || !isAlive(j)) continue;
        if (ellipsoidGap(cur, masses[j] as Mass) >= 0.92) continue;
        seen.add(j);
        queue.push(j);
      }
    }
    components.push(group);
  }
  return components;
}

const isLowCore = (mass: Mass, H: number): boolean =>
  mass.c[1] <= 0.56 * H && reachOf(mass.c) <= mass.r[0] * 1.15;

function isDetachedIsland(
  group: readonly number[],
  masses: readonly Mass[],
  largest: number,
  H: number,
): boolean {
  if (group.some((i) => isLowCore(masses[i] as Mass, H))) return false;
  if (group.length === 1) return true;
  const lowestY = Math.min(...group.map((i) => (masses[i] as Mass).c[1]));
  return group.length < largest && lowestY > 0.5 * H;
}

/** Prunes isolated living masses and detached upper islands so no floating apex puff survives alone or as an unanchored pair. */
function pruneIsolated(
  masses: readonly Mass[],
  order: readonly { readonly i: number }[],
  dead: Set<number>,
  H: number,
  lost: number,
): void {
  const components = livingComponents(masses, dead);
  if (components.length === 0) return;
  const largest = Math.max(...components.map((group) => group.length));
  for (const group of components) {
    if (!isDetachedIsland(group, masses, largest, H)) continue;
    for (const i of group) dead.add(i);
  }
  if (lost >= 1 || masses.some((mass, i) => !dead.has(i) && mass.full > 0)) {
    return;
  }
  const keeper = order
    .toReversed()
    .find(({ i }) => (masses[i] as Mass).full > 0);
  if (keeper !== undefined) dead.delete(keeper.i);
}

/** A crown dies from the top and from one side, never evenly. What is only tired turns from its tips on one side, mass by mass. */
export function wither(
  draw: Draw,
  masses: readonly Mass[],
  fate: Fate,
  H: number,
  to: Tint,
): readonly Mass[] {
  const { lost, turning, lopsided: lop = 0 } = fate;
  const ill = draw() * TAU;
  const turned = ill + 0.9 + 0.8 * draw();
  const side = ({ c }: Mass, way: number): number =>
    Math.cos(Math.atan2(c[2], c[0]) - way) * Math.min(1, (reachOf(c) / H) * 3);
  const order = masses
    .map((mass, i) => {
      const high = (mass.c[1] / H) * (1 - 0.42 * lop);
      const by = high + (0.48 + 0.75 * lop) * side(mass, ill) + 0.22 * draw();
      return { i, by };
    })
    .toSorted((a, b) => b.by - a.by);
  const dead = new Set(
    order.slice(0, Math.round(lost * order.length)).map(({ i }) => i),
  );
  if (dead.size > 0 || masses.some((mass) => mass.full <= 0)) {
    pruneIsolated(masses, order, dead, H, lost);
  }
  return masses.map((mass, i) => {
    const drift = 0.75 * side(mass, turned) + 0.6 * (mass.c[1] / H - 0.5);
    const share = turning * smooth(-0.25, 1.1, drift);
    const full = dead.has(i) ? 0 : mass.full * fate.full * (1 - 0.35 * share);
    const turns = share > 0.03 && mass.turn === undefined;
    return { ...mass, full, ...(turns ? { turn: { to, share } } : {}) };
  });
}
