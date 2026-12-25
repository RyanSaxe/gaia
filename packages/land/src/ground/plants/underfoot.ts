// What is seen only from close by. It lies on the ground cover and never stands in for
// any of it.

import { MARK, type Planter, R, type Stroke, TINT } from "@gaia/forms";
import { oneOf } from "@gaia/numbers";
import { type Draw, UP } from "../../relief/stones.ts";
import { SITE } from "./grass.ts";
import { type At, ROUND, TINTED, leaned, put } from "./put.ts";

/** `count` strokes, painted one after another. */
const strewn =
  (count: number, one: (draw: Draw, i: number) => Stroke) =>
  (draw: Draw): readonly Stroke[] =>
    Array.from({ length: count }, (_, i) => one(draw, i));

/** A place along one side of a square of two by two sites. */
const within = (draw: Draw): number => (draw() - 0.5) * 2 * SITE;

/** An arm of a net of cracks. */
interface Arm {
  readonly x: number;
  readonly z: number;
  readonly way: number;
  readonly wide: number;
  readonly left: number;
}

function crackOn(draw: Draw, to: Stroke[], { left, ...from }: Arm): void {
  let { x, z, way, wide } = from;
  for (let i = 0; i < left; i++) {
    const long = 0.07 + 0.08 * draw();
    const [c, s] = [Math.cos(way), Math.sin(way)];
    const nx = x + c * long;
    const nz = z + s * long;
    to.push({
      p: [(x + nx) / 2, 0.012, (z + nz) / 2],
      n: UP,
      dir: [c, 0, s],
      w: long * 0.62,
      h: wide * (0.7 + 0.5 * draw()),
      mark: MARK.streak,
      row: R.soil,
      tone: -0.2 + 0.05 * (draw() - 0.5),
      face: 1,
      seed: draw(),
    });
    x = nx;
    z = nz;
    way += (draw() - 0.5) * 0.95;
    wide *= 0.88;
    if (i === 0 || left - i <= 1 || draw() >= 0.34) continue;
    const side = draw() < 0.5 ? -1 : 1;
    crackOn(draw, to, {
      x,
      z,
      way: way + side * (0.9 + 0.5 * draw()),
      wide: wide * 0.8,
      left: left - i - 1,
    });
  }
}

const netOf = (draw: Draw): readonly Stroke[] => {
  const to: Stroke[] = [];
  const arms = 3 + Math.floor(2 * draw());
  const first = draw() * ROUND;
  for (let k = 0; k < arms; k++) {
    crackOn(draw, to, {
      x: 0,
      z: 0,
      way: first + (k * ROUND) / arms + 0.7 * (draw() - 0.5),
      wide: 0.011 + 0.005 * draw(),
      left: 4 + Math.floor(3 * draw()),
    });
  }
  return to;
};

/** A net of cracks in dry earth, about a meter wide: a few arms from one root, each of them forked once or twice, thin and uneven. */
export function cracks(planter: Planter, look: number, at: At): void {
  put(planter, "solids", "cracks", look, netOf, at);
}

/** Meters across a bed of fallen leaves. */
export const BED = 0.83;
const leafOf = (draw: Draw, i: number): Stroke => {
  const a = draw() * ROUND;
  const long = 0.02 + 0.016 * draw();
  return {
    p: [
      (((i * 7) % 62) / 62 + draw() / 62 - 0.5) * BED * 1.1,
      0.012 + 0.014 * draw(),
      (draw() - 0.5) * BED * 1.1,
    ],
    n: leaned((draw() - 0.5) * 0.4, (draw() - 0.5) * 0.4),
    dir: [Math.cos(a), (draw() - 0.5) * 0.3, Math.sin(a)],
    w: long * 1.3,
    h: long * 0.75,
    mark: oneOf([MARK.streak, MARK.blade, MARK.birch], draw),
    row: draw() < 0.04 ? R.rust : TINT,
    near: draw() < 0.5,
    tone: (draw() - 0.45) * 0.07,
    face: 0.1,
    lift: 0.005,
    seed: draw(),
  };
};
/** Fallen leaves: small ones, close in value to the floor they lie on. */
export const fallen = (planter: Planter, look: number, at: At): void =>
  put(planter, "grass", "fallen", look, strewn(62, leafOf), at);

/** How many crumbs one part of litter has. */
export const LITTER = 24;
const crumbOf = (draw: Draw): Stroke => {
  const a = draw() * ROUND;
  const w = 0.018 + 0.02 * draw();
  const isTwig = draw() < 0.09;
  return {
    p: [within(draw), 0.018 + 0.02 * draw(), within(draw)],
    n: leaned((draw() - 0.5) * 0.5, (draw() - 0.5) * 0.5),
    dir: [Math.cos(a), (draw() - 0.5) * 0.4, Math.sin(a)],
    w: isTwig ? 0.09 + 0.08 * draw() : w,
    h: isTwig ? 0.005 : w * 0.55,
    mark: isTwig
      ? MARK.streak
      : oneOf([MARK.streak, MARK.blade, MARK.dab], draw),
    row: TINT,
    near: !isTwig && draw() < 0.5,
    tone: (draw() - 0.5) * 0.06,
    face: 0.15,
    lift: 0.004,
    seed: draw(),
  };
};
/** What the wind left: crumbs of leaf and here and there a twig, over a square of two by two sites. */
export const litter = (planter: Planter, look: number, at: At): void =>
  put(planter, "solids", "litter", look, strewn(LITTER, crumbOf), at);

const petalOf = (draw: Draw): Stroke => {
  const w = 0.012 + 0.012 * draw();
  return {
    p: [within(draw), 0.03 + 0.03 * draw(), within(draw)],
    n: UP,
    dir: [draw() - 0.5, 0, draw() - 0.5],
    w: w * 1.3,
    h: w,
    mark: oneOf([MARK.dab, MARK.blade], draw),
    row: R.blossom,
    tone: -0.12 + (draw() - 0.5) * 0.12,
    face: 0.2,
    lift: 0.004,
    seed: draw(),
  };
};
/** Fallen blossom over a square of two by two sites. */
export const petals = (planter: Planter, look: number, at: At): void =>
  put(planter, "bloom", "petals", look, strewn(60, petalOf), at);

const cloverOf = (draw: Draw): readonly Stroke[] =>
  Array.from({ length: CLOVERS }, () => {
    const x = within(draw);
    const z = within(draw);
    return strewn(5, () => {
      const w = 0.015 + 0.013 * draw();
      return {
        ...TINTED,
        p: [
          x + (draw() - 0.5) * 0.17,
          0.018 + 0.03 * draw(),
          z + (draw() - 0.5) * 0.17,
        ],
        n: UP,
        dir: [draw() - 0.5, 0.1, draw() - 0.5],
        w: w * 1.3,
        h: w,
        mark: oneOf([MARK.leaves, MARK.birch], draw),
        tone: (draw() - 0.55) * 0.055,
        face: 0.35,
        seed: draw(),
        flex: 0.004,
      };
    })(draw);
  }).flat();

/** How many little plants one part of clover has. */
export const CLOVERS = 12;
/** Clover over a square of two by two sites. */
export function clover(planter: Planter, look: number, at: At): void {
  put(planter, "grass", "clover", look, cloverOf, at);
}

const cushionOf = (draw: Draw): readonly Stroke[] => {
  const flat = 0.6 + 0.35 * draw();
  const high = 0.24 + 0.16 * draw();
  /** A place on it, a share `t` of the way out. */
  const dome = (
    t: number,
    wide: number,
  ): readonly [x: number, y: number, z: number] => {
    const a = draw() * ROUND;
    const y = high * (1 - t ** 2.4);
    return [Math.cos(a) * t * wide, y, Math.sin(a) * t * wide * flat];
  };
  const body = strewn(30, () => {
    const [x, y, z] = dome(0.72 * Math.sqrt(draw()), 1);
    return {
      p: [x, 0.8 * y, z],
      n: leaned(x * 0.55, z * 0.55),
      dir: [draw() - 0.5, 0, draw() - 0.5],
      w: 0.17,
      h: 0.13,
      mark: oneOf([MARK.birch, MARK.ragged], draw),
      row: R.moss,
      tone: -0.015,
      face: 0.1,
      seed: draw(),
    };
  });
  const touches = strewn(98, () => {
    const t = Math.sqrt(draw());
    const [x, y, z] = dome(t, 0.9 + 0.12 * draw());
    const s = 0.05 + 0.05 * draw();
    return {
      p: [x, y + 0.015, z],
      n: leaned(x * 0.55, z * 0.55),
      dir: [draw() - 0.5, 0, draw() - 0.5],
      w: s * 1.4,
      h: s,
      mark: oneOf([MARK.birch, MARK.dots, MARK.ragged, MARK.clump], draw),
      row: R.moss,
      tone:
        0.045 * (-0.74 * x + 0.67 * z) * t +
        0.04 * (y / high - 0.75) +
        (draw() - 0.5) * 0.02,
      face: 0.12,
      lift: 0.004,
      seed: draw(),
    };
  });
  return [...body(draw), ...touches(draw)];
};

/** Moss swells into a low soft cushion a meter from its middle to its rim: a soft body, and many small touches over it, light on its crown. */
export function cushion(planter: Planter, look: number, at: At): void {
  put(planter, "grass", "cushion", look, cushionOf, { own: 1, ...at });
}
