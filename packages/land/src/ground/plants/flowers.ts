// Wildflowers. They grow in bunches: one part is a bunch of heads, 0.34 meters from
// its heart to its rim, and another the leaves they stand in.

import {
  MARK,
  type Planter,
  R,
  type Sheet,
  type Stroke,
  Strokes,
  TINT,
  sheet,
} from "@gaia/forms";
import { type Vec3, cross, lerp, oneOf } from "@gaia/numbers";
import { type Draw, UP } from "../../relief/stones.ts";
import type { Flower } from "../covers.ts";
import { blade } from "./grass.ts";
import { type At, LEAN, ROUND, planned, put } from "./put.ts";

/** One flower while it is painted. */
interface Head {
  readonly p: Vec3;
  readonly lean: readonly [x: number, z: number];
  /** Shifts the value of all of it. */
  readonly light: number;
  readonly flex: number;
}

/** A petal of a cup, in the size of the whole flower. */
interface Petal {
  readonly rise: number;
  readonly dir: Vec3;
  readonly w: number;
  readonly h: number;
  readonly tone: number;
  readonly lift: number;
  readonly row?: number;
}

/** How a cup is seen: its broad petals, which stay for as far as the flower is seen, and what shows only close by. */
interface Cup {
  readonly face: number;
  readonly broad: readonly Petal[];
  readonly inner: readonly Petal[];
}

/** The lifts of what lies over a petal and over that. */
const [OVER, TOP] = [0.008, 0.025];

/** Each cup turns its own way: most are open, some are seen from the side or from behind, and a few are still buds. */
function cupOf(kind: number, up: Vec3, across: Vec3, along: Vec3): Cup {
  if (kind < 0.5) {
    return {
      face: 0.45,
      broad: [
        { rise: 0, dir: across, w: 0.92, h: 0.98, tone: -0.03, lift: 0 },
        { rise: 0, dir: along, w: 0.86, h: 0.94, tone: 0.05, lift: 0 },
      ],
      inner: [
        { rise: -0.03, dir: across, w: 0.5, h: 0.62, tone: -0.1, lift: OVER },
        {
          rise: -0.04,
          dir: along,
          w: 0.17,
          h: 0.2,
          tone: -0.15,
          lift: TOP,
          row: R.lily,
        },
      ],
    };
  }
  const green = { lift: TOP, row: R.moss } as const;
  if (kind < 0.74) {
    return {
      face: 0.85,
      broad: [
        { rise: 0.12, dir: up, w: 0.62, h: 1.12, tone: 0.06, lift: 0 },
        { rise: -0.1, dir: up, w: 0.6, h: 1, tone: -0.05, lift: OVER },
      ],
      inner: [
        { rise: -0.12, dir: up, w: 0.4, h: 0.3, tone: -0.1, lift: TOP },
        { rise: -0.58, dir: up, w: 0.2, h: 0.3, tone: 0.2, ...green },
      ],
    };
  }
  if (kind < 0.86) {
    return {
      face: 0.6,
      broad: [
        { rise: 0, dir: across, w: 0.84, h: 0.98, tone: -0.08, lift: 0 },
        { rise: 0.04, dir: along, w: 0.8, h: 0.9, tone: -0.02, lift: 0 },
      ],
      inner: [
        { rise: -0.06, dir: up, w: 0.44, h: 0.3, tone: -0.12, lift: OVER },
        { rise: -0.1, dir: across, w: 0.15, h: 0.19, tone: 0.24, ...green },
      ],
    };
  }
  return {
    face: 0.9,
    broad: [
      { rise: -0.1, dir: up, w: 0.46, h: 0.42, tone: -0.04, lift: 0 },
      { rise: 0.12, dir: up, w: 0.26, h: 0.24, tone: -0.02, lift: 0 },
    ],
    inner: [
      {
        rise: -0.2,
        dir: up,
        w: 0.4,
        h: 0.42,
        tone: 0.04,
        lift: OVER,
        row: R.moss,
      },
      { rise: -0.14, dir: up, w: 0.24, h: 0.12, tone: 0.14, ...green },
    ],
  };
}

/** A poppy or a buttercup, about `size` meters from its middle to its rim. */
function cup(
  { bloom, inner }: Posy,
  draw: Draw,
  { p: [x, y, z], lean: [lx, lz], light, flex }: Head,
  size: number,
): void {
  const kind = draw();
  const a = draw() * ROUND;
  const look: Vec3 = [0.62 * Math.cos(a), 0.8, 0.62 * Math.sin(a)];
  const across: Vec3 = [-Math.sin(a), 0, Math.cos(a)];
  const up: Vec3 = [lx + 0.5 * (draw() - 0.5), 1, lz + 0.5 * (draw() - 0.5)];
  const of = cupOf(kind, up, across, cross(across, look));
  const lay = (to: Strokes, petals: readonly Petal[]): void => {
    for (const { rise, dir, w, h, tone, lift, row = TINT } of petals) {
      to.add({
        p: [x, y + rise * size, z],
        n: look,
        dir,
        w: w * size,
        h: h * size,
        mark: MARK.dab,
        row,
        tone: tone + light,
        face: of.face,
        lift,
        seed: draw(),
        flex,
      });
    }
  };
  lay(bloom, of.broad);
  lay(inner, of.inner);
}

/** A bunch while it is painted: its leaves, its petals, and what of them shows only close by. */
interface Posy extends Pick<Sheet, "grass" | "bloom"> {
  readonly inner: Strokes;
}

/** How many flowers are in a whole bunch. */
export const bunchOf = ({ form }: Flower): number =>
  form === "spire" ? 9 : 12;
/** Bunches differ by so many flowers. */
const STEP = 3;

/** Every flower stands in its own leaves, so a drift has a green body and is never loose dots on a lawn. */
function leafOf(
  { grass }: Posy,
  draw: Draw,
  f: Flower,
  [x, z]: readonly [number, number],
  tall: number,
): void {
  const isLow = f.form === "star";
  const a = draw() * ROUND;
  const long =
    (isLow ? 0.028 + 0.8 * f.size : 0.05 + 0.13 * tall) *
    (0.7 + 0.6 * draw()) *
    1.35;
  const rise = isLow ? 0.25 : 0.7 + 0.9 * draw();
  const [c, s] = [Math.cos(a), Math.sin(a)];
  grass.add({
    row: TINT,
    p: [x + c * long * 0.8, 0.015 + long * rise * 0.55, z + s * long * 0.8],
    n: UP,
    dir: [c, rise, s],
    w: long,
    h: long * (isLow ? 0.75 : 0.42),
    mark: isLow ? oneOf([MARK.leaves, MARK.birch], draw) : MARK.streak,
    tone: -0.07 + 0.07 * draw(),
    face: isLow ? 0.25 : 0.6,
    seed: draw(),
    flex: 0.012,
  });
}

/** One petal, or one small flower of a head. */
interface Touch {
  readonly p: Vec3;
  readonly w: number;
  readonly mark: number;
  readonly tone: number;
  readonly face: number;
  readonly wide?: number;
}

/** The heads of one flower that is not a cup. */
function headOf(
  draw: Draw,
  { form }: Flower,
  { p: [x, y, z], lean: [lx, lz] }: Head,
  [tall, s]: readonly [tall: number, size: number],
  petal: (touch: Touch) => void,
): void {
  switch (form) {
    case "star":
      petal({ p: [x, y, z], w: s, mark: MARK.petal, tone: -0.06, face: 0.55 });
      break;
    case "daisy":
      petal({ p: [x, y, z], w: s, mark: MARK.petal, tone: -0.05, face: 0.6 });
      break;
    case "bell":
      for (let j = 0; j < 3; j++) {
        petal({
          p: [
            x + lx * 0.06 * j + (draw() - 0.5) * 0.02,
            y - j * tall * 0.13,
            z + (draw() - 0.5) * 0.03,
          ],
          w: s * (0.75 + 0.15 * j),
          mark: MARK.blot2,
          tone: -0.08 + 0.03 * draw(),
          face: 0.8,
          wide: 0.75,
        });
      }
      break;
    case "cloud":
      for (let j = 0; j < 5; j++) {
        petal({
          p: [
            x + (draw() - 0.5) * s * 2.4,
            y + (draw() - 0.5) * s * 0.7,
            z + (draw() - 0.5) * s * 2.4,
          ],
          w: s * (0.5 + 0.4 * draw()),
          mark: oneOf([MARK.dots, MARK.birch], draw),
          tone: -0.1 + 0.05 * draw(),
          face: 0.45,
        });
      }
      break;
    case "spire":
      for (let j = 0; j < 9; j++) {
        const t = j / 9;
        petal({
          p: [
            x + (draw() - 0.5) * s * 1.2 - lx * tall * 0.35 * (1 - t),
            tall * (0.55 + 0.5 * t),
            z + (draw() - 0.5) * s * 1.2 - lz * tall * 0.35 * (1 - t),
          ],
          w: s * lerp(1.15, 0.42, t),
          mark: oneOf([MARK.clump, MARK.dots], draw),
          tone: -0.12 + 0.07 * t + 0.04 * draw(),
          face: 0.8,
        });
      }
      break;
    case "cup":
  }
}

/** Half the width of the stalk under a head that is no cup, in meters. */
const STALK = 0.008;

function posyOf(draw: Draw, f: Flower, many: number): Posy {
  const { grass, bloom } = sheet();
  const to: Posy = { grass, bloom, inner: new Strokes() };
  for (let i = 0; i < many; i++) {
    const out = 0.34 * Math.sqrt(draw());
    const way = draw() * ROUND;
    const root = [out * Math.cos(way), out * Math.sin(way)] as const;
    const tall = f.tall * (0.75 + 0.45 * draw());
    const s = f.size * 1.42 * (0.75 + 0.5 * draw()) * 1.25;
    const lx = LEAN.x * 0.35 + (draw() - 0.5) * 0.3;
    const lz = LEAN.z * 0.35 + (draw() - 0.5) * 0.3;
    const y = tall * 0.95;
    const flex = tall * 0.12;
    const light = (draw() - 0.5) * 0.07;
    const sky: Vec3 = [
      -0.3 + 0.4 * (draw() - 0.5),
      0.85,
      0.35 + 0.3 * (draw() - 0.5),
    ];
    const head: Head = {
      p: [root[0] + lx * tall, y, root[1] + lz * tall],
      lean: [lx, lz],
      light,
      flex,
    };
    leafOf(to, draw, f, root, tall);
    if (f.form === "cup") {
      const own = f.size * 1.78 * lerp(0.7, 1.2, draw());
      cup(to, draw, head, own);
      blade(to, draw, {
        p: [root[0], 0, root[1]],
        long: y - own * 0.35,
        lean: [lx, lz],
        tone: -0.03,
        thin: 0.02,
        flex,
      });
      continue;
    }
    const long = y - s * 0.35;
    blade(to, draw, {
      p: [root[0], 0, root[1]],
      long,
      lean: [lx, lz],
      tone: -0.16,
      thin: STALK / long,
      flex,
    });
    headOf(draw, f, head, [tall, s], ({ p, w, mark, tone, face, wide = 1 }) =>
      bloom.add({
        p,
        n: sky,
        dir: [1, 0.05, 0.2],
        w: w * wide,
        h: w * 0.8,
        mark,
        row: TINT,
        tone: tone + light,
        face,
        seed: draw(),
        flex,
      }),
    );
  }
  return to;
}

/** Puts down a bunch of one flower. `key` names it: its cover and its place in that cover's list. Bunches of fewer flowers are parts of their own: a part that shows only a share of its marks would lose the stalk of one flower and the head of another. */
export function bunch(
  planter: Planter,
  key: string,
  f: Flower,
  { look, full }: { readonly look: number; readonly full: number },
  at: At,
  petals: number,
): void {
  const many = STEP * Math.max(1, Math.round((full * bunchOf(f)) / STEP));
  const name = `${key}-${many}`;
  const of = (): Posy =>
    planned(`${name}:of`, look, (draw) => posyOf(draw, f, many));
  const leaves = (): readonly Stroke[] => of().grass.all;
  put(planter, "grass", `${name}-leaf`, look, leaves, at);
  const petal: At = { ...at, light: [-0.3, 0.85, 0.35], own: 0.3, row: petals };
  put(planter, "bloom", name, look, () => of().bloom.all, petal);
  if (f.form !== "cup") return;
  // The heart and the green of a cup fade before they are a dot of a pixel or two.
  const inner = { ...petal, stem: 0.0065 };
  put(planter, "bloom", `${name}-in`, look, () => of().inner.all, inner);
}
