// The leaves of a home, as shared parts: climbers, bushes, weeds and turf.

import { about, wobble } from "../beds/chance.ts";
import { type Vec3, oneOf } from "@gaia/numbers";
import { R } from "../paint/light.ts";
import { MARK, type Mark } from "../paint/marks.ts";
import { FINE } from "../paint/masses.ts";
import { type PaintsPart, TINT } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { OUT, ROUND, inward, inwardOnGround, lay, leafy } from "./laying.ts";

/** Deep leaves, then the body, then a few in the light. */
const LAYERS = [
  { size: 1.5, tone: -0.12, ao: 0.75 },
  { size: 1.1, tone: 0, ao: 0.95 },
  { size: 0.78, tone: 0.09, ao: 1 },
] as const;

function layerAt(share: number): 0 | 1 | 2 {
  if (share < 0.3) return 0;
  return share < 0.83 ? 1 : 2;
}

/** A hand's breadth or two of a climber. */
const climbing =
  ({
    contrast,
    long,
    flow,
    shapes,
  }: {
    readonly contrast: number;
    /** How long a leaf is against its width, and which way it hangs. */
    readonly long: number;
    readonly flow: number;
    readonly shapes: readonly [number, ...number[]];
  }): PaintsPart =>
  (marks, draw) => {
    const list: Mark[] = [];
    for (let i = 0; i < 28; i++) {
      const a = draw() * ROUND;
      const q = 0.17 * draw() ** 0.56;
      const lies = layerAt(i / 28);
      const { size, tone, ao } = LAYERS[lies];
      const s = 0.063 * size * (0.65 + draw() * 0.7);
      list.push({
        p: [
          Math.cos(a) * q,
          Math.sin(a) * q,
          0.13 * (lies * 0.45 + draw() * 0.3),
        ],
        n: about(OUT, 0.3, draw),
        dir: [wobble(draw, 1.8), flow + wobble(draw, 1.8), wobble(draw, 1)],
        w: s * long,
        h: (s * 0.92) / long,
        mark: lies > 0 ? oneOf(shapes, draw) : MARK.ragged,
        row: TINT,
        tone: tone * contrast + wobble(draw, 0.08),
        ao,
        face: 0.35,
        lift: 0.015 + 0.03 * lies,
        seed: draw(),
        flex: 0.004,
      });
    }
    lay(marks, inward(list));
  };

function spillTone(up: number): number {
  if (up > 0.7) return 0.07;
  return up < 0.15 ? -0.1 : -0.02;
}

/** Leaves that crowd at a line, which is y 0, and spill below it. Those that hang lowest go first. */
const spill: PaintsPart = (marks, draw) => {
  const list: Mark[] = [];
  for (let i = 0; i < 26; i++) {
    const f = ((i + draw()) / 26) ** 1.8;
    const z = 0.055 * (0.65 + draw() * 0.7);
    const up = draw() - f * 0.8;
    list.push({
      p: [
        wobble(draw, 0.26),
        0.08 * (draw() - 0.3) - f * 0.3,
        wobble(draw, 0.18),
      ],
      n: normalized([
        wobble(draw, 0.7),
        0.5 + wobble(draw, 0.7),
        0.8 + wobble(draw, 0.5),
      ]),
      dir: [wobble(draw, 1), draw() - 0.9, wobble(draw, 1)],
      w: z,
      h: z * 0.85,
      mark: oneOf(FINE, draw),
      row: TINT,
      tone: spillTone(up) - 0.1 * f,
      ao: 1 - f * 0.35,
      face: 0.5,
      lift: 0.03,
      seed: draw(),
      flex: 0.01,
    });
  }
  lay(marks, list);
};

/** A tuft on a rounded bush: broad quiet dabs, and leaves over them that share its value. */
const tuft: PaintsPart = (marks, draw) => {
  const list: Mark[] = [];
  for (let i = 0; i < 24; i++) {
    const a = draw() * ROUND;
    const q = 0.15 * draw() ** 0.56;
    const isBase = i < 9;
    const s = 0.046 * (isBase ? 1.3 : 0.55 + 0.45 * draw());
    const x = Math.cos(a) * q;
    const y = Math.sin(a) * q;
    list.push({
      p: [x, y, (isBase ? -0.03 : 0.045 * draw() - 0.015) - 2.4 * q * q],
      n: about(normalized([x * 4, y * 4, 1]), 0.4, draw),
      dir: [wobble(draw, 1), wobble(draw, 1), wobble(draw, 1)],
      w: s * 1.1,
      h: s * 0.85,
      mark: oneOf(
        isBase ? [MARK.ragged, MARK.leaves, MARK.ragged] : FINE,
        draw,
      ),
      row: TINT,
      tone: (isBase ? -0.03 : 0.01) + wobble(draw, 0.05),
      face: 0.45,
      seed: draw(),
      flex: 0.008,
    });
  }
  lay(marks, inward(list));
};

/** Single leaves on their way over a wall, from the edge of the mass along x. */
const runner: PaintsPart = (marks, draw) => {
  const list: Mark[] = [];
  let y = 0;
  let a = 0;
  for (let i = 0; i < 18; i++) {
    a = a * 0.9 + wobble(draw, 0.5);
    y += Math.sin(a) * 0.034;
    const z = (0.05 - 0.02 * (i / 18)) * (0.7 + 0.6 * draw());
    list.push({
      p: [
        i * 0.032 + wobble(draw, 0.07),
        y + wobble(draw, 0.07),
        0.04 + 0.03 * draw(),
      ],
      n: normalized([wobble(draw, 0.4), 0.15, 1]),
      dir: [draw() - 0.5, draw() - 0.6, draw() - 0.5],
      w: z,
      h: z * 0.8,
      mark: oneOf([MARK.ragged, MARK.dab, MARK.lobed, MARK.leaves], draw),
      row: TINT,
      tone: wobble(draw, 0.1),
      face: 0.35,
      lift: 0.03,
      seed: draw(),
      flex: 0.004,
    });
  }
  lay(marks, list);
};

function weedRow(k: number): number {
  if (k < 0.45) return R.moss;
  return k < 0.72 ? R.leaf : R.lawn;
}

/** A weed: blades that lean out from one foot. */
const blades: PaintsPart = (marks, draw) => {
  for (let i = 0; i < 20; i++) {
    const h = 0.45 * (0.5 + 0.9 * draw());
    const a = draw() * ROUND;
    const q = 0.36 * Math.sqrt(draw());
    const k = draw();
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    marks.add({
      p: [cos * q, h * 0.62, sin * q],
      n: normalized([cos * 0.4, 0.8, sin * 0.4]),
      dir: [cos * 0.35 * draw(), 1, sin * 0.35 * draw()],
      w: h * 0.62,
      h: h * 0.05 + 0.012,
      mark: MARK.streak,
      row: weedRow(k),
      tone: -0.34 + 0.16 * draw(),
      face: 0.6,
      seed: draw(),
      flex: 0.025,
    });
  }
};

/** How steep the slope is that turf is painted on, about as steep as most roofs of turf. Grass stands up whatever it grows on. */
export const TILT = 0.62;
const SOD: Vec3 = [0, Math.cos(TILT), Math.sin(TILT)];

const turf: PaintsPart = (marks, draw) => {
  const list: Mark[] = [];
  for (let i = 0; i < 24; i++) {
    const a = draw() * ROUND;
    const q = 0.21 * draw() ** 0.54;
    const z = Math.sin(a) * q;
    const h = 0.13 * (0.7 + 0.6 * draw());
    const isBlade = i % 3 > 0;
    list.push({
      p: [Math.cos(a) * q, -z * Math.sin(TILT) + h * 0.7, z * Math.cos(TILT)],
      n: normalized([wobble(draw, 0.3), 1, SOD[2] * 0.5 + wobble(draw, 0.3)]),
      dir: [wobble(draw, 0.7), 1, wobble(draw, 0.7) + SOD[2] * 0.4],
      w: h,
      h: h * (isBlade ? 0.24 : 0.7),
      mark: isBlade ? MARK.blade : MARK.tuft,
      row: draw() < 0.3 ? R.moss : R.lawn,
      tone: wobble(draw, 0.09),
      face: 0.5,
      lift: 0.02,
      seed: draw(),
      flex: 0.02,
    });
  }
  lay(marks, inwardOnGround(list));
};

/** The edge of the sod, hanging in tufts of every length. x runs along the edge, and y 0 is its top. */
const fringe: PaintsPart = (marks, draw) => {
  const list: Mark[] = [];
  for (let i = 0; i < 24; i++) {
    const b = ((i + draw()) / 24) ** 1.4;
    const s = 0.06 + 0.07 * draw();
    const isRoot = b > 0.55 && draw() < 0.5;
    const common = {
      p: [wobble(draw, 0.26), -0.3 * b, 0.03],
      n: normalized([0, isRoot ? 0.2 : 0.5, 1]),
      dir: [wobble(draw, 0.7), -1, wobble(draw, 0.7) + 0.3],
      w: s,
    } as const;
    list.push(
      isRoot
        ? {
            ...common,
            h: 0.02,
            mark: MARK.streak,
            row: R.timber,
            tone: -0.1 + 0.1 * draw(),
            face: 0,
            lift: 0.02,
            seed: draw(),
          }
        : {
            ...common,
            h: s * 0.4,
            mark: oneOf([MARK.blade, MARK.ragged, MARK.blade], draw),
            row: draw() < 0.35 ? R.moss : R.lawn,
            tone: -0.05 - 0.13 * b + wobble(draw, 0.1),
            face: 0.4,
            lift: 0.03,
            seed: draw(),
            flex: 0.01,
          },
    );
  }
  lay(marks, list);
};

export const FOLIAGE = {
  ivy: leafy(
    64,
    climbing({
      contrast: 0.8,
      long: 1.08,
      flow: 0,
      shapes: [MARK.ragged, MARK.lobed, MARK.leaves, MARK.ragged],
    }),
  ),
  "ivy on a roof": leafy(
    64,
    climbing({
      contrast: 0.66,
      long: 1.3,
      flow: -1.6,
      shapes: [MARK.ragged, MARK.dab, MARK.leaves, MARK.ragged],
    }),
  ),
  spill: leafy(48, spill),
  tuft: leafy(48, tuft),
  runner: leafy(32, runner),
  blades: leafy(32, blades),
  turf: leafy(64, turf),
  fringe: leafy(32, fringe),
} as const;
