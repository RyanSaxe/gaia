// How a tree divides. Its crown is planned first, as masses of leaves. Then every
// mass is joined to the nearest wood that could carry it, so limbs gather into
// boughs and boughs into a stem, and each is as thick as what it carries.

import {
  TAU,
  type Vec3,
  add,
  clamp,
  dot,
  lerp,
  scale,
  sub,
} from "@gaia/numbers";
import { type Draw, gapOf } from "../beds/chance.ts";
import { times } from "../crowns/lobes.ts";
import { type Line, fork, pointOn, wayOn } from "../lines.ts";
import { reachOf, sizeOf } from "./growth.ts";
import type { Lobe, Tint, Turning } from "./leafing.ts";

export interface Mass {
  readonly c: Vec3;
  /** Half its width and half its height. */
  readonly r: readonly [across: number, up: number];
  /** The share of its leaves it still has. 0 is a dead limb. */
  readonly full: number;
  readonly tint?: Tint;
  readonly turn?: Turning;
}

export interface Stem {
  readonly line: Line;
  readonly kids: Bough[];
}
/** A limb, which leaves its parent a share `at` of the way along. */
export interface Bough extends Stem {
  readonly mass: Mass;
  readonly parent: Wood;
  readonly at: number;
}
export type Wood = Stem | Bough;

export const isBough = (wood: Wood): wood is Bough => "parent" in wood;

/** Whether nothing that grows from it bears leaves any more. */
export const isDead = (wood: Wood): boolean =>
  (!isBough(wood) || wood.mass.full <= 0) && wood.kids.every(isDead);

/** All the wood a place on a limb carries. */
const load = (wood: Wood, t: number): number =>
  (isBough(wood) ? wood.mass.r[0] ** 2 : 0.12) * (1 - 0.55 * t) +
  wood.kids.reduce((sum, kid) => sum + (kid.at > t ? load(kid, 0) : 0), 0);

export interface Habit {
  /** Where on a stem the lowest limb may leave, as a share of its length. */
  readonly from: number;
  /** How much limbs arch and wander. */
  readonly lift: number;
  readonly sway: number;
  /** How strongly they prefer to leave the stem itself, below 1, or one another, above 1. */
  readonly stem: number;
  /** How far a limb rises against its reach where it leaves: 1 is 45 degrees. */
  readonly rise: number;
}

/** How thick a place on a limb is, by the share of the way along. */
export type Thick = (t: number) => number;

/** The wood of a tree, once it has divided. */
export interface Frame {
  readonly stems: readonly Stem[];
  readonly boughs: readonly Bough[];
  /** How thick a limb is along it. It shrinks smoothly past each fork and runs out to a twig. */
  readonly thickness: (wood: Wood) => Thick;
}

/** The wood that would carry a mass best, and where along it. */
function carrier(
  woods: readonly Wood[],
  { c }: Mass,
  habit: Habit,
): { readonly wood: Wood; readonly t: number } {
  let best = { wood: woods[0] as Wood, t: 0 };
  let least = Infinity;
  for (const wood of woods) {
    const isLimb = isBough(wood);
    const [from, to] = isLimb ? [0.22, 0.8] : [habit.from, 0.97];
    for (let i = 0; i <= 12; i++) {
      const t = lerp(from, to, i / 12);
      const away = sub(c, pointOn(wood.line, t));
      const d = sizeOf(away);
      const bend = dot(wayOn(wood.line, t), away) / d;
      const wrong = Math.max(0, habit.rise * reachOf(away) - away[1]);
      const turned = 1 + 0.55 * Math.max(0, 0.65 - bend);
      const cost = d * (isLimb ? 1 : habit.stem) * turned + 0.75 * wrong;
      if (cost >= least) continue;
      least = cost;
      best = { wood, t };
    }
  }
  return best;
}

/** Joins masses to stems. The stoutest stem gets the girth asked for. */
export function grow(
  draw: Draw,
  lines: readonly Line[],
  masses: readonly Mass[],
  habit: Habit,
  girth: number,
): Frame {
  const stems: Stem[] = lines.map((line) => ({ line, kids: [] }));
  const boughs: Bough[] = [];
  const heart = pointOn(lines[0] as Line, 0.4);
  const order = masses.toSorted(
    (a, b) => gapOf(a.c, heart) - gapOf(b.c, heart),
  );
  for (const mass of order) {
    const { wood, t } = carrier([...stems, ...boughs], mass, habit);
    const { lift, sway } = habit;
    const line = fork(draw, wood.line, t, mass.c, { lift, sway, steps: 24 });
    const bough = { line, mass, parent: wood, at: t, kids: [] };
    wood.kids.push(bough);
    boughs.push(bough);
  }
  const most = Math.max(...stems.map((stem) => load(stem, 0)));
  const scaled = girth / Math.sqrt(most);
  const known = new Map<Wood, Thick>();
  return {
    stems,
    boughs,
    thickness: (wood): Thick => {
      const had = known.get(wood);
      if (had !== undefined) return had;
      const own = thicknessOf(wood, scaled);
      known.set(wood, own);
      return own;
    },
  };
}

function thicknessOf(wood: Wood, scaled: number): Thick {
  const at = Array.from({ length: 21 }, (_, i) =>
    Math.sqrt(load(wood, i / 20)),
  );
  const soft = at.map((_, i) => {
    let sum = 0;
    for (let k = -2; k <= 2; k++) sum += at[clamp(i + k, 0, 20)] as number;
    return sum / 5;
  });
  return (t) => {
    const f = clamp(t) * 20;
    const i = Math.min(19, Math.trunc(f));
    const thick = lerp(soft[i] as number, soft[i + 1] as number, f - i);
    return scaled * thick * (0.06 + 0.94 * (1 - t) ** 0.55);
  };
}

/** Opens a mass into lobes over its upper side, so a crown has big shapes, then middle ones, then sprays. */
export function lobesOf(
  draw: Draw,
  { c, r, full, tint, turn }: Mass,
  count: number,
  tight = 0.56,
): Lobe[] {
  const bounded = Math.min(tight, 0.58);
  const big: Vec3 = [r[0], r[1], r[0]];
  const first = draw() * TAU;
  const all = {
    m: c,
    ...(tint === undefined ? {} : { tint }),
    ...(turn === undefined ? {} : { turn }),
  };
  const out: Lobe[] = [{ ...all, c, r: scale(big, 0.82), full }];
  for (let i = 1; i < count; i++) {
    const y =
      lerp(0.5, -0.25, (i - 1) / Math.max(1, count - 2)) +
      (draw() - 0.5) * 0.16;
    const a = first + i * 2.4 + (draw() - 0.5) * 0.45;
    const e = Math.sqrt(1 - y * y);
    const k = 0.45 + 0.18 * draw();
    const way: Vec3 = [Math.cos(a) * e, y, Math.sin(a) * e];
    const off = scale(times(way, big), bounded * (0.88 + 0.2 * draw()));
    out.push({
      ...all,
      c: add(off, c),
      r: scale(big, k),
      full: clamp(full * (0.78 + 0.44 * draw())),
    });
  }
  return out;
}
