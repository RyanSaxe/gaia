// The root plate of a tree that was blown over: a mat of earth that still holds
// the foot of the trunk, with roots that run from one into the other.

import {
  TAU,
  type Vec3,
  add,
  along,
  fbm,
  lerp,
  mix,
  oneOf,
  smooth,
} from "@gaia/numbers";
import { type Draw, UP } from "../beds/chance.ts";
import { type Limb, limbOf } from "../limb.ts";
import { curve, pointOn, wayOn } from "../lines.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { areaOf, bark, overWood } from "./bark.ts";
import { footFern } from "./bole.ts";
import { type Growth, atHeight, raised, timber } from "./growth.ts";
import { mossy } from "./moss.ts";
import { splinter } from "./weather.ts";

interface Lying {
  /** Where the trunk leaves its roots, the way it lies, and the way across it. */
  readonly base: Vec3;
  readonly way: Vec3;
  readonly side: Vec3;
  /** Half the thickness of the trunk. */
  readonly girth: number;
  readonly weight: number;
}

/** A plate while it is painted: how far it reaches, and any angle its rim starts from. */
interface Plate extends Lying {
  readonly reach: number;
  readonly lump: number;
}

/** The way out from the middle of a lying trunk at an angle from the upright. `side` is the way across it. */
export const spoke = (side: Vec3, b: number): Vec3 =>
  along([0, Math.cos(b), 0], side, Math.sin(b));

/** From a collar round the trunk to its broken outer face, in one skin, so nothing shows between them. */
function matOf({ base, way, girth: g, reach, lump }: Plate): Limb {
  const rim = (h: number): number =>
    0.8 +
    0.15 * Math.sin(h * 2 + lump) +
    0.12 * Math.sin(h * 3 + 2 * lump) +
    0.08 * Math.sin(h * 7 + lump);
  const swell = [0, 0.12, 0.6, 1, 0.95, 0.6, 0];
  const line = [0.95, 0.5, 0.26, 0.1, -0.06, -0.2, -0.26].map((o) =>
    along(base, way, o * g),
  );
  return limbOf(
    line,
    (t, h) => {
      const i = Math.round(t * 6);
      if (i === 0) return 0.8 * g;
      const uneven = fbm(
        Math.cos(h) * 3 + i * 0.7 + lump,
        Math.sin(h) * 3 + i,
        2,
      );
      const rough = 1 + 0.16 * (uneven - 0.5);
      const wide = lerp(g * 0.98, reach * rim(h), swell[i] as number);
      return rough * wide * (i === 6 ? 0.02 : 1);
    },
    {
      sides: 64,
      tone: (t, h) =>
        0.14 * (fbm(Math.cos(h) * 4 + t * 3 + lump, Math.sin(h) * 4, 3) - 0.5),
    },
  );
}

/** Grass that was torn up with the earth still grows along its upper rim, and ferns have moved in. */
function rimmed({ planter }: Growth, draw: Draw, plate: Plate): void {
  const { base, way, girth: g, weight, reach } = plate;
  const { grass } = planter.paint.bags;
  for (let i = 0; i < 40 + 30 * weight; i++) {
    const d = spoke(plate.side, (draw() + draw() - 1) * 1.35);
    const h = (0.05 + 0.06 * draw()) * (0.7 + 0.25 * weight);
    const off = g * (0.35 * draw() - 0.12);
    const p = along(along(base, d, reach * 0.8), way, off);
    grass.add({
      p: atHeight(p, p[1] + 0.5 * h),
      n: UP,
      dir: [0, 0, 0],
      w: h * (draw() < 0.5 ? -1.2 : 1.2),
      h,
      mark: MARK.tuft,
      row: R.lawn,
      tone: -0.08 + 0.04 * (draw() - 0.5),
      face: 1,
      seed: draw(),
      flex: 0.1 * h,
    });
  }
  for (let i = 0; i < 4 + 2 * weight; i++) {
    const d = spoke(plate.side, (draw() - 0.5) * 2.6);
    footFern(planter, draw, {
      p: along(along(base, d, reach * 0.78), way, 0.1 * g),
      size: (0.16 + 0.05 * weight) * (0.7 + 0.6 * draw()),
    });
  }
}

/** Clods and torn turf over the whole mat. All of one earth: only its value drifts, in broad hollows and rises, so that no clod stands out as a spot. */
function clods(of: Growth, mat: Limb, plate: Plate): void {
  const { girth: g, weight, lump } = plate;
  const { solids } = of.planter.paint.bags;
  const { surface } = mat;
  const per = (500 + 800 * weight) / Math.max(0.05, areaOf(surface));
  overWood(surface, per, 23, (p, n, draw, here) => {
    const [x, y, z] = p;
    if (y < -0.05) return;
    const w = g * (0.04 + 0.05 * draw());
    const at = (v: number): number => ((v * 2.2) / g) * 0.5;
    const hollow = fbm(at(x) + lump, at(y) + at(z), 2) - 0.5;
    solids.add({
      p,
      n,
      dir: [draw() - 0.5, 0.3 - draw(), draw() - 0.5],
      w: w * 1.7,
      h: w * 0.8,
      mark: oneOf([MARK.ragged, MARK.dab, MARK.ragged], draw),
      row: R.soil,
      tone: -0.19 + 0.2 * hollow + here * 0.4 + 0.03 * (draw() - 0.5),
      face: 0.05,
      lift: 0.015,
      seed: draw(),
    });
  });
  mossy(of, mat, {
    n: 160 + 200 * weight,
    seed: 17,
    size: 0.6 * g + 0.3,
    girth: g,
    deep: 0.8,
    isLying: true,
  });
}

/** A great root leaves the trunk well before the earth begins, crosses the joint, and breaks off or trails away in the air. It ends in a few lesser ones. */
function greatRoot(
  of: Growth,
  draw: Draw,
  plate: Plate,
  i: number,
  many: number,
): void {
  const { base, way, side, girth: g, weight, reach } = plate;
  const d = spoke(plate.side, (i * TAU) / many + draw() * 0.5);
  const long = reach * (0.14 + 0.42 * draw());
  const jog = (): number => (draw() - 0.5) * 0.7 * long;
  const at = (on: number, out: number): Vec3 =>
    along(along(base, way, on), d, out);
  const line = curve(
    [
      at(2.6 * g, 0.45 * g),
      at(1.3 * g, 0.82 * g),
      at(0.3 * g, reach * 0.74),
      along(at(-0.15 * g + jog(), reach * 0.85 + 0.55 * long), side, jog()),
      raised(at(-0.3 * g + jog(), reach * 0.85 + long), -0.5 * long),
    ],
    16,
  );
  const w = g * (0.1 + 0.07 * draw());
  const root = limbOf(
    line,
    (t) =>
      w *
      smooth(-0.05, 0.3, t) *
      (1 - 0.72 * t ** 1.6) *
      (1 + 0.12 * Math.sin(t * 17 + i)),
    {
      sides: 9,
      joins: {
        line: [base, along(base, way, 3 * g)],
        at: 0.7,
        radius: g * 0.9,
      },
    },
  );
  timber(of, root, R.bark, -0.09);
  splinter(of, draw, line, w * 0.3, true);
  for (let k = 0; k < 3; k++) {
    const p = pointOn(line, 0.62 + 0.1 * k);
    const l = reach * (0.2 + 0.25 * draw());
    const out = along(p, d, 0.5 * l * draw());
    const off = along(out, side, l * (draw() - 0.5));
    const q = raised(along(off, way, -0.5 * l * draw()), -0.45 * l);
    if (p[1] <= 0.05) continue;
    const middle = along(mix(p, q, 0.5), d, 0.12 * l);
    const lesser = limbOf(
      curve([p, middle, q], 7),
      (t) => w * 0.36 * (1 - 0.8 * t),
      { sides: 5 },
    );
    timber(of, lesser, R.bark, -0.12);
  }
  bark(of.planter.paint, root, {
    kind: "furrowed",
    n: 60 + 60 * weight,
    seed: 500 + i,
    axis: wayOn(line, 0.5),
    grain: line,
    size: 0.7,
  });
}

/** A thin root that hangs from the face of the plate. */
function thinRoot(of: Growth, draw: Draw, plate: Plate, i: number): void {
  const { base, way, girth: g, reach } = plate;
  const d = spoke(plate.side, i * 2.4 + draw() * 0.5);
  const l = reach * (0.5 + 0.5 * draw());
  const far = along(base, d, reach * 0.55 * Math.sqrt(draw()));
  const from = along(far, way, -0.3 * g);
  const back = -l * (0.1 + 0.3 * draw());
  const to = raised(along(along(from, d, l * 0.8), way, back), -0.35 * l);
  const w = g * (0.018 + 0.026 * draw() ** 2);
  const jogged = (p: Vec3): Vec3 =>
    add(p, [
      (draw() - 0.5) * 0.14 * l,
      (draw() - 0.35) * 0.14 * l,
      (draw() - 0.5) * 0.14 * l,
    ]);
  const end = to[1] < 0 ? atHeight(to, -0.15) : to;
  const line = curve(
    [from, jogged(mix(from, end, 0.35)), jogged(mix(from, end, 0.7)), end],
    12,
  );
  timber(
    of,
    limbOf(line, (t) => w * (1 - 0.9 * t), { sides: 5 }),
    R.bark,
    -0.12,
  );
}

export function rootPlate(of: Growth, draw: Draw, lying: Lying): void {
  const { weight, girth } = lying;
  const reach = girth * (1.75 + 0.4 * draw());
  const plate = { ...lying, reach, lump: draw() * 9 };
  const mat = matOf(plate);
  timber(of, mat, R.soil, -0.19);
  rimmed(of, draw, plate);
  clods(of, mat, plate);
  const many = 6 + Math.trunc(draw() * 3);
  for (let i = 0; i < many; i++) greatRoot(of, draw, plate, i, many);
  for (let i = 0; i < 8 + weight * 6; i++) thinRoot(of, draw, plate, i);
}
