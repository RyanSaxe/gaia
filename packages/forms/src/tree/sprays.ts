// What a crown is painted with: whole sprays of leaves, and a few broad dabs
// under them that hold a mass together before any leaf is drawn on it.

import { TAU, type Vec3, along, dot, oneOf, scale } from "@gaia/numbers";
import { type Draw, strayed } from "../beds/chance.ts";
import { SUNUP } from "../paint/light.ts";
import { MARK, type Mark } from "../paint/marks.ts";
import { MOST, TINT } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { FACES, anyVariant, faced } from "./faces.ts";
import type { Growth } from "./growth.ts";
import type { Leafing } from "./leafing.ts";

/** Plain in the mass of a crown, with a few broad dabs behind it. Stray where it stands out alone. Near where a person meets it. */
export type Kind = "plain" | "stray" | "near";

export interface Leaves {
  readonly p: Vec3;
  /** The way out of the crown, and the light all of it takes. */
  readonly d: Vec3;
  readonly light: Vec3;
  /** Half its width, and about how many marks it shows. */
  readonly wide: number;
  readonly count: number;
  readonly row: number;
  readonly tone: number;
}

interface Spray extends Leaves {
  /** Half the size of a dab. */
  readonly dab: number;
  /** How far its edge hangs, in meters. */
  readonly hang: number;
}

type Brush = Pick<Leafing, "marks" | "long" | "needle">;

/** Any place in a flattened ball a unit wide, with more of them near its skin. */
function within(draw: Draw, much: number): Vec3 {
  const k = much * draw() ** 0.45;
  const h = draw() * TAU;
  const v = 1 - 2 * draw();
  const w = Math.sqrt(1 - v * v);
  return [Math.cos(h) * w * k, v * k * 0.62, Math.sin(h) * w * k];
}

/** A broad quiet dab behind a spray that faces `d`. */
function backing(draw: Draw, d: Vec3, { long, needle }: Brush): Mark {
  const o = within(draw, 0.6);
  const mark = oneOf([MARK.birch, MARK.ragged], draw);
  const out = outward(draw, d, o);
  return {
    p: along(o, d, -0.35),
    n: normalized(along(scale(d, 0.8), strayed(draw, 0.35, 0.35, 0.35), 1)),
    dir: needle ? out : fallen(draw),
    w: 1.52 * long,
    h: 1.52 / long,
    mark,
    row: TINT,
    tone: -0.055 + (draw() - 0.5) * 0.012,
    face: 0.6,
    seed: draw(),
    flex: 0.012,
  };
}

/** The way a needle stands on a spray that faces `d`. */
const outward = (draw: Draw, d: Vec3, o: Vec3): Vec3 => [
  d[0] + o[0] * 0.9,
  0.35 + 0.5 * draw(),
  d[2] + o[2] * 0.9,
];
/** Any way, but more often down. */
const fallen = (draw: Draw): Vec3 => [
  draw() - 0.5,
  draw() - 0.75,
  draw() - 0.5,
];

/** Near the eye needles are long slivers and never chips. */
function sliver(mark: number): readonly [long: number, wide: number] {
  return [1.35, mark === MARK.streak ? 0.26 : 0.6];
}

/** One dab of a spray that faces `d`. */
function dab(
  draw: Draw,
  d: Vec3,
  { marks, long, needle }: Brush,
  isNear: boolean,
): Mark {
  const o = within(draw, 1);
  const rise = dot(o, SUNUP);
  const mark = oneOf(marks, draw);
  const out = outward(draw, d, o);
  const size = isNear ? 0.8 + 0.5 * draw() : 0.7 + 0.6 * draw();
  const [w, h] = isNear && needle ? sliver(mark) : [1, 1];
  return {
    p: o,
    n: normalized(along(scale(d, 0.78), strayed(draw, 0.42, 0.42, 0.42), 1)),
    dir: needle ? out : fallen(draw),
    w: size * long * w,
    h: (size / long) * h,
    mark,
    row: TINT,
    tone:
      (isNear ? -0.02 + 0.055 * rise : 0.085 * rise) + (draw() - 0.5) * 0.012,
    face: 0.6,
    seed: draw(),
    flex: 0.012,
  };
}

function brushOf({ marks, long, needle }: Brush, isNear: boolean): Brush {
  if (!isNear) return { marks, long, needle };
  const fine = [MARK.ragged, MARK.streak, MARK.streak];
  return { marks: needle ? fine : [MARK.birch], long, needle };
}

/** One spray of leaves. In its own space it is one unit from the middle to the edge and its dabs are about one unit long, so its size is its width and its mark the size of a dab. */
export function spray(
  { planter, crown }: Growth,
  draw: Draw,
  kind: Kind,
  leaves: Brush,
  at: Spray,
): void {
  const { variant, turn } = faced(at.d, draw);
  const isNear = kind === "near";
  const brush = brushOf(leaves, isNear);
  const d = FACES[variant] as Vec3;
  const more = Math.sqrt(Math.max(1, at.count / MOST));
  const needles = brush.needle ? " needles" : "";
  planter.paint.part(
    `spray ${kind} ${brush.marks.join(" ")} ${brush.long}${needles}`,
    variant,
    (marks, own) => {
      const behind = kind === "plain" ? MOST * 0.2 : 0;
      for (let j = 0; j < MOST; j++) {
        const isBehind = j < behind;
        marks.add(
          isBehind ? backing(own, d, brush) : dab(own, d, brush, isNear),
        );
      }
    },
    {
      bag: crown,
      p: at.p,
      turn,
      size: at.wide,
      mark: at.dab * more,
      full: Math.min(1, at.count / MOST),
      row: at.row,
      tone: at.tone,
      light: at.light,
      own: 0.07,
      sag: at.hang / (at.wide * at.wide),
    },
  );
}

const BODY = 12;

interface Body extends Omit<Leaves, "d"> {
  readonly dab: number;
}

/** A few broad quiet dabs from inside a crown. Where a person looks into it from below, `isLow`, they are small and double. */
export function body(
  { planter, crown }: Growth,
  draw: Draw,
  { isLow, needle }: { readonly isLow: boolean; readonly needle: boolean },
  { p, light, wide, dab: mark, count, row, tone }: Body,
): void {
  const lowKey = needle ? "body low needles" : "body low";
  const low = needle ? MARK.ragged : MARK.birch;
  const broad = [MARK.birch, MARK.leaves, MARK.ragged];
  planter.paint.part(
    isLow ? lowKey : "body",
    anyVariant(draw),
    (marks, own) => {
      for (let i = 0; i < BODY; i++) {
        const y = 1 - (2 * (i + own())) / BODY;
        const a = i * 2.39996 + own();
        const e = Math.sqrt(1 - y * y);
        const k = (0.35 + 0.65 * own()) ** 0.5;
        const o: Vec3 = [Math.cos(a) * e * k, y * k * 0.6, Math.sin(a) * e * k];
        const q = 0.8 + 0.5 * own();
        marks.add({
          p: o,
          n: o,
          dir: strayed(own, 1, 1, 1),
          w: q,
          h: q * 0.8,
          mark: isLow ? low : oneOf(broad, own),
          row: TINT,
          tone: 0.06 * dot(o, SUNUP),
          face: 0.7,
          seed: own(),
          flex: 0.012,
        });
      }
    },
    {
      bag: crown,
      p,
      turn: (draw() - 0.5) * 0.8,
      size: wide,
      mark,
      full: Math.min(1, count / BODY),
      row,
      tone,
      light,
      own: 0.3,
    },
  );
}
