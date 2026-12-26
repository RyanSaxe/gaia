// The mountains round a land, as a painter composes them. Places are in kilometers
// from the middle of the land.

import { type Stream, TAU, lerp } from "@gaia/numbers";

export type Point = readonly [x: number, z: number, height: number];
/** A line with a fall on both sides. */
export type Crest = readonly [from: Point, to: Point];

/** Where it stands, how far it reaches, and the crests that run down from its summit. */
export interface Mountain {
  readonly x: number;
  readonly z: number;
  readonly reach: number;
  readonly crests: readonly Crest[];
}

interface Summit {
  readonly x: number;
  readonly z: number;
  readonly high: number;
  /** How broad the mountain is against its height, 1 as usual. */
  readonly broad: number;
}

/** Where each stretch of a crest ends: how far out, and how high, as shares of the summit's height. */
type Falls = readonly (readonly [out: number, height: number])[];

/**
 * A mountain as a painter blocks it in: a summit, two unequal shoulders along the
 * skyline, and one crest that comes down toward us and parts the light from the shade.
 * Every crest falls by steps, so the outline never ends in a cone or a thumb.
 */
function mountain(d: Stream, { x, z, high, broad }: Summit): Mountain {
  const toUs = Math.atan2(-z, -x);
  const side = d.pick([-1, 1]);
  const crests: Crest[] = [];
  const arm = (way: number, falls: Falls): void => {
    let from: Point = [x, z, high];
    let turned = way;
    for (const [out, height] of falls) {
      const to: Point = [
        from[0] + Math.cos(turned) * out * high * broad,
        from[1] + Math.sin(turned) * out * high * broad,
        height * high,
      ];
      crests.push([from, to]);
      from = to;
      turned += d.range(-0.55, 0.55);
    }
  };
  // The long shoulder dips and rises again before it falls away, and the short one drops sooner. On some mountains it holds its height and runs on as a wall, on others it falls at once and leaves a horn.
  const isWall = d.next() < 0.35;
  const dip = isWall ? d.range(0.78, 0.86) : d.range(0.62, 0.74);
  arm(toUs + side * d.range(1.25, 1.6), [
    [d.range(0.13, 0.19), d.range(0.87, 0.92)],
    [d.range(0.22, 0.3), dip],
    [
      isWall ? d.range(0.4, 0.65) : d.range(0.2, 0.32),
      dip + d.range(0.02, 0.08),
    ],
    [d.range(0.5, 0.7), d.range(0.34, 0.46)],
    [0.7, 0.02],
  ]);
  arm(toUs - side * d.range(1.2, 1.75), [
    [d.range(0.09, 0.14), d.range(0.87, 0.92)],
    [d.range(0.18, 0.26), d.range(0.68, 0.76)],
    [d.range(0.4, 0.6), d.range(0.42, 0.56)],
    [0.8, 0.02],
  ]);
  arm(toUs + d.range(-0.5, 0.5), [
    [d.range(0.3, 0.42), d.range(0.6, 0.72)],
    [d.range(0.4, 0.6), d.range(0.26, 0.36)],
    [0.6, 0.02],
  ]);
  arm(toUs + Math.PI + d.range(-0.6, 0.6), [[0.8, 0.4]]);
  return { x, z, reach: high * broad * 2.3, crests };
}

const GROUPS = 3;
/** Half of the way round, in radians, that is left open. */
const OPEN = 0.62;
/** Mountains in the farthest ridge. */
const RIDGE = 13;

/** Groups of unequal weight: one mountain leads, its neighbors lean toward it, and between groups the farthest ridge shows. `open` is the way in which the land lies open. */
export function mountainsOf(stream: Stream, open: number): Mountain[] {
  const all: Mountain[] = [];
  const put = (way: number, far: number, high: number, broad = 1): void => {
    const [x, z] = [Math.cos(way) * far, Math.sin(way) * far];
    const own = stream.fork(`mountain ${all.length}`);
    all.push(mountain(own, { x, z, high, broad }));
  };
  const span = TAU - OPEN * 2;
  for (let group = 0; group < GROUPS; group++) {
    const middle = (group + 0.5 + stream.range(-0.16, 0.16)) / GROUPS;
    const way = open + OPEN + middle * span;
    const lead = group === 0 ? 1 : stream.range(0.62, 0.92);
    const side = stream.pick([-1, 1]);
    const far = stream.range(8.8, 10.6);
    put(way, far, 2.5 * lead);
    put(
      way + side * stream.range(0.2, 0.28),
      far + stream.range(0.2, 1.4),
      1.8 * lead,
    );
    put(
      way - side * stream.range(0.26, 0.36),
      far + stream.range(-0.2, 1.2),
      1.4 * lead,
      1.1,
    );
    put(
      way + side * stream.range(0.46, 0.56),
      far + stream.range(0.4, 1.8),
      1.25 * lead,
      1.15,
    );
    put(
      way - side * stream.range(0.54, 0.68),
      far + stream.range(0.6, 2),
      0.95 * lead,
      1.2,
    );
  }
  // Across the open side, which is often a sea, stands one more group. It is near enough to keep its rock and its shaded side, and off to one hand, so the middle of the view stays open.
  const hand = stream.pick([-1, 1]);
  const over = open + hand * stream.range(0.24, 0.36);
  put(over, stream.range(10.8, 11.8), stream.range(1.75, 2.1));
  put(
    over + hand * stream.range(0.2, 0.28),
    stream.range(11, 12.4),
    stream.range(1.2, 1.5),
    1.1,
  );
  put(
    over - hand * stream.range(0.16, 0.22),
    stream.range(12, 13),
    stream.range(1, 1.3),
    1.15,
  );
  const turn = stream.range(0, 1);
  for (let i = 0; i < RIDGE; i++) {
    const way = ((i + turn + stream.range(-0.25, 0.25)) / RIDGE) * TAU;
    const low = Math.cos(way - open) > 0.75 ? 0.45 : 1;
    put(way, stream.range(18, 21), lerp(1.7, 3.2, stream.next()) * low, 1.15);
  }
  return all;
}
