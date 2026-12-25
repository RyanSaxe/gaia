// Short grass: the nap of the lawn and the shade in it, tussocks, the turf that hangs
// over the rim of a way, and single sprigs.

import {
  MARK,
  type Planter,
  type Sheet,
  type Stroke,
  Strokes,
  nearest,
  TINT,
  sheet,
} from "@gaia/forms";
import { lerp } from "@gaia/numbers";
import { type Draw, UP } from "../../relief/stones.ts";
import { clumpAt } from "../dice.ts";
import { LOOKS, blade, formOf } from "./grass.ts";
import { type At, LEAN, ROUND, TINTED, UPRIGHT, planned, put } from "./put.ts";

/** How wide a large part of short lawn is, in meters, and how many looks it has. */
export const NAP = 2.48;
export const NAPS = 20;

interface Nap {
  readonly blades: readonly Stroke[];
  readonly shade: readonly Stroke[];
}

/** Short lawn is a close nap of low tussocks a stride or less across, each combed its own way: a shaded foot where two meet, a lighter crown between. */
function napOf(draw: Draw, side: number, isSmooth: boolean): Nap {
  const to = sheet();
  const hollows = new Strokes();
  const n = Math.round(side / 0.36);
  const wide = side / n;
  const own = Math.floor(draw() * 1e6);
  const far = draw() * 40;
  const calm = (isSmooth ? 0.52 : 0.92) * 0.75;
  const growAt = (x: number, z: number): void => {
    const c = clumpAt(
      x + far + 0.12 * Math.sin(z * 5),
      z + far + 0.12 * Math.sin(x * 5),
      0.52,
      own,
    );
    if (c.heart < 0.45) {
      if (draw() >= 0.55) return;
      const w = (0.07 + 0.09 * draw()) * 1.8;
      hollows.add({
        row: TINT,
        p: [x, 0.025, z],
        n: UP,
        dir: [-c.dz, 0, c.dx + 0.01],
        w: w * 1.5,
        h: w * 0.6,
        mark: MARK.dab,
        tone: -0.06 * calm + 0.03 * (draw() - 0.5),
        face: 0,
        lift: 0.008,
        seed: draw(),
      });
      return;
    }
    const shape = calm * formOf(c);
    const h = lerp(0.034, 0.062, c.heart) * lerp(0.75, 1.4, c.key) * 1.35;
    const way = c.key * ROUND;
    const a = draw() * ROUND;
    const d = 0.2 * Math.sqrt(draw());
    blade(to, draw, {
      p: [x + Math.cos(a) * d, -0.012, z + Math.sin(a) * d],
      long: h * (1.2 + 0.6 * draw()),
      lean: [
        LEAN.x * 0.6 + 0.25 * Math.cos(way) + 0.5 * c.dx + 0.7 * (draw() - 0.5),
        LEAN.z * 0.6 + 0.25 * Math.sin(way) + 0.5 * c.dz + 0.7 * (draw() - 0.5),
      ],
      tone: -0.01 + 0.4 * Math.max(shape, 0) + 0.03 * calm * (draw() - 0.4),
      thin: 0.36,
    });
  };
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const x = (i + draw()) * wide - side / 2;
      const z = (j + draw()) * wide - side / 2;
      growAt(x, z);
    }
  }
  return { blades: to.grass.all, shade: hollows.all };
}

const napPlan = (isLarge: boolean, isSmooth: boolean, look: number): Nap =>
  planned(`${napKey(isLarge, isSmooth)}:of`, look, (draw) =>
    napOf(draw, isLarge ? NAP : NAP / 2, isSmooth),
  );
const napKey = (isLarge: boolean, isSmooth: boolean): string =>
  `${isLarge ? "nap" : "nap-small"}${isSmooth ? "-smooth" : ""}`;

/** Short lawn over a square of `NAP`, or of half that. Smooth lawn lies calm, as mown grass does. */
export function nap(
  planter: Planter,
  isLarge: boolean,
  isSmooth: boolean,
  look: number,
  at: At,
): void {
  const make = (): readonly Stroke[] => napPlan(isLarge, isSmooth, look).blades;
  put(planter, "grass", napKey(isLarge, isSmooth), look, make, at);
}

/** The shade that belongs to the large nap of the same look. It lies flat between the tussocks as a soft wash. */
export function napShade(
  planter: Planter,
  isSmooth: boolean,
  look: number,
  at: At,
): void {
  const make = (): readonly Stroke[] => napPlan(true, isSmooth, look).shade;
  put(planter, "stains", `${napKey(true, isSmooth)}-shade`, look, make, at);
}

const shadeOf = (draw: Draw): readonly Stroke[] =>
  Array.from({ length: SHADES }, (_, i) => {
    const a = i * 2.4 + draw();
    const d = 0.5 * NAP * Math.sqrt((i + draw()) / SHADES);
    const t = draw() * ROUND;
    const w = 0.12 + 0.12 * draw();
    return {
      ...TINTED,
      p: [Math.cos(a) * d, 0.025, Math.sin(a) * d],
      n: UP,
      dir: [Math.cos(t), 0, Math.sin(t)],
      w: w * 1.5,
      h: w * 0.6,
      mark: MARK.dab,
      face: 0,
      lift: 0.008,
      seed: draw(),
    };
  });

const SHADES = 5;
/** Soft dark touches in the hollows of long grass. An upright dark brush there would show its flat foot. */
export function shade(planter: Planter, look: number, at: At): void {
  put(planter, "stains", "shade", look, shadeOf, at);
}

const PROUD = [0.75, 1.15, 1.75];
/** One old root of grass, a meter from its middle to its rim: dark low brushes round its foot, taller ones over them, and a light crown that leans out and away with the wind. `proud` is how tall it is for its width. One that stands over water leans out along x. */
export function tussock(
  planter: Planter,
  proud: number,
  isOver: boolean,
  look: number,
  at: At,
): void {
  const p = nearest(PROUD, proud);
  const make = (draw: Draw): readonly Stroke[] => {
    const tall = PROUD[p] as number;
    const crown = sheet();
    const foot = sheet();
    for (let i = 0; i < 11; i++) {
      const t = 1 - (i + 0.5) / 11;
      const a = i * 2.4 + draw();
      const c = Math.cos(a);
      const s = Math.sin(a);
      const out = t ** 0.7;
      const h = tall * lerp(1, 0.36, t) * (0.8 + 0.35 * draw());
      const tone = lerp(0.065, -0.1, t) + 0.035 * (-0.74 * c + 0.67 * s) * t;
      const to = t < 0.5 ? crown : foot;
      const half = h * 0.55;
      to.grass.add({
        row: TINT,
        p: [c * out, half * 0.52, s * out],
        n: UP,
        dir: UPRIGHT,
        w: half * (0.9 + 0.4 * draw()) * 1.35 * (draw() < 0.5 ? -1 : 1),
        h: half,
        mark: MARK.tuft,
        tone,
        face: 1,
        seed: draw(),
        flex: 0.16 * half,
      });
      const wind = isOver ? 0 : 0.6;
      blade(to, draw, {
        p: [c * out, -0.05, s * out],
        long: h * (1 + 0.35 * draw()),
        lean: [
          c * (0.25 + 0.55 * t) +
            LEAN.x * wind +
            (isOver ? 0.7 : 0) +
            0.2 * (draw() - 0.5),
          s * (0.25 + 0.55 * t) + LEAN.z * wind + 0.2 * (draw() - 0.5),
        ],
        tone: tone + 0.025,
        thin: 0.105,
      });
    }
    return [...crown.grass.all, ...foot.grass.all];
  };
  const key = isOver ? "tussock-over" : "tussock";
  put(planter, "grass", key, p * LOOKS + look, make, at);
}

/** Short blades from one root, each leaning its own way about one lean. */
interface Sprig {
  readonly x: number;
  readonly z: number;
  readonly long: number;
  readonly many: number;
  readonly lean: readonly [x: number, z: number];
  /** How far apart their feet stand, in meters. */
  readonly spread: number;
}

function sprigOf(
  to: Sheet,
  draw: Draw,
  { x, z, long, many, lean, spread }: Sprig,
): void {
  for (let i = 0; i < many; i++) {
    const a = draw() * ROUND;
    const k = 0.5 * draw();
    const l = long * (0.55 + 0.7 * draw());
    const dx = lean[0] + Math.cos(a) * k;
    const dz = lean[1] + Math.sin(a) * k;
    to.grass.add({
      row: TINT,
      p: [
        x + (draw() - 0.5) * spread + dx * l * 0.5,
        -0.012 + l * 0.42,
        z + (draw() - 0.5) * spread + dz * l * 0.5,
      ],
      n: UP,
      dir: [dx, 0.9, dz],
      w: l * 0.56,
      h: l * 0.15,
      mark: MARK.streak,
      tone: (draw() - 0.5) * 0.045,
      face: 0.9,
      seed: draw(),
      flex: l * 0.08,
    });
  }
}

/** Meters along a way that one part of its rim covers. */
export const RUN = 0.72;
const GROWN = [0.03, 0.35, 0.9] as const;
/** Turf hanging over the rim of a way: a run of it along x, leaning over toward -z. `grown` is how long it has grown, in three steps. */
export function rim(
  planter: Planter,
  grown: 0 | 1 | 2,
  look: number,
  at: At,
): void {
  const make = (draw: Draw): readonly Stroke[] => {
    const to = sheet();
    for (let i = 0; i < 8; i++) {
      const x = (((i * 3) % 8) + draw()) * (RUN / 8) - RUN / 2;
      const z = (draw() - 0.5) * 0.24;
      const long = (0.055 + 0.17 * GROWN[grown] * draw()) * 1.3;
      const lean = 0.15 + 0.5 * draw();
      const sway = (draw() - 0.5) * 0.7;
      const way = [sway, -lean] as const;
      sprigOf(to, draw, { x, z, long, many: 3, lean: way, spread: 0.09 });
    }
    return to.grass.all;
  };
  put(planter, "grass", "rim", grown * 24 + look, make, at);
}

const LEANS = [0, 0.25, 0.5];
/** A few short blades from one root, a meter long, leaning toward x by about `lean`. */
export function sprig(
  planter: Planter,
  lean: number,
  look: number,
  at: At,
): void {
  const l = nearest(LEANS, lean);
  const make = (draw: Draw): readonly Stroke[] => {
    const to = sheet();
    const way = [LEANS[l] as number, 0] as const;
    sprigOf(to, draw, { x: 0, z: 0, long: 1, many: 5, lean: way, spread: 0.9 });
    return to.grass.all;
  };
  put(planter, "grass", "sprig", l * 24 + look, make, at);
}
