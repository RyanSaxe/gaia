// Long grass: brushes of it over a plot, the dead straw in it and the seed heads that
// rise out of it.

import {
  MARK,
  type Planter,
  type Sheet,
  type Stroke,
  TINT,
  sheet,
} from "@gaia/forms";
import { clamp, lerp, oneOf } from "@gaia/numbers";
import { type Draw, UP } from "../../relief/stones.ts";
import { type Clump, clumpAt } from "../dice.ts";
import {
  type At,
  LEAN,
  type Ladder,
  ROUND,
  TINTED,
  UPRIGHT,
  put,
} from "./put.ts";

/** One brush of blades. */
interface Brush {
  readonly x: number;
  readonly z: number;
  /** Half its height, and its width as a share of that. */
  readonly half: number;
  readonly wide: number;
  readonly tone: number;
  /** How high its middle lies, as a share of half its height. */
  readonly deep: number;
  /** How steep the ground is. There it stands deeper, so its lower corner never hangs in the air. */
  readonly pitch: number;
}

/** One upright brush of blades, its foot a little under the ground. */
const tuft = (
  to: Sheet,
  draw: Draw,
  { x, z, half, wide, tone, deep, pitch }: Brush,
): void =>
  to.grass.add({
    row: TINT,
    p: [x, half * (deep - 0.2 * wide * pitch), z],
    n: UP,
    dir: UPRIGHT,
    w: half * wide * (draw() < 0.5 ? -1 : 1),
    h: half,
    mark: MARK.tuft,
    tone,
    face: 1,
    seed: draw(),
    flex: 0.16 * half,
  });

/** One blade that springs from a place and leans along x and z. */
interface Blade {
  readonly p: readonly [number, number, number];
  readonly long: number;
  readonly lean: readonly [x: number, z: number];
  readonly tone: number;
  /** Its width as a share of its length. */
  readonly thin: number;
  readonly row?: number;
  /** How far the wind moves it, in meters. */
  readonly flex?: number;
}

/** How far the wind moves a blade of so many meters. What sits on a blade sways as far, or it would hang in the air beside it. */
export const swayOf = (long: number): number => long * 0.1;

export const blade = (
  to: Pick<Sheet, "grass">,
  draw: Draw,
  {
    p: [x, y, z],
    long,
    lean: [lx, lz],
    tone,
    thin,
    row = TINT,
    flex = swayOf(long),
  }: Blade,
): void =>
  to.grass.add({
    p: [x + lx * long * 0.5, y + long * 0.42, z + lz * long * 0.5],
    n: UP,
    dir: [lx, 0.9, lz],
    w: long * 0.56,
    h: long * thin,
    mark: MARK.streak,
    row,
    tone,
    face: 0.9,
    seed: draw(),
    flex,
  });

/** How light a tussock is: dark where it meets its neighbors, light on the crown and on the side toward the sun. */
export const formOf = ({ heart, dx, dz, key }: Clump): number =>
  lerp(-0.085, 0.045, heart) +
  0.07 * (-0.74 * dx + 0.67 * dz) +
  0.05 * (key - 0.5);

const ladder = (low: number, ratio: number, steps: number): Ladder => ({
  at: (step) => low * ratio ** step,
  of: (height): ReturnType<Ladder["of"]> => {
    const step = Math.round(
      clamp(Math.log(height / low) / Math.log(ratio), 0, steps - 1),
    );
    return { step, size: clamp(height / (low * ratio ** step), 0.8, 1.25) };
  },
});

/** Meters from one large tuft to the next. */
export const SITE = 0.62;
/** How many looks grass has. */
export const LOOKS = 12;
const HEIGHTS = ladder(0.05, 1.25, 10);

/** ripe: pale grass over cool green. deep: summer meadow, full of long blades. thin: all shorter grass. */
export type Stand = "ripe" | "deep" | "thin";
const SHEAVES: Readonly<Record<Stand, number>> = {
  ripe: 1.1,
  deep: 0.75,
  thin: 0.22,
};
/** How steep the ground is that a part of long grass is painted for: level, sloping or steep. */
const PITCHES = [
  { key: "", under: 0.25, pitch: 0.08 },
  { key: "-sloping", under: 0.65, pitch: 0.42 },
  { key: "-steep", under: Infinity, pitch: 0.95 },
] as const;

interface Long {
  readonly stand: Stand;
  /** Whether rain has laid it over. */
  readonly isLaid: boolean;
  /** Whether it stands apart at the edge of a bank, where a dark tussock would be a stamp on the lawn. */
  readonly isThinned: boolean;
  readonly slope: number;
  /** How many sites it covers along each side. */
  readonly sites: 1 | 2;
  /** Half its height, in meters. */
  readonly height: number;
}

/** What one part of long grass is painted by. */
interface Growing extends Omit<Long, "slope" | "sites"> {
  readonly pitch: number;
  /** Where in the field of tussocks it stands, and which field that is. */
  readonly far: number;
  readonly own: number;
}

/** A place in a part of long grass where a brush grows. */
interface Root {
  readonly x: number;
  readonly z: number;
  /** The tussock it belongs to. */
  readonly clump: Clump;
  /** How tall it grows, and how light it is. */
  readonly h: number;
  readonly shape: number;
}

function rootAt(
  draw: Draw,
  { isThinned, height, far, own }: Growing,
  [x, z]: readonly [number, number],
  isLarge: boolean,
): Root | undefined {
  const clump = clumpAt(x + far, z + far, 0.95, own);
  const h =
    height *
    lerp(0.6, 1.2, clump.heart) *
    (0.8 + 0.4 * draw()) *
    1.14 *
    (isLarge ? 1.14 : 0.95);
  const form = formOf(clump);
  // A large brush this short would stand on the lawn as a little dark crown, near or far.
  if (h < (isLarge ? 0.1 : 0.03)) return undefined;
  return { x, z, clump, h, shape: isThinned ? Math.max(-0.01, form) : form };
}

/** One long blade out of a brush. */
function spray(
  to: Sheet,
  draw: Draw,
  { x, z, clump, h, shape }: Root,
  {
    long,
    thin,
    down,
  }: Pick<Blade, "long" | "thin"> & { readonly down: number },
): void {
  const a = draw() * ROUND;
  const b = 0.12 + 0.34 * draw();
  blade(to, draw, {
    p: [x + Math.cos(a) * h * 0.2, -0.03, z + Math.sin(a) * h * 0.2],
    long: long * (0.75 + 0.6 * draw()),
    lean: [
      Math.cos(a) * b + 0.5 * clump.dx + LEAN.x * 0.5 * down,
      Math.sin(a) * b + 0.5 * clump.dz + LEAN.z * 0.5 * down,
    ],
    tone: shape + 0.03 * (draw() - 0.5),
    thin,
  });
}

/** The brush itself. The short ones stand in the shade of the tall, but a low brush on its own is never darker than the ground, or it reads as a stamp. Very tall brushes would stand out like cut card, so single blades carry their height. */
function brushOn(
  to: Sheet,
  draw: Draw,
  { x, z, h, shape }: Root,
  { stand, pitch }: Growing,
  broad: number,
): void {
  const isRipe = stand === "ripe";
  tuft(to, draw, {
    x,
    z,
    half: Math.min(h, 0.2),
    wide: (0.85 + 0.4 * draw()) * broad,
    tone:
      Math.max(shape, h > 0.16 ? -1 : -0.02) +
      0.02 * (draw() - 0.5) +
      (isRipe ? 0.05 : 0),
    deep: isRipe ? 0.4 : 0.48,
    pitch,
  });
  // Ripe grass is pale only at its tips. A cooler brush stands deep between it, and the pale blades rise out of that.
  if (!isRipe || draw() >= 0.45) return;
  const wide = (1.2 + 0.4 * draw()) * broad;
  const tone = -0.07 + shape;
  tuft(to, draw, { x, z, half: h * 0.74, wide, tone, deep: 0.4, pitch });
}

/** A brush at one place of a part of long grass, with a blade or two in it. A large one stands on every site and small ones between. */
function growAt(
  draw: Draw,
  by: Growing,
  at: readonly [number, number],
  isLarge: boolean,
  [large, small]: readonly [Sheet, Sheet],
): void {
  const root = rootAt(draw, by, at, isLarge);
  if (root === undefined) return;
  const { h } = root;
  const down = by.isLaid ? 2.1 : 1;
  if (!isLarge) {
    if (h < 0.1) spray(small, draw, root, { long: h * 1.8, thin: 0.15, down });
    else brushOn(small, draw, root, by, 1.55);
    return;
  }
  brushOn(large, draw, root, by, 1);
  if (h > 0.2) spray(large, draw, root, { long: h * 1.9, thin: 0.07, down });
  footOf(small, draw, at[0], at[1], h);
}

/** The foot of a brush is one flat line. A low touch of the ground's own paint stands before it, so the brush rises out of the earth. */
function footOf(to: Sheet, draw: Draw, x: number, z: number, h: number): void {
  const a = draw() * 3.14;
  const wide = h * 0.62;
  const w = wide * (0.32 + 0.3 * draw());
  to.grass.add({
    ...TINTED,
    p: [x + Math.cos(a) * wide * 0.45, w * 0.08, z + Math.sin(a) * wide * 0.45],
    n: UP,
    dir: UPRIGHT,
    w,
    h: w * (0.4 + 0.3 * draw()),
    mark: oneOf([MARK.ragged, MARK.leaves], draw),
    face: 0.9,
    lift: wide * 0.5,
    seed: draw(),
  });
}

/** Long blades that spring from one root as a sheaf and lean one way. */
function sheaf(
  to: Sheet,
  draw: Draw,
  { stand, isLaid, height }: Growing,
  side: number,
): void {
  const x = (draw() - 0.5) * side;
  const z = (draw() - 0.5) * side;
  const way = (draw() - 0.5) * 1.6;
  const lie = 0.5 + 0.7 * draw() + (isLaid ? 1.1 : 0);
  const [cos, sin] = [Math.cos(way), Math.sin(way)];
  const lx = (LEAN.x * cos - LEAN.z * sin) * lie;
  const lz = (LEAN.x * sin + LEAN.z * cos) * lie;
  const many = Math.round((15 + 8 * draw()) * 0.2);
  for (let i = 0; i < many; i++) {
    const a = draw() * ROUND;
    const d = 0.2 * Math.sqrt(draw());
    const b = d * 1.6;
    blade(to, draw, {
      p: [x + Math.cos(a) * d, -0.02, z + Math.sin(a) * d],
      long: height * 2 * (0.6 + 0.65 * draw()),
      lean: [lx + Math.cos(a) * b, lz + Math.sin(a) * b],
      tone: 0.05 + 0.12 * (draw() - 0.35) * (1 - 2 * d),
      thin: ((stand === "ripe" ? 0.045 : 0.06) + 0.05 * draw() * draw()) * 1.8,
    });
  }
}

/** Large brushes and small ones over a square of so many sites. */
function grown(draw: Draw, long: Long, pitch: number): readonly Stroke[] {
  const { sites, stand, height } = long;
  const side = sites * SITE;
  const own = Math.floor(draw() * 1e6);
  const by: Growing = { ...long, pitch, own, far: draw() * 40 };
  const bags = [sheet(), sheet()] as const;
  const sown = (gap: number, share: number, isLarge: boolean): void => {
    const many = side / gap;
    const whole = Math.max(1, Math.round(many));
    const wide = side / whole;
    const keep = share * (many / whole) ** 2;
    for (let i = 0; i < whole; i++) {
      for (let j = 0; j < whole; j++) {
        const x = (i + draw()) * wide - side / 2;
        const z = (j + draw()) * wide - side / 2;
        if (draw() < keep) growAt(draw, by, [x, z], isLarge, bags);
      }
    }
  };
  sown(SITE, 1, true);
  sown(0.27, 0.23, false);
  const [large, small] = bags;
  const sheaves =
    SHEAVES[stand] * side * side * 0.907 * (sites === 1 ? 1.2 : 1);
  for (let left = sheaves; left > 0; left--) {
    if (draw() > left) break;
    sheaf(large, draw, by, side);
  }
  const all = [...large.grass.all, ...small.grass.all];
  if (all.length > 0) return all;
  // Nothing here may be empty, however short.
  blade(small, draw, {
    p: [0, -0.03, 0],
    long: height * 1.6,
    lean: [LEAN.x * 0.5, LEAN.z * 0.5],
    tone: -0.01,
    thin: 0.15,
  });
  return small.grass.all;
}

/** Long grass over a square of sites. It is the only grass there is: from afar the same tufts stand, with the smallest of them gone. */
export function bank(planter: Planter, long: Long, look: number, at: At): void {
  const { stand, isLaid, isThinned, slope, sites, height } = long;
  const { step, size } = HEIGHTS.of(height);
  const steep = PITCHES.find((p) => slope < p.under) ?? PITCHES[2];
  const key = [
    sites === 2 ? "bank" : "tuft",
    `-${stand}`,
    isLaid ? "-laid" : "",
    isThinned ? "-thinned" : "",
    steep.key,
  ].join("");
  put(
    planter,
    "grass",
    key,
    step * LOOKS + look,
    (draw) => grown(draw, { ...long, height: HEIGHTS.at(step) }, steep.pitch),
    { ...at, size },
  );
}

/** Dead blades among the green, two from one root, over a square of two by two sites. A whole pale brush would burn like a flame there. */
export function straws(
  planter: Planter,
  height: number,
  look: number,
  at: At,
): void {
  const { step, size } = HEIGHTS.of(height);
  const make = (draw: Draw): readonly Stroke[] => {
    const to = sheet();
    const side = 2 * SITE;
    for (let i = 0; i < 9; i++) {
      const x = (draw() - 0.5) * side;
      const z = (draw() - 0.5) * side;
      const h = HEIGHTS.at(step) * (0.75 + 0.6 * draw()) * 1.2;
      for (let j = 0; j < 2; j++) {
        const a = draw() * ROUND;
        const b = 0.12 + 0.34 * draw();
        blade(to, draw, {
          p: [x + Math.cos(a) * h * 0.2, -0.03, z + Math.sin(a) * h * 0.2],
          long: h * 2 * (0.75 + 0.6 * draw()),
          lean: [
            Math.cos(a) * b + LEAN.x * 0.5,
            Math.sin(a) * b + LEAN.z * 0.5,
          ],
          tone: 0.03 * (draw() - 0.5),
          thin: 0.075,
        });
      }
    }
    return to.grass.all;
  };
  const variant = step * LOOKS + look;
  put(planter, "grass", "straw", variant, make, { ...at, size });
}

/** How many seed heads stand over a square of two by two sites. */
export const HEADS = 12;
const STEMS = ladder(0.12, 1.3, 8);

/** Seed heads: a hair of a stem and a soft plume, bent by the same wind. */
export function seeds(
  planter: Planter,
  height: number,
  look: number,
  at: At,
): void {
  const { step, size } = STEMS.of(height);
  const make = (draw: Draw): readonly Stroke[] => {
    const to = sheet();
    const side = 2 * SITE;
    const turn = draw() * 6;
    for (let i = 0; i < HEADS; i++) {
      const a = turn + i * 2.4;
      const d = 0.56 * side * Math.sqrt((((i * 5) % HEADS) + draw()) / HEADS);
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      const tall = STEMS.at(step) * (0.83 + 0.34 * draw());
      const lx = LEAN.x * (0.3 + 0.7 * draw()) + (draw() - 0.5) * 0.3;
      const lz = LEAN.z * (0.3 + 0.7 * draw()) + (draw() - 0.5) * 0.3;
      const stem = { p: [x, 0, z], long: tall, lean: [lx, lz] } as const;
      blade(to, draw, { ...stem, tone: 0.01, thin: 0.018 });
      for (const j of [0, 2]) {
        const t = 0.82 + 0.07 * j;
        const w = tall * (0.07 - 0.009 * j) * 1.5;
        to.grass.add({
          row: TINT,
          p: [x + lx * tall * t, tall * t * 0.86, z + lz * tall * t],
          n: UP,
          dir: [lx + (draw() - 0.5) * 0.7, 0.9, lz + (draw() - 0.5) * 0.7],
          w,
          h: w * 0.4,
          mark: MARK.streak,
          tone: 0.07 + 0.05 * draw(),
          face: 0.9,
          seed: draw(),
          flex: tall * 0.12,
        });
      }
    }
    return to.grass.all;
  };
  const variant = step * LOOKS + look;
  put(planter, "grass", "seeds", variant, make, { ...at, size });
}
