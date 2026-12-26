// What stands in the grass where nobody has mown for years, and what belongs to damp
// ground and to heath.

import {
  MARK,
  type Planter,
  R,
  type Sheet,
  type Stroke,
  TINT,
  heath,
  sheet,
} from "@gaia/forms";
import { lerp, oneOf } from "@gaia/numbers";
import { type Draw, UP } from "../../relief/stones.ts";
import { blade, swayOf } from "./grass.ts";
import { type At, LEAN, ROUND, leaned, planned, put } from "./put.ts";

/** Three square stems with toothed leaves in pairs, broad below and small at the drooping tip. */
function nettleOf(draw: Draw): readonly Stroke[] {
  const to = sheet();
  const pairs = 5;
  for (let k = 0; k < 3; k++) {
    const x = (draw() - 0.5) * 0.5;
    const z = (draw() - 0.5) * 0.5;
    const tall = 0.5 + 0.45 * draw();
    const lx = (draw() - 0.5) * 0.3;
    const lz = (draw() - 0.5) * 0.3;
    const turn = draw() * 3;
    blade(to, draw, {
      p: [x, -0.02, z],
      long: tall,
      lean: [lx, lz],
      tone: -0.06,
      thin: 0.04,
      row: R.moss,
    });
    const leaf = (i: number, side: number): void => {
      const t = 0.18 + (0.82 * i) / pairs;
      const a = turn + (i % 2) * 1.57 + (draw() - 0.5) * 0.4;
      const l = tall * lerp(0.17, 0.07, t) * 1.4;
      const c = Math.cos(a) * side;
      const d = Math.sin(a) * side;
      to.grass.add({
        p: [
          x + lx * tall * t + c * l * 0.8,
          tall * t * 0.88 - l * 0.15,
          z + lz * tall * t + d * l * 0.8,
        ],
        n: leaned(c * 0.8, d * 0.8),
        dir: [c, -0.35, d],
        w: l,
        h: l * 0.55,
        mark: MARK.streak,
        row: draw() < 0.7 ? R.lawn : R.moss,
        tone: -0.05 + 0.1 * t + 0.03 * (draw() - 0.5),
        face: 0.25,
        seed: draw(),
        flex: 0.02 * t,
      });
    };
    for (let i = 0; i < pairs; i++) {
      leaf(i, -1);
      leaf(i, 1);
    }
  }
  return to.grass.all;
}
export const nettle = (planter: Planter, look: number, at: At): void =>
  put(planter, "grass", "nettle", look, nettleOf, { own: 0.5, ...at });

/** Long canes that arch over and root again, in threes of close leaves, with a few pale flowers. */
function brambleOf(draw: Draw, hasFlowers: boolean): Sheet {
  const to = sheet();
  for (let k = 0; k < 2; k++) {
    const a = draw() * ROUND;
    const long = 0.8 + 0.9 * draw();
    const high = 0.35 + 0.4 * draw();
    for (let i = 0; i < 7; i++) {
      const t = (i + draw()) / 7;
      const x = Math.cos(a) * long * t;
      const z = Math.sin(a) * long * t;
      const y = high * 4 * t * (1 - t) + 0.02;
      const l = (0.05 + 0.03 * draw()) * 1.7;
      for (let j = 0; j < 3; j++) {
        const b = draw() * ROUND;
        const [c, s] = [Math.cos(b), Math.sin(b)];
        to.grass.add({
          p: [x + c * l, y + (draw() - 0.3) * l, z + s * l],
          n: leaned(c * 0.8, s * 0.8),
          dir: [c, 0.2, s],
          w: l,
          h: l * 0.75,
          mark: oneOf([MARK.dab, MARK.birch], draw),
          row: draw() < 0.75 ? R.lawn : R.moss,
          tone: -0.1 + 0.14 * 4 * t * (1 - t) + 0.04 * (draw() - 0.5),
          face: 0.35,
          seed: draw(),
          flex: 0.01,
        });
      }
      if (!hasFlowers) continue;
      if (draw() >= 0.25 && !(k === 0 && i === 3)) continue;
      to.bloom.add({
        p: [x, y + l * 0.9, z],
        n: [-0.3, 0.85, 0.35],
        dir: [1, 0, 0.2],
        w: 0.022,
        h: 0.02,
        mark: MARK.petal,
        row: R.blossom,
        tone: -0.1,
        face: 0.6,
        seed: draw(),
        flex: 0.01,
      });
    }
  }
  return to;
}
export function bramble(planter: Planter, look: number, at: At): void {
  const hasFlowers = look % 2 === 0;
  const of = (): Sheet =>
    planned("bramble:of", look, (draw) => brambleOf(draw, hasFlowers));
  const leaves = { own: 0.5, ...at };
  put(planter, "grass", "bramble", look, () => of().grass.all, leaves);
  if (!hasFlowers) return;
  const flowers = { own: 0.7, ...at, tone: 0 };
  put(planter, "bloom", "bramble-bloom", look, () => of().bloom.all, flowers);
}

const dockOf = (draw: Draw): readonly Stroke[] => {
  const turn = draw() * ROUND;
  return Array.from({ length: 7 + Math.floor(draw() * 5) }, (_, i) => {
    const a = turn + i * 2.4;
    const rise = 0.35 + 0.9 * draw();
    const l = 0.6 + 0.7 * draw();
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return {
      row: TINT,
      p: [c * l * 0.8, 0.3 + l * rise * 0.6, s * l * 0.8],
      n: leaned(c * 0.7, s * 0.7),
      dir: [c, rise, s],
      w: l * 0.85,
      h: l,
      mark: MARK.streak,
      tone: -0.01 + 0.04 * draw(),
      face: 0.15,
      seed: draw(),
      flex: 0.15,
    };
  });
};

/** Dock: a rosette of broad leaves, half a meter of leaf at most. */
export function dock(planter: Planter, look: number, at: At): void {
  put(planter, "leaves", "dock", look, dockOf, { own: 0.5, ...at });
}

const spikeOf = (draw: Draw): readonly Stroke[] => {
  const to = sheet();
  const lx = LEAN.x * 0.2;
  const lz = LEAN.z * 0.2;
  blade(to, draw, {
    p: [0, 0, 0],
    long: 1,
    lean: [lx, lz],
    tone: -0.04,
    thin: 0.022,
    row: R.moss,
  });
  for (let i = 0; i < 6; i++) {
    const t = 0.5 + (0.52 * i) / 6;
    const w = 0.084 * lerp(1.1, 0.4, (t - 0.5) * 2);
    to.grass.add({
      p: [
        lx * t + (draw() - 0.5) * 0.06,
        t * 0.92,
        lz * t + (draw() - 0.5) * 0.06,
      ],
      n: UP,
      dir: [draw() - 0.5, 1, draw() - 0.5],
      w,
      h: w * 0.6,
      mark: MARK.dots,
      row: TINT,
      tone: 0.05 * (draw() - 0.3),
      face: 0.8,
      seed: draw(),
      flex: swayOf(1),
    });
  }
  return to.grass.all;
};

/** A stiff stem of dock, gone to rusty grain. */
export function spike(planter: Planter, look: number, at: At): void {
  put(planter, "grass", "spike", look, spikeOf, at);
}

const rushOf = (draw: Draw): readonly Stroke[] => {
  const to = sheet();
  for (let i = 0; i < 12; i++) {
    const a = draw() * ROUND;
    const d = 0.18 * Math.sqrt(draw());
    const k = 0.06 + 0.42 * draw() * draw();
    const [c, s] = [Math.cos(a), Math.sin(a)];
    blade(to, draw, {
      p: [c * d, -0.03, s * d],
      long: 0.6 + 0.5 * draw(),
      lean: [c * k + LEAN.x * 0.12, s * k + LEAN.z * 0.12],
      tone: -0.02 + 0.07 * draw(),
      thin: 0.05,
    });
  }
  return to.grass.all;
};

/** A tussock of rushes a meter tall: many thin upright spikes from one root. */
export function rush(planter: Planter, look: number, at: At): void {
  put(planter, "grass", "rush", look, rushOf, at);
}

/** Three brown maces that stand among rushes, and their stems. */
export function mace(planter: Planter, look: number, at: At): void {
  const of = planned("mace:of", look, (draw) =>
    Array.from({ length: 3 }, () => ({
      x: (draw() - 0.5) * 0.28,
      z: (draw() - 0.5) * 0.28,
      h: 1.1 + 0.25 * draw(),
      k: draw(),
    })),
  );
  const stems = (draw: Draw): readonly Stroke[] => {
    const to = sheet();
    for (const { x, z, h } of of) {
      blade(to, draw, {
        p: [x, 0, z],
        long: h,
        lean: [0.05, -0.03],
        tone: 0,
        thin: 0.016,
        row: R.leaf,
      });
    }
    return to.grass.all;
  };
  const heads = (): readonly Stroke[] =>
    of.map(({ x, z, h, k }) => ({
      p: [x + 0.05 * h, h * 0.9, z - 0.03 * h],
      n: [0, 0.5, 0.8],
      dir: [0.05, 1, -0.03],
      w: 0.08 + 0.02 * k,
      h: 0.017,
      mark: MARK.dab,
      row: R.bark,
      tone: -0.2 + 0.06 * k,
      face: 0.9,
      seed: k,
      flex: swayOf(h),
    }));
  put(planter, "grass", "mace-stem", look, stems, at);
  put(planter, "solids", "mace", look, heads, { ...at, own: 1, tone: 0 });
}

/** The blossom of one cushion of heather. */
interface Bloom {
  readonly row: number;
  /** The ramp of the few flowers that differ. */
  readonly near: number;
  readonly full: number;
  readonly tone: number;
}

/** A low cushion of heather, 0.8 meters from its middle to its rim. Its blossom is a part of its own, so a slope blooms in its own color. */
export function heather(
  planter: Planter,
  look: number,
  at: At,
  bloom: Bloom,
): void {
  const of = (): Sheet =>
    planned("heather:of", look, (draw) => {
      const to = sheet();
      const high = 0.17 + 0.224 * (0.7 + 0.6 * draw());
      heath(to, draw, { w: 0.8, high, row: TINT, bloom: TINT, near: R.dark });
      return to;
    });
  const leaves = (): readonly Stroke[] =>
    of().grass.all.map((m) => ({ ...m, row: TINT }));
  put(planter, "grass", "heather", look, leaves, { own: 0.9, ...at });
  if (bloom.full <= 0.02) return;
  const flowers = (): readonly Stroke[] =>
    of().bloom.all.map((m) => ({ ...m, row: TINT, near: m.row === R.dark }));
  put(planter, "bloom", "heather-bloom", look, flowers, {
    own: 0.9,
    ...at,
    row: bloom.row,
    into: bloom.near,
    share: 0.05,
    full: bloom.full,
    tone: bloom.tone,
  });
}

const twigsOf = (draw: Draw): readonly Stroke[] => {
  const to = sheet();
  for (let i = 0; i < 8; i++) {
    const a = draw() * ROUND;
    const k = 0.4 + 0.6 * draw();
    const d = 0.32 * draw();
    const [c, s] = [Math.cos(a), Math.sin(a)];
    blade(to, draw, {
      p: [c * d, 0, s * d],
      long: 0.4 * (0.9 + 0.9 * draw()),
      lean: [c * k, s * k],
      tone: -0.02 + 0.04 * (draw() - 0.5),
      thin: i % 3 > 0 ? 0.03 : 0.08,
    });
  }
  return to.grass.all;
};

/** Old heather is mostly wood: a fan of thin twigs. */
export function twigs(planter: Planter, look: number, at: At): void {
  put(planter, "grass", "twigs", look, twigsOf, at);
}
