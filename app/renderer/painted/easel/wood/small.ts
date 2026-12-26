// The small picture that leans in the grass: its plain frame, the grass at its foot, or
// the stakes on which it stands in water.

import type { Corners, Foot, Leaning, Plank, Spot } from "../furniture.ts";
import { type Blade, grassAt } from "./grass.ts";

/** Half the thickness of its frame. */
const THICK = 0.0085;
/** Where along its lower edge grass grows, and how many blades. */
const TUFTS = [
  [0.06, 9],
  [0.31, 5],
  [0.44, 10],
  [0.73, 6],
  [0.95, 8],
] as const;
const STAKES = [0.16, 0.84] as const;
/** Where it throws its shadow. */
const SHADOWS = [0.3, 0.72] as const;

/** A foot, and how wide its shadow is. */
export interface Shadow extends Foot {
  readonly wide: number;
}

const between = (a: Spot, b: Spot, share: number): Spot => [
  a[0] + (b[0] - a[0]) * share,
  a[1] + (b[1] - a[1]) * share,
  a[2] + (b[2] - a[2]) * share,
];

/** A spot along its lower edge, on the ground. */
function footAt({ corners, at }: Leaning, share: number, up = 0): Spot {
  const [x, , z] = between(corners[3], corners[2], share);
  return [x, at[1] + up, z];
}

export const smallGrass = (small: Leaning): Blade[] =>
  small.isWet
    ? []
    : TUFTS.flatMap(([share, many], i) =>
        grassAt([{ at: footAt(small, share), isWet: false }], {
          seed: 20 + i,
          many,
          reach: 0.045,
          high: 0.72,
        }),
      );

export const smallShadows = (small: Leaning): Shadow[] =>
  small.isWet
    ? STAKES.map((share) => ({
        at: footAt(small, share),
        isWet: true,
        wide: 0.05,
      }))
    : SHADOWS.map((share) => ({
        at: footAt(small, share, 0.004),
        isWet: false,
        wide: 0.12,
      }));

export const stakesOf = (small: Leaning): Plank[] =>
  small.isWet
    ? STAKES.map((share, i): Plank => {
        const [x, y, z] = footAt(small, share);
        return {
          from: [x, y + 0.13, z + 0.01],
          to: [x, y, z],
          half: 0.0075,
          grain: 2.3 + i,
          stands: true,
        };
      })
    : [];

/** Its corners once it has come up by so many meters, a little toward whoever points at it. */
export function raised(corners: Corners, up: number): Corners {
  const moved = ([x, y, z]: Spot): Spot => [x, y + up, z - 2.5 * up];
  const [a, b, c, d] = corners;
  return [moved(a), moved(b), moved(c), moved(d)];
}

/** The four pieces of its frame. Those across reach over the uprights. */
export function frameOf([a, b, c, d]: Corners): Plank[] {
  const piece = (from: Spot, to: Spot, grain: number, over = 0): Plank => {
    const long = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    return {
      from: between(from, to, -over / long),
      to: between(from, to, 1 + over / long),
      half: THICK,
      grain,
      stands: false,
    };
  };
  return [
    piece(d, a, 4.2),
    piece(c, b, 5.4),
    piece(a, b, 6.1, THICK),
    piece(d, c, 7.3, THICK),
  ];
}
