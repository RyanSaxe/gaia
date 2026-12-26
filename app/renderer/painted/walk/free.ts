// Where somebody stands when something was built in their place, or when the land doesn't
// reach as far as that any more.

import { type Flat, type Ground, hasRoom, isSteep } from "./ground.ts";

/** Meters between two rings on which free ground is looked for, and the farthest one. */
const STEP = 0.3;
const FAR = 60;
/** Water this deep in meters is no place to be set down in. */
const DEEP = 0.9;
/** Meters adrift where the current begins. */
const ADRIFT = 42;
/** Meters past the counted end of the land that somebody can still climb. */
const CLIMBED = 1.5;

const isDeep = (ground: Ground, { x, z }: Flat): boolean => {
  const floor = ground.floor(x, z);
  return (ground.water(x, z, floor) ?? floor) - floor > DEEP;
};

/** Whether nobody could have come to a place by themselves. */
const isOutside = (ground: Ground, at: Flat): boolean =>
  isDeep(ground, at)
    ? ground.adrift(at.x, at.z) > ADRIFT
    : ground.beyond(at.x, at.z) > CLIMBED;

/** How far a direction leads aside from straight ahead or back. */
const aside = (angle: number): number => Math.abs(Math.sin(angle));

/** The angles of a ring, those first that lie straight behind or ahead of somebody who looks that way: there is the way they came by, or were taking. */
function around(yaw: number, count: number): readonly number[] {
  const all = Array.from(
    { length: count },
    (_, i) => (i / count) * Math.PI * 2,
  );
  return all.toSorted((a, b) => aside(a) - aside(b)).map((own) => own + yaw);
}

/** The place itself if a body has room there, or else the nearest that has, or nothing if there is none within `FAR` meters. Whoever swims may go on swimming. */
export function freeNear(
  ground: Ground,
  at: Flat,
  yaw: number,
): Flat | undefined {
  if (!isOutside(ground, at) && hasRoom(ground, at.x, at.z)) return at;
  for (let far = STEP; far < FAR; far += STEP) {
    const count = Math.max(8, Math.round((Math.PI * 2 * far) / STEP));
    for (const angle of around(yaw, count)) {
      const x = at.x + Math.sin(angle) * far;
      const z = at.z + Math.cos(angle) * far;
      if (isDeep(ground, { x, z }) || isOutside(ground, { x, z })) continue;
      if (isSteep(ground, x, z)) continue;
      if (hasRoom(ground, x, z)) return { x, z };
    }
  }
  return undefined;
}
