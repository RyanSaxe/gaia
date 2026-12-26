// The flowers of a home, as shared parts.

import { type Draw, UP, about, wobble } from "../beds/chance.ts";
import { type Vec3, add, along, lerp, oneOf, smooth } from "@gaia/numbers";
import { R, SUNUP } from "../paint/light.ts";
import { MARK, type Mark } from "../paint/marks.ts";
import { type PaintsPart, TINT } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { OUT, ROUND, blooming, inwardOnGround, lay, leafy } from "./laying.ts";

/** One open flower: a shaded petal mark, a lit one over it and now and then a warm eye. */
function blossom(
  draw: Draw,
  p: Vec3,
  n: Vec3,
  { s, tone, hasEye }: Readonly<{ s: number; tone: number; hasEye: boolean }>,
): Mark[] {
  const dir: Vec3 = [wobble(draw, 1), wobble(draw, 1), wobble(draw, 1)];
  const petal = {
    n,
    dir,
    mark: MARK.petal,
    row: TINT,
    face: 0.55,
    seed: 0.5,
    flex: 0.01,
  };
  const petals = [
    {
      ...petal,
      p: add(p, [0, -s * 0.25, 0]),
      w: s,
      h: s * 0.9,
      tone: tone - 0.1,
    },
    { ...petal, p, w: s * 0.92, h: s * 0.8, tone: tone + 0.06, lift: 0.008 },
  ];
  if (!hasEye) return petals;
  const eye = {
    p,
    n,
    w: s * 0.24,
    h: s * 0.22,
    mark: MARK.dab,
    row: R.sun,
    tone: -0.12,
    face: 0.55,
    lift: 0.014,
    seed: 0.5,
    flex: 0.01,
  };
  return [...petals, eye];
}

const bunch: PaintsPart = (marks, draw) => {
  const list: Mark[] = [
    {
      p: [0, 0, 0],
      n: OUT,
      dir: [wobble(draw, 1), wobble(draw, 1), wobble(draw, 1)],
      w: 0.052,
      h: 0.036,
      mark: MARK.blot3,
      row: TINT,
      tone: -0.1,
      face: 0.55,
      seed: 0.5,
      flex: 0.008,
    },
  ];
  for (let i = 0; i < 9; i++) {
    const p: Vec3 = [
      wobble(draw, 0.095),
      wobble(draw, 0.095),
      wobble(draw, 0.06),
    ];
    const n = about(OUT, 0.7, draw);
    const s = 0.026 * (0.75 + 0.5 * draw());
    list.push(...blossom(draw, p, n, { s, tone: 0, hasEye: i % 3 === 0 }));
  }
  lay(marks, list);
};

/** The dome of a hydrangea. y is the way it faces. */
const dome: PaintsPart = (marks, draw) => {
  const s = 0.087;
  for (let i = 0; i < 9; i++) {
    marks.add({
      p: [
        wobble(draw, s * 1.5),
        s * 0.3 + wobble(draw, s * 0.8),
        wobble(draw, s * 1.5),
      ],
      n: UP,
      dir: [1, 0, wobble(draw, 1)],
      w: s * 0.42,
      h: s * 0.36,
      mark: MARK.clump,
      row: TINT,
      tone: -0.17 + wobble(draw, 0.06),
      face: 0.8,
      seed: 0.5,
      flex: 0.008,
    });
  }
  for (let i = 0; i < 24; i++) {
    const y = lerp(-0.25, 1, (i + draw()) / 24);
    const a = i * 2.4;
    const q = Math.sqrt(1 - y * y);
    const n: Vec3 = [Math.cos(a) * q, y, Math.sin(a) * q];
    marks.add({
      p: [n[0] * s, s * 0.4 + n[1] * s * 0.8, n[2] * s],
      n,
      dir: [wobble(draw, 1), wobble(draw, 1), wobble(draw, 1)],
      w: 0.025,
      h: 0.021,
      mark: MARK.petal,
      row: TINT,
      tone: -0.2 + 0.11 * y + wobble(draw, 0.05),
      face: 0.45,
      lift: 0.01 * draw(),
      seed: 0.5,
      flex: 0.008,
    });
  }
};

/** Five wands of lavender from one foot, a meter high. */
const wands: PaintsPart = (marks, draw) => {
  for (let j = 0; j < 5; j++) {
    const a = j * 2.4 + draw();
    const q = 0.26 * Math.sqrt((j + draw()) / 5);
    const h = 0.8 + 0.4 * draw();
    const [lx, lz] = [wobble(draw, 0.7), wobble(draw, 0.7)];
    const at = (t: number): Vec3 => [
      Math.cos(a) * q + lx * t * t * h,
      t * h,
      Math.sin(a) * q + lz * t * t * h,
    ];
    marks.add({
      p: at(0.4),
      n: UP,
      dir: [lx * 0.7, 1, lz * 0.7],
      w: h * 0.42,
      h: 0.019,
      mark: MARK.streak,
      row: R.leaf,
      tone: -0.14 + wobble(draw, 0.1),
      face: 0.8,
      seed: draw(),
      flex: 0.01,
    });
    for (let i = 0; i < 11; i++) {
      const t = lerp(0.42, 1, (i + draw()) / 11);
      marks.add({
        p: add(at(t), [wobble(draw, 0.05), 0, wobble(draw, 0.05)]),
        n: SUNUP,
        dir: [wobble(draw, 1), 1, wobble(draw, 1)],
        w: 0.039 * (1.3 - 0.6 * t),
        h: 0.026,
        mark: MARK.dab,
        row: TINT,
        tone: -0.24 + 0.16 * t + wobble(draw, 0.08),
        face: 0.7,
        seed: 0.5,
        flex: 0.012,
      });
    }
  }
};

/** A handful of daisies on thin stems, half a meter high. */
const handful: PaintsPart = (marks, draw) => {
  const open = normalized([SUNUP[0] * 0.5, 0.75, SUNUP[2] * 0.5]);
  for (let i = 0; i < 7; i++) {
    const t = 0.5 * (0.62 + 0.36 * draw());
    const p: Vec3 = [wobble(draw, 0.26), t, wobble(draw, 0.26)];
    marks.add({
      p: [p[0], t * 0.55, p[2]],
      n: UP,
      dir: [wobble(draw, 0.16), 1, wobble(draw, 0.16)],
      w: t * 0.47,
      h: 0.006,
      mark: MARK.flat,
      row: R.leaf,
      tone: -0.2 + wobble(draw, 0.1),
      face: 0.9,
      seed: 0.5,
    });
    const s = 0.032 * (0.75 + 0.5 * draw());
    const look = { s, tone: wobble(draw, 0.08), hasEye: true };
    for (const mark of blossom(draw, p, open, look)) marks.add(mark);
  }
};

/** The bells of a foxglove from its first to its last, a meter high, each a body, a pale lip and a plum throat. */
const foxglove: PaintsPart = (marks, draw) => {
  const [lx, lz] = [wobble(draw, 0.34), wobble(draw, 0.34)];
  const at = (t: number): Vec3 => [lx * t * t, t, lz * t * t];
  for (const k of [0.5, 1.5, 2.5]) {
    marks.add({
      p: at(k / 3),
      n: SUNUP,
      dir: [(lx * k) / 1.5, 1, (lz * k) / 1.5],
      w: 0.19,
      h: 0.007 * (1.2 - k / 6),
      mark: MARK.flat,
      row: R.leaf,
      tone: -0.22 + 0.04 * k,
      face: 0.9,
      seed: 0.5,
    });
  }
  for (let i = 0; i < 20; i++) {
    const t = i / 19;
    const s = 0.05 * lerp(1, 0.34, t ** 1.4) * (0.88 + 0.24 * draw());
    const a = i * 2.4 + wobble(draw, 0.8);
    const out: Vec3 = [Math.cos(a), 0, Math.sin(a)];
    const down = normalized([
      out[0] * 0.8,
      lerp(-0.62, 0.5, smooth(0.45, 1, t)),
      out[2] * 0.8,
    ]);
    const c = along(at(lerp(0.36, 1.03, t ** 0.85)), out, s * 0.25);
    const rim: Vec3 = [out[2], 0, -out[0]];
    const put = (
      far: number,
      [w, h]: readonly [number, number],
      tone: number,
      lift: number,
      dir: Vec3,
      row: number = TINT,
    ): void =>
      marks.add({
        p: along(c, down, far * s),
        n: normalized([out[0], 0.35, out[2]]),
        dir,
        w: w * s,
        h: h * s,
        mark: MARK.dab,
        row,
        tone: -0.16 + 0.12 * t + wobble(draw, 0.05) + tone,
        face: 0.55,
        lift,
        seed: 0.5,
        flex: 0.015,
      });
    if (t > 0.8) {
      const row = draw() < (t - 0.76) * 5 ? R.lawn : TINT;
      put(0.3, [0.8, 0.62], 0.3 + 0.4 * (t - 0.8), 0.002, down, row);
    } else {
      put(0.3, [0.78, 0.68], -0.01, 0, down);
      put(0.8, [0.68, 0.46], 0.21, 0.004, rim);
      put(0.9, [0.38, 0.24], -0.14, 0.008, rim);
    }
  }
};

/** Half of a close spire of florets, from its foot at y 0 to its tip at 1: a soft body, and florets over it. Two on one stem make it whole. */
const florets: PaintsPart = (marks, draw) => {
  marks.add({
    p: [0, -0.2, 0],
    n: SUNUP,
    dir: UP,
    w: 0.24,
    h: 0.01,
    mark: MARK.flat,
    row: R.leaf,
    tone: -0.18,
    face: 0.9,
    seed: 0.5,
  });
  for (let i = 0; i < 12; i++) {
    const t = (i + 0.5) / 12;
    const o = 0.09 * (1 - t) ** 0.7;
    marks.add({
      p: [wobble(draw, o), t * 0.96, wobble(draw, o)],
      n: SUNUP,
      dir: [wobble(draw, 0.7), 1, wobble(draw, 0.7)],
      w: 0.018 + o * 0.8,
      h: 0.011 + o * 0.52,
      mark: MARK.blot,
      row: TINT,
      tone: -0.15 + 0.1 * t,
      face: 0.9,
      seed: 0.5,
      flex: 0.01,
    });
  }
  for (let i = 0; i < 51; i++) {
    const t = (i + draw()) / 51;
    const a = i * 2.4 + wobble(draw, 0.8);
    const o = 0.09 * (1 - t) ** 0.62 * (0.6 + 0.65 * draw());
    const s = 0.03 * lerp(1.15, 0.6, t) * (0.75 + 0.5 * draw());
    marks.add({
      p: [Math.cos(a) * o, t + wobble(draw, 0.03), Math.sin(a) * o],
      n: normalized([Math.cos(a), 0.45, Math.sin(a)]),
      dir: [wobble(draw, 1), wobble(draw, 1), wobble(draw, 1)],
      w: s,
      h: s * 0.82,
      mark: MARK.dab,
      row: TINT,
      tone: -0.12 + 0.12 * t + wobble(draw, 0.08),
      face: 0.6,
      lift: 0.01 * draw(),
      seed: 0.5,
      flex: 0.01,
    });
  }
};

/** The leaves at the foot of a spire. */
const skirt: PaintsPart = (marks, draw) => {
  for (let i = 0; i < 16; i++) {
    const a = draw() * ROUND;
    const t = draw() * draw();
    const o = 0.05 + 0.12 * (1 - t) * draw();
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    marks.add({
      p: [cos * o, 0.02 + 0.38 * t, sin * o],
      n: normalized([cos * 0.5, 0.8, sin * 0.5]),
      dir: [cos, 0.7 - t, sin],
      w: 0.075 * (1 - 0.4 * t) * (0.7 + 0.6 * draw()),
      h: 0.024,
      mark: oneOf([MARK.streak, MARK.streak, MARK.leaves], draw),
      row: draw() < 0.67 ? TINT : R.deep,
      tone: -0.32 + 0.4 * t + wobble(draw, 0.08),
      face: 0.45,
      seed: draw(),
      flex: 0.01,
    });
  }
};

/** A low mat of small leaves close to the earth. */
const carpet: PaintsPart = (marks, draw) => {
  const list: Mark[] = [];
  for (let i = 0; i < 24; i++) {
    const a = draw() * ROUND;
    const q = 0.19 * draw() ** 0.54;
    const y = draw();
    const s = 0.6 + 0.6 * draw();
    list.push({
      p: [Math.cos(a) * q, y * 0.09 - 0.015, Math.sin(a) * q],
      n: about(UP, 0.7, draw),
      dir: [wobble(draw, 1), wobble(draw, 0.5), wobble(draw, 1)],
      w: 0.04 * s,
      h: 0.032 * s,
      mark: oneOf([MARK.birch, MARK.leaves, MARK.birch], draw),
      row: TINT,
      tone: lerp(-0.08, 0.07, y) + wobble(draw, 0.06),
      face: 0.55,
      seed: draw(),
      flex: 0.005,
    });
  }
  lay(marks, inwardOnGround(list));
};

/** A handful of tiny flowers in such a mat. */
const starry: PaintsPart = (marks, draw) => {
  marks.add({
    p: [0, 0.02, 0],
    n: UP,
    dir: [wobble(draw, 1), 0, wobble(draw, 1)],
    w: 0.045,
    h: 0.03,
    mark: oneOf([MARK.blot, MARK.blot3], draw),
    row: TINT,
    tone: -0.12,
    face: 0.4,
    lift: 0.01,
    seed: 0.5,
    flex: 0.005,
  });
  for (let i = 0; i < 15; i++) {
    const a = i * 2.4;
    const q = 0.1 * Math.sqrt((i + draw()) / 15);
    marks.add({
      p: [Math.cos(a) * q * 1.3, 0.03 + 0.03 * draw(), Math.sin(a) * q],
      n: about(UP, 0.6, draw),
      dir: [wobble(draw, 1), 0, wobble(draw, 1)],
      w: 0.0145 * lerp(0.7, 1.1, draw()),
      h: 0.0118,
      mark: oneOf([MARK.petal, MARK.petal, MARK.dab], draw),
      row: TINT,
      tone: wobble(draw, 0.08),
      face: 0.55,
      lift: 0.015,
      seed: 0.5,
      flex: 0.005,
    });
  }
};

/** Loose blossoms over a hand's breadth or two of leaves, z out of them. */
const sown =
  (wide: number, w: number, shapes: readonly number[]): PaintsPart =>
  (marks, draw) => {
    const list: Mark[] = [];
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4 + draw();
      const q = wide * Math.sqrt((i + draw()) / 16);
      const s = w * (0.75 + 0.5 * draw());
      list.push({
        p: [Math.cos(a) * q, Math.sin(a) * q, 0.05 * draw()],
        n: about(OUT, 0.5, draw),
        dir: [wobble(draw, 1), wobble(draw, 1), 0],
        w: s,
        h: s * 0.88,
        mark: oneOf(shapes, draw),
        row: TINT,
        tone: wobble(draw, 0.15),
        face: 0.7,
        lift: 0.04,
        seed: draw(),
        flex: 0.008,
      });
    }
    lay(marks, list);
  };

/** One hanging flower of wisteria, half a meter long, from the eave down. */
const raceme: PaintsPart = (marks, draw) => {
  for (let i = 0; i < 16; i++) {
    const e = i / 16;
    const s = lerp(0.056, 0.016, e);
    marks.add({
      p: [
        wobble(draw, 0.1) * (1 - e),
        -0.03 - e * 0.5,
        wobble(draw, 0.1) * (1 - e),
      ],
      n: normalized([wobble(draw, 0.5), 0.35, 1]),
      dir: [wobble(draw, 1), -1, wobble(draw, 1)],
      w: s,
      h: s * 0.85,
      mark: oneOf([MARK.dots, MARK.petal, MARK.lobed], draw),
      row: TINT,
      tone: lerp(0.08, -0.16, e) + wobble(draw, 0.1),
      face: 0.6,
      lift: 0.03,
      seed: draw(),
      flex: 0.02 * e,
    });
  }
};

const OVER_THE_BOX = normalized([0, 0.7, 0.6]);

/** A forearm of a flower box: what hangs over its edge, and what stands in flower. */
const box: PaintsPart = (marks, draw) => {
  for (let i = 0; i < 24; i++) {
    marks.add({
      p: [wobble(draw, 0.36), 0.09 + draw() * 0.24 - 0.16, draw() * 0.19],
      n: OVER_THE_BOX,
      dir: [wobble(draw, 1), wobble(draw, 1), 0],
      w: 0.045,
      h: 0.036,
      mark: MARK.birch,
      row: TINT,
      tone: -0.1 + wobble(draw, 0.16),
      face: 0.8,
      seed: draw(),
      flex: 0.006,
    });
  }
};
const boxed: PaintsPart = (marks, draw) => {
  for (let i = 0; i < 18; i++) {
    marks.add({
      p: [wobble(draw, 0.36), 0.12 + draw() * 0.18, draw() * 0.19],
      n: OVER_THE_BOX,
      dir: [wobble(draw, 1), wobble(draw, 1), 0],
      w: 0.03,
      h: 0.028,
      mark: MARK.petal,
      row: TINT,
      tone: wobble(draw, 0.16),
      face: 0.8,
      seed: draw(),
      flex: 0.006,
    });
  }
};

export const FLOWERS = {
  bunch: blooming(32, bunch),
  dome: blooming(24, dome),
  wands: blooming(24, wands),
  handful: blooming(24, handful),
  foxglove: blooming(16, foxglove),
  florets: blooming(16, florets),
  skirt: leafy(16, skirt),
  carpet: leafy(32, carpet),
  starry: blooming(24, starry),
  sown: blooming(32, sown(0.17, 0.038, [MARK.petal, MARK.lobed, MARK.petal])),
  "sown in a pot": blooming(
    16,
    sown(0.12, 0.028, [MARK.petal, MARK.dots, MARK.lobed]),
  ),
  raceme: blooming(32, raceme),
  box: leafy(24, box),
  boxed: blooming(24, boxed),
} as const;
