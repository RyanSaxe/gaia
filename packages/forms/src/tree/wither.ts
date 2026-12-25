import { TAU, smooth } from "@gaia/numbers";
import { type Draw, gapOf } from "../beds/chance.ts";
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
      const high = (mass.c[1] / H) * (1 - 0.7 * lop);
      const by = high + (0.55 + 0.9 * lop) * side(mass, ill) + 0.25 * draw();
      return { i, by };
    })
    .toSorted((a, b) => b.by - a.by);
  const dead = new Set(
    order.slice(0, Math.round(lost * order.length)).map(({ i }) => i),
  );
  const isAlive = (mass: Mass, i: number): boolean =>
    !dead.has(i) && mass.full > 0;
  // A mass that has lost all its neighbors would hang in the sky by itself, so its limb dies too.
  const isAlone = (mass: Mass, i: number): boolean =>
    reachOf(mass.c) > mass.r[0] * 1.1 &&
    !masses.some(
      (other, j) =>
        j !== i &&
        isAlive(other, j) &&
        gapOf(other.c, mass.c) < 0.85 * (other.r[0] + mass.r[0]),
    );
  if (dead.size > 0) {
    for (const [i, mass] of masses.entries()) {
      if (isAlive(mass, i) && isAlone(mass, i)) dead.add(i);
    }
  }
  return masses.map((mass, i) => {
    const drift = 0.75 * side(mass, turned) + 0.6 * (mass.c[1] / H - 0.5);
    const share = turning * smooth(-0.25, 1.1, drift);
    const full = dead.has(i) ? 0 : mass.full * fate.full * (1 - 0.35 * share);
    const turns = share > 0.03 && mass.turn === undefined;
    return { ...mass, full, ...(turns ? { turn: { to, share } } : {}) };
  });
}
