// The grass at the foot of whatever stands in it: tufts of a few blades, uneven as in
// a meadow.

import { drawsFrom } from "@gaia/numbers";
import { AHEAD, type Foot, type Spot } from "../furniture.ts";
import { type Screen, onScreen, pixelsOf } from "./screen.ts";

export interface Blade {
  readonly root: Spot;
  /** How far its tip leans to the side, and how high it is. */
  readonly lean: number;
  readonly tall: number;
  /** Half its width at the root. */
  readonly wide: number;
  /** A number of its own, from 0 to 1. */
  readonly own: number;
}

export interface Growth {
  readonly seed: number;
  /** Blades at a foot, about. */
  readonly many: number;
  /** Meters to each side in which they stand. */
  readonly reach: number;
  /** How high they are, against those at the easel. */
  readonly high: number;
}
export const AT_EASEL: Growth = { seed: 7, many: 22, reach: 0.105, high: 1 };

/** The leg behind has less room, and less grass. */
const BEHIND = 0.6;

/** Grass round feet, those farther up first. No grass grows on a lake. */
export function grassAt(
  feet: readonly Foot[],
  { seed, many, reach, high }: Growth,
): Blade[] {
  const draw = drawsFrom(seed);
  return feet.flatMap(({ at: [x, y, z], isWet }, i) => {
    if (isWet) return [];
    const room = i === 2 ? BEHIND : 1;
    const count = Math.round(room * many * (0.75 + draw() * 0.5));
    const tufts = Array.from({ length: 2 + Math.floor(draw() * 2.5) }, () => ({
      at: (draw() * 2 - 1) * reach * room,
      size: 0.5 + draw() * 0.7,
    }));
    // One always stands right before the foot.
    tufts.push({ at: 0.004, size: 0.62 });
    return Array.from({ length: count }, (): Blade => {
      const tuft = tufts[
        Math.floor(draw() * tufts.length)
      ] as (typeof tufts)[0];
      const off = (draw() + draw() - 1) * 0.026;
      return {
        root: [x + tuft.at + off, y + 0.006 - draw() * 0.024, z - 0.012],
        lean: off * 1.1 + (draw() - 0.5) * 0.04,
        tall: high * tuft.size * (0.026 + draw() * draw() * 0.062),
        wide: 0.0022 + draw() * 0.0026,
        own: draw(),
      };
    }).toSorted((a, b) => b.root[1] - a.root[1]);
  });
}

/** Pieces in which a blade bends. */
const PIECES = 6;

/** One height of a blade: its middle and half its width in pixels, and the way across it. */
interface Ring {
  readonly up: number;
  readonly x: number;
  readonly y: number;
  readonly wide: number;
}

function ringsOf({ root, lean, tall, wide }: Blade, screen: Screen): Ring[] {
  const [x, y, z] = root;
  return Array.from({ length: PIECES + 1 }, (_, i) => {
    const up = i / PIECES;
    const bent = up - 0.16 * up * up;
    const at = onScreen([x + lean * up * up, y + tall * bent, z], screen);
    return {
      up,
      x: (at[0] * screen.width) / 2,
      y: (at[1] * screen.height) / 2,
      wide: pixelsOf(wide * (1 - 0.8 * up ** 1.5), AHEAD + z, screen),
    };
  });
}

/** The corners of blades. A corner says how far up the blade it is, how far across, how sharp its edge is, where the land lies whose color it takes, and the blade's own number. */
export function bladeCorners(
  blades: readonly Blade[],
  screen: Screen,
): Float32Array {
  const { width, height } = screen;
  const corners = blades.flatMap((blade) => {
    const { root, own } = blade;
    if (AHEAD + root[2] < 0.1) return [];
    // Some are painted wet and some dry. Together they lead from the soft land to the sharp easel.
    const soft = ((0.8 + 1.9 * ((own * 7.31) % 1)) * height) / 900;
    const [landX, landY] = onScreen(root, screen);
    const rings = ringsOf(blade, screen);
    const at = (i: number, side: -1 | 1): number[] => {
      const { up, x, y, wide } = rings[i] as Ring;
      const before = rings[Math.max(0, i - 1)] as Ring;
      const after = rings[Math.min(PIECES, i + 1)] as Ring;
      const [dx, dy] = [after.x - before.x, after.y - before.y];
      const long = Math.hypot(dx, dy) || 1;
      const half = wide + soft;
      return [
        ((x + (side * half * dy) / long) * 2) / width,
        ((y - (side * half * dx) / long) * 2) / height,
        up,
        side,
        half / (2 * soft),
        (landX + 1) / 2,
        (landY + 1) / 2 + 0.02,
        own,
      ];
    };
    return Array.from({ length: PIECES }, (_, i) => {
      const [a, b, c, d] = [at(i, -1), at(i, 1), at(i + 1, -1), at(i + 1, 1)];
      return [...a, ...b, ...c, ...c, ...b, ...d];
    }).flat();
  });
  return new Float32Array(corners);
}
