// What the boughs of a fir are painted with. In the space of each part x runs
// from the bough, or from the stem, to the tip.

import { type Vec3, add, along, mix, oneOf, scale, sub } from "@gaia/numbers";
import { type Draw, UP } from "../beds/chance.ts";
import { R } from "../paint/light.ts";
import { MARK, type Mark } from "../paint/marks.ts";
import { type Place, TINT } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { laid } from "../shrub/sow.ts";
import { anyVariant, laidAlong } from "./faces.ts";
import { type Growth, sizeOf } from "./growth.ts";

const NEEDLES = 24;
const FROND = 32;
const SHADE = 24;

export interface Bough {
  readonly p: Vec3;
  /** The way it grows, and how far. */
  readonly way: Vec3;
  readonly long: number;
  /** About how many marks it has. */
  readonly count: number;
  readonly light: Vec3;
  readonly tone: number;
}

const placed = ({ p, way, long, light, tone }: Bough): Omit<Place, "bag"> => ({
  p,
  turn: laidAlong(way, UP),
  size: long,
  light,
  tone,
});

/** Needle `j` of a twig that hangs by `sag`. Some hang below it. */
function needle(draw: Draw, j: number, sag: number): Mark {
  const u = ((j + draw()) / NEEDLES) ** 0.8;
  const e = j % 2 === 0 ? -1 : 1;
  const isUnder = draw() < 0.3;
  const w = (0.75 + 0.5 * draw()) * (1 - 0.25 * u);
  const isBroad = draw() < 0.48;
  const low = isUnder ? (0.2 + 0.45 * draw()) * 0.07 : 0.35 * 0.055 * w;
  return {
    p: [u, -sag * u * (0.45 + 0.55 * u) - low, e * w * 0.05],
    n: [0, 0, e],
    dir: [1, -0.25 - 0.4 * sag - (isUnder ? 0.4 : 0), e * 0.75],
    w: w * (isBroad ? 1.4 : 1.55),
    h: w * (isBroad ? 0.62 : 0.3),
    mark: isBroad ? MARK.ragged : MARK.streak,
    row: isUnder ? R.deep : TINT,
    tone: (isUnder ? -0.06 : 0.01 + 0.045 * u) + (draw() - 0.5) * 0.016,
    face: 0.72,
    seed: draw(),
    flex: 0.012,
  };
}

interface Twig extends Bough {
  readonly row: number;
  /** Half the size of a needle dab. */
  readonly mark: number;
}

/** One twig of a fir with the needles that stand along it. */
export function firTwig({ planter }: Growth, draw: Draw, at: Twig): void {
  for (let left = Math.max(2, at.count); left > 0; left -= NEEDLES) {
    planter.paint.part(
      "fir twig",
      anyVariant(draw),
      (marks, own) => {
        const sag = 0.29 + 0.1 * own();
        for (let j = 0; j < NEEDLES; j++) marks.add(needle(own, j, sag));
      },
      {
        ...placed(at),
        bag: "canopy",
        mark: at.mark,
        full: Math.min(1, left / NEEDLES),
        row: at.row,
        own: 0.2,
      },
    );
  }
}

/** The bent line of a frond, and the way it runs. */
interface Rib {
  readonly on: (u: number) => Vec3;
  readonly run: (u: number) => Vec3;
}

function ribOf(draw: Draw): Rib {
  const sag = 0.2 + 0.2 * draw();
  const bend = (draw() - 0.5) * 0.16;
  const on = (u: number): Vec3 => [
    u,
    -sag * u * (0.35 + 0.65 * u),
    4 * bend * u * (1 - u),
  ];
  const run = (u: number): Vec3 =>
    normalized(sub(on(Math.min(1, u + 0.05)), on(Math.max(0, u - 0.05))));
  return { on, run };
}

/** A sliver of needle on side `e` of a frond, or at its tip. */
function sliver(
  draw: Draw,
  { on, run }: Rib,
  u: number,
  e: -1 | 0 | 1,
  tone: number,
): Mark {
  const way = scale(run(u), e === 0 ? 1 : 0.8);
  const aim = normalized(add(way, [0, -0.1 + 0.2 * (draw() - 0.5), e * 0.72]));
  const long = 0.1 * (1 - 0.55 * u ** 1.5) * (0.85 + 0.3 * draw());
  const wide = 0.2 + 0.12 * draw();
  return {
    p: along(on(u), aim, 0.85 * long),
    n: [0.3 * (draw() - 0.5), 0, 0.5 * e],
    dir: aim,
    w: long,
    h: long * wide,
    mark: MARK.streak,
    row: TINT,
    tone: tone + (draw() - 0.5) * 0.025,
    face: 0.35,
    seed: draw(),
    flex: 0.012,
  };
}

function frondMarks(draw: Draw): readonly Mark[] {
  const rib = ribOf(draw);
  const { on, run } = rib;
  const wood = [0, 1, 2].map((i): Mark => {
    const [a, b] = [on(i / 3.3), on((i + 1) / 3.3)];
    const way = sub(b, a);
    return {
      p: mix(a, b, 0.5),
      n: [0, 0, 0],
      dir: normalized(way),
      w: sizeOf(way) * 0.8,
      h: 0.014 * (1 - 0.25 * i),
      mark: MARK.streak,
      row: R.deep,
      tone: -0.12,
      face: 0.6,
      seed: draw(),
      flex: 0.012,
    };
  });
  const needles = [sliver(draw, rib, 0.96, 0, 0.03)];
  for (let j = 10; j >= 0; j--) {
    for (const e of [-1, 1] as const) {
      const u = (j + 0.2 + 0.4 * draw()) / 11.4;
      needles.push(sliver(draw, rib, u, e, 0.05 * (j / 10) - 0.015));
    }
  }
  // Broad soft dabs beneath hold the feather together from farther off.
  const shade = Array.from({ length: 6 }, (_, j): Mark => {
    const u = 0.08 + 0.16 * j;
    const e = j % 2 === 0 ? -1 : 1;
    return {
      p: add(on(u), [0, -0.02, 0.045 * e * (1 - u)]),
      n: [0, 0, 0],
      dir: add(run(u), [0, 0, 0.3 * e]),
      w: 0.19 * (1 - 0.35 * u),
      h: 0.068 * (1 - 0.45 * u),
      mark: MARK.ragged,
      row: j < 3 ? R.deep : TINT,
      tone: -0.06 + 0.05 * u,
      face: 0.3,
      seed: draw(),
      flex: 0.012,
    };
  });
  return [...wood, ...shade, ...needles];
}

/** A twig of a fir that a person stands beside: a green rod with slivers of needle in close pairs along it, longest where it leaves the bough, so the whole is one feather. */
export function frond(
  { planter }: Growth,
  draw: Draw,
  bag: "canopy" | "leaves",
  at: Bough & { readonly row: number },
): void {
  planter.paint.part(
    "fir frond",
    anyVariant(draw),
    (marks, own) => {
      for (const mark of laid(frondMarks(own))) marks.add(mark);
    },
    {
      ...placed(at),
      bag,
      full: Math.min(1, at.count / FROND),
      row: at.row,
      own: 0.35,
    },
  );
}

/** The shade under a bough of a fir, in a few broad ragged dabs. They are what is left of it from far away. */
export function firShade(
  { planter }: Growth,
  draw: Draw,
  at: Bough & { readonly mark: number },
): void {
  planter.paint.part(
    "fir shade",
    anyVariant(draw),
    (marks, own) => {
      for (let i = 0; i < SHADE; i++) {
        // The golden step spreads any share of them along the whole bough.
        const t = 0.08 + 0.8 * ((i * 0.6180339887 * 7 + 0.3 * own()) % 1);
        const z = (i % 3) - 1 + 0.5 * (own() - 0.5);
        const fan = Math.sin(Math.PI * Math.min(1, 0.16 + 0.76 * t));
        const o = (0.44 * fan + 0.03) * 0.52;
        const q = (0.15 + 0.05 * own()) * (1 - 0.35 * t);
        marks.add({
          p: [t, 0.24 * t ** 3 - Math.abs(z) * o * 0.22 - 0.025, z * o],
          n: [0, 0, 0],
          dir: [1, -0.35, z * 0.8],
          w: q * 1.2,
          h: q * 0.56,
          mark: oneOf([MARK.ragged, MARK.ragged, MARK.birch], own),
          row: R.deep,
          tone: 0.12 * (t - 0.5),
          face: 0.8,
          seed: own(),
          flex: 0.01,
        });
      }
    },
    {
      ...placed(at),
      bag: "canopy",
      mark: at.mark,
      full: Math.min(1, at.count / SHADE),
      own: 0,
    },
  );
}
