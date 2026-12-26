// How much of a thing the trees, houses and signs before it hide from somebody who
// stands at a place.

import type { Sign, Thing } from "./land.ts";

/** How close one can come to the middle of a thing, and how far to each side it hides what is behind it. */
const ROOM: Readonly<Record<string, number>> = {
  home: 13.5,
  landmark: 17.5,
  tree: 4.8,
  rock: 4.5,
};
const HIDES: Readonly<Record<string, number>> = {
  home: 8.5,
  landmark: 11,
  rock: 2.6,
};
/** The radius of a tree's crown. */
const CROWN = 6.2;

/** Whether a thing is large enough to be in the way. */
export const isLarge = ({ kind }: Thing): boolean => kind in ROOM;

/** From where one looks which way, one meter long, how far the thing is, and how far it reaches to each side in shares of that. */
export interface Look {
  readonly x: number;
  readonly z: number;
  readonly dx: number;
  readonly dz: number;
  readonly far: number;
  readonly half: number;
}

/** Where something lies as seen from there. */
interface Off {
  readonly far: number;
  readonly ahead: number;
  /** To the side, the left being less than 0. */
  readonly side: number;
}
function offFrom(look: Look, { x, z }: { x: number; z: number }): Off {
  const [dx, dz] = [x - look.x, z - look.z];
  return {
    far: Math.hypot(dx, dz),
    ahead: dx * look.dx + dz * look.dz,
    side: dx * look.dz - dz * look.dx,
  };
}

/** The share of the thing's width that lies behind something, with what is a little more than all where it is much wider. */
function covered({ half }: Look, at: number, broad: number): number {
  const both = Math.min(at + broad, half) - Math.max(at - broad, -half);
  return (1.3 * Math.max(0, both)) / (2 * half);
}

/** A tree hides with its crown. One that stands close by fills the picture with trunk and branches, and under a crown leaves hang before the eye. */
function behindTree(
  look: Look,
  { far, ahead, side }: Off,
  scale: number,
): number {
  const under = 1.6 * Math.max(0, 1 - far / (CROWN * 1.45 * scale));
  if (ahead < 1.5 || ahead > look.far - 3) return under;
  const at = side / ahead;
  const isClose = far < 11 * scale && Math.abs(at) < 0.65;
  return (
    under +
    covered(look, at, (CROWN * scale) / ahead) +
    (isClose ? 0.5 * (1 - far / (11 * scale)) : 0)
  );
}

/** How much a thing hides, or undefined where one would stand in it. */
export function behindThing(
  look: Look,
  { x, z, kind, scale }: Thing,
): number | undefined {
  const off = offFrom(look, { x, z });
  const isTree = kind === "tree";
  const room = (ROOM[kind] as number) * scale * (isTree ? 0.75 : 1);
  if (off.far < room) return undefined;
  if (isTree) return behindTree(look, off, scale);
  const isBetween = off.ahead > 0 && off.ahead < look.far - 4;
  const wide = (HIDES[kind] as number) * scale;
  return isBetween && Math.abs(off.side) < wide ? 1.2 : 0;
}

/** A sign is small, but it stands beside the ways where one arrives: none right before the eye, and none before the thing. */
export function behindSign(look: Look, sign: Sign): number | undefined {
  const { half = 0.9 } = sign;
  const { far, ahead, side } = offFrom(look, sign);
  if (far < half + 1.5) return undefined;
  if (ahead < 1 || ahead > look.far - 3) return 0;
  const at = side / ahead;
  const isClose = ahead < 8 && Math.abs(at) < 0.65;
  return (
    covered(look, at, half / ahead) + (isClose ? 0.4 * (1 - ahead / 8) : 0)
  );
}
