// What frost makes of a stone.

import type { Age } from "../form.ts";
import { type Stream, TAU, type Vec3, add, dot, scale } from "@gaia/numbers";
import { anyway, leaned, sunk, tipped } from "./group.ts";
import { block } from "./shapes.ts";
import {
  type Stone,
  highest,
  middleOf,
  moved,
  reachOf,
  split,
  tilted,
  turned,
} from "./stone.ts";

interface Broken {
  readonly stones: readonly Stone[];
  /** Points in the gaps, where a seed may lodge. */
  readonly clefts: readonly Vec3[];
}

/** A stone that is to break, and the way it opens. */
interface Opening {
  readonly s: Stone;
  readonly n: Vec3;
  readonly middle: Vec3;
  /** From its middle to its side along `n`. */
  readonly wide: number;
  readonly r: Stream;
}

const placeOn = ({ n, middle }: Opening, d: number, y = 0): Vec3 => [
  middle[0] + n[0] * d,
  y,
  middle[2] + n[2] * d,
];

const turnedAbout = (s: Stone, t: number, p: Vec3): Stone =>
  moved(turned(moved(s, scale(p, -1)), t), p);

/** Angular pieces that lie between `from` and `to` half widths out. */
const piecesOf = (
  opening: Opening,
  count: number,
  from: number,
  to: number,
): Stone[] =>
  Array.from({ length: count }, (_, i) => {
    const { n, wide, r } = opening;
    const f = r.fork(`piece ${i}`);
    const k = wide * f.range(0.14, 0.27);
    const p = placeOn(opening, f.range(from, to) * wide);
    const side = f.range(-0.8, 0.8) * wide;
    const size: Vec3 = [k, k * f.range(0.5, 0.8), k * f.range(0.6, 0.95)];
    const s = anyway(block(size, f, { chips: 4, rough: 0.35 }), f);
    return sunk(
      tipped(s, f, 0.2, 0.7),
      [p[0] + n[2] * side, p[2] - n[0] * side],
      0.24,
    );
  });

/** A half that has turned a little, leans out and has sunk where it leans. */
function slumped(
  s: Stone,
  opening: Opening,
  turn: number,
  tip: number,
  [about, out, down]: readonly [about: number, out: number, down: number],
): Stone {
  const { n, wide } = opening;
  const half = turnedAbout(s, turn, placeOn(opening, wide * about));
  return moved(leaned(half, n, tip, placeOn(opening, wide * 0.8)), [
    n[0] * wide * out,
    -tip * wide * down,
    n[2] * wide * out,
  ]);
}

/** One half leans away from a cleft. */
function leftAjar(opening: Opening): Broken {
  const { s, n, middle, wide, r } = opening;
  const x = r.range(-0.05, 0.3) * wide;
  const [stay, go] = split(s, placeOn(opening, x, middle[1]), n, 0.05 * wide);
  const tip = r.range(0.16, 0.3);
  const half = slumped(
    go,
    opening,
    r.range(-0.18, 0.18),
    tip,
    [0.6, 0.1, 0.35],
  );
  return {
    stones: [stay, half, ...piecesOf(opening, 2, 0.9, 1.35)],
    clefts: [placeOn(opening, x + 0.12 * wide, highest(s) * 0.45)],
  };
}

/** The joint steps where it met a bed: a stump stays, the low half has slumped and turned, the high half lies beyond it in the grass, and angular pieces lie between. */
function fallenOpen(opening: Opening): Broken {
  const { s, n, middle, wide, r } = opening;
  const bed = highest(s) * r.range(0.42, 0.6);
  const level: Vec3 = [r.range(-0.16, 0.16), 1, r.range(-0.16, 0.16)];
  const [low, high] = split(s, [middle[0], bed, middle[2]], level, 0.004);
  const x1 = r.range(0.05, 0.3) * wide;
  const x2 = x1 - r.range(0.25, 0.5) * wide;
  const [stump, slump] = split(low, placeOn(opening, x1), n, 0.03);
  const askew = add(n, [r.range(-0.3, 0.3), 0, r.range(-0.3, 0.3)]);
  const [crown, fallen] = split(high, placeOn(opening, x2, bed), askew, 0.02);
  const tip = r.range(0.22, 0.4);
  const half = slumped(
    slump,
    opening,
    r.range(-0.4, 0.4),
    tip,
    [0.7, 0.2, 0.4],
  );
  const lies = tilted(
    turned(moved(fallen, scale(middleOf(fallen), -1)), r.range(-0.7, 0.7)),
    [n[2], 0, -n[0]],
    r.pick([0.35, 2.8]) + r.range(-0.2, 0.2),
  );
  const away = placeOn(opening, wide * r.range(1.25, 1.5));
  const swing = r.range(-0.7, 0.7) * wide;
  const head = sunk(
    lies,
    [away[0] + n[2] * swing, away[2] - n[0] * swing],
    0.28,
  );
  return {
    stones: [stump, crown, half, head, ...piecesOf(opening, 3, 0.75, 1.5)],
    clefts: [
      placeOn(opening, x1 + 0.1 * wide, bed * 0.6),
      placeOn(opening, x2 + 0.2 * wide, bed),
    ],
  };
}

export function frosted(s: Stone, r: Stream, age: Age): Broken {
  const a = r.range(0, TAU);
  const n: Vec3 = [Math.sin(a), r.range(-0.12, 0.12), Math.cos(a)];
  const middle = middleOf(s);
  const wide = reachOf(s, n) - dot(middle, n);
  const opening = { s, n, middle, wide, r };
  return age < 4 ? leftAjar(opening) : fallenOpen(opening);
}
