// What stands in the middle of an old bed: something somebody once set there,
// which the flowers have half taken back.

import {
  type Vec3,
  add,
  along,
  dot,
  fbm,
  lerp,
  mix,
  oneOf,
  scale,
  smooth,
} from "@gaia/numbers";
import { UP, about, strayed, wobble } from "../beds/chance.ts";
import { boxOf, discOf, planeOf } from "../bodies.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { normalized } from "../paint/turns.ts";
import { layRoundwood } from "../roundwood.ts";
import { bunch } from "../shrub/blossom.ts";
import type { Bough } from "../shrub/boughs.ts";
import type { Grown } from "../shrub/growing.ts";
import { heap } from "../shrub/heap.ts";
import { type Making, bench, wall } from "../shrub/made.ts";
import { ROUND, anyWay, leaf, placeOn, stalk } from "../shrub/strokes.ts";
import { lathed, weathered } from "../shrub/worn.ts";
import { Surface } from "../surface.ts";
import { ring } from "./stems.ts";

/** The colors of a bed: most of its flowers, some, and a few. */
export type Trio = readonly [main: number, near: number, accent: number];

/** Someone who sets a thing down in a bed. */
export interface Setting extends Making {
  readonly hues: Trio;
}

/** Sets it down, and tells the ground it keeps clear and its height. */
type Center = (of: Setting) => Grown;

/** The marks of the brush on old stone: long dabs a little lighter and darker than the stone, rain streaks below its ledges, and worn pale edges. */
function hewn(
  { planter, draw }: Setting,
  radius: (y: number) => number,
  high: number,
  n: number,
): void {
  for (let i = 0; i < n; i++) {
    const y = high * lerp(0.02, 0.99, draw());
    const out = ring(draw() * ROUND);
    const isStreak = draw() < 0.4;
    const s = lerp(0.025, 0.055, draw());
    const o = radius(y);
    const [w, h] = isStreak ? [1.5, 0.32] : [1.2, 0.55];
    const dir: Vec3 = isStreak
      ? [wobble(draw, 0.2), 1, wobble(draw, 0.2)]
      : [-out[2], wobble(draw, 0.5), out[0]];
    planter.paint.bags.leaves.add({
      p: [out[0] * o * 1.015, y, out[2] * o * 1.015],
      n: out,
      dir,
      w: s * w,
      h: s * h,
      mark: oneOf([MARK.blot, MARK.dab, MARK.ragged], draw),
      row: draw() < 0.8 ? R.stone : R.lichen,
      tone:
        -0.1 -
        0.05 +
        0.13 * dot(out, SUNUP) -
        0.12 * smooth(0.3, 0, y) +
        wobble(draw, 0.11),
      face: 0,
      lift: 0.006,
      flex: 0,
      seed: 0.5,
    });
  }
}

/** A collar of leaves and low flowers, so that whatever stands here rises out of the bed. */
function collar(
  { planter, draw, care, hues }: Setting,
  radius: number,
  high: number,
  out = 0,
): void {
  const first = draw() * ROUND;
  const boughs = Array.from({ length: 5 }, (_, i): Bough => {
    const a = first + i * 1.257 + wobble(draw, 0.5);
    const k = radius * lerp(0.6, 0.9, draw());
    const t = high * lerp(0.6, 1.1, draw());
    const o = radius + out;
    return {
      c: [Math.cos(a) * o, t * 0.4, Math.sin(a) * o],
      r: [k, t * 0.6, k],
    };
  });
  heap(planter, draw, boughs, {
    n: 700,
    care,
    contrast: 0.85,
    blooms: Math.round(30 * care.bloom),
    bloom: (p, d, light) =>
      bunch(planter, draw, {
        p,
        d,
        row: draw() < 0.6 ? hues[1] : hues[2],
        near: hues[0],
        many: 4,
        size: 0.027,
        wide: 0.07,
        light,
        eye: R.sun,
      }),
  });
}

const blocked = ({ solids }: Setting, radius: number, height: number): number =>
  solids.push({ at: [0, 0, 0], radius, height });

/** How much light reaches a leaf that looks `out`, 0 to 1. */
const lightOn = (out: Vec3): number =>
  smooth(-0.8, 0.9, dot([out[0], 0.4, out[2]], SUNUP));

/** Three leaves of a climber at one place, and sometimes a small bunch of flowers. */
function climbing(
  { planter, draw, care }: Setting,
  p: Vec3,
  out: Vec3,
  {
    size,
    face,
    dry,
    bloom,
    hues: [row, near],
  }: {
    readonly size: readonly [long: number, wide: number];
    readonly face: number;
    /** The ramps of its dry leaves. */
    readonly dry: readonly number[];
    /** The chance of flowers, at its best. */
    readonly bloom: number;
    readonly hues: readonly [row: number, near: number];
  },
): void {
  const light = lightOn(out);
  const green = light > 0.5 ? R.leaf : R.deep;
  for (let j = 0; j < 3; j++) {
    leaf(planter.paint.bags.leaves, {
      p,
      dir: about(out, 2, draw),
      long: size[0],
      wide: size[1],
      row: draw() < care.dry * 0.4 ? oneOf(dry, draw) : green,
      tone: lerp(-0.16, 0.08, light) + wobble(draw, 0.05),
      n: out,
      mark: MARK.dab,
      face,
    });
  }
  if (draw() >= bloom * care.bloom) return;
  bunch(planter, draw, {
    p: along(p, out, 0.04),
    d: out,
    row,
    near,
    many: 3,
    size: 0.036,
    wide: 0.07,
    light,
    eye: R.sun,
  });
}

/** A sundial on a worn pillar. */
const sundial: Center = (of) => {
  const { planter, draw, care, hues } = of;
  const { paint } = planter;
  const h = lerp(0.85, 1.05, draw());
  const tilt = wobble(draw, 0.05 + 0.3 * care.lean);
  lathed(paint, draw, {
    outline: [
      [0.001, -0.12],
      [0.27, -0.12],
      [0.27, 0.08],
      [0.22, 0.11],
      [0.13, 0.16],
      [0.1, 0.24],
      [0.115, h * 0.5],
      [0.09, h - 0.14],
      [0.15, h - 0.08],
      [0.21, h - 0.05],
      [0.215, h],
      [0.001, h + 0.004],
    ],
    row: R.stone,
    tilt,
  });
  if (care.leaf > 0.5) {
    // Its hand, seen from both sides.
    const hand: readonly Vec3[] = [
      [-0.12, h + 0.005, 0],
      [0.1, h + 0.005, 0],
      [0.1, h + 0.14, 0],
      [-0.12, h + 0.005, 0.008],
      [0.1, h + 0.14, 0.008],
      [0.1, h + 0.005, 0.008],
    ];
    paint.wood.add(Surface.of(hand, [0, 1, 2, 3, 4, 5]), R.bark, -0.12);
  }
  const thick = (y: number): number => {
    if (y < 0.12) return 0.27;
    return y < h - 0.12 ? lerp(0.13, 0.1, y / h) : 0.21;
  };
  if (Math.abs(tilt) < 0.08) hewn(of, thick, h, 150);
  weathered(paint.bags.leaves, draw, thick, h * 0.8, 220);
  collar(of, 0.26, 0.42);
  blocked(of, 0.3, h);
  // A climber wound up its foot.
  const start = draw() * ROUND;
  const high = h * 0.7;
  for (let i = 0; i < 60 * lerp(0.4, 1, care.leaf); i++) {
    const t = Math.sqrt(draw());
    const a = start + t * 0.9 * ROUND + wobble(draw, 1);
    const y = high * t;
    const o = 0.13 + 0.1 * smooth(0.4, 0, y) + 0.05 * draw();
    const out = ring(a);
    climbing(of, [out[0] * o, y, out[2] * o], out, {
      size: [0.08, 0.05],
      face: 0.4,
      dry: [R.moss, R.straw, R.moss],
      bloom: 0.2,
      hues: [hues[1], hues[2]],
    });
  }
  return { radius: 0.3, height: h + 0.15 };
};

/** A stone urn that has spilled over. */
const urn: Center = (of) => {
  const { planter, draw, care, hues } = of;
  const { paint } = planter;
  const h = lerp(0.75, 0.95, draw());
  lathed(paint, draw, {
    outline: [
      [0.001, -0.12],
      [0.24, -0.12],
      [0.24, 0.14],
      [0.2, 0.17],
      [0.09, 0.22],
      [0.075, 0.3],
      [0.16, 0.38],
      [0.25, h * 0.68],
      [0.265, h - 0.09],
      [0.24, h - 0.05],
      [0.3, h - 0.02],
      [0.3, h + 0.01],
      [0.25, h],
      [0.001, h - 0.05],
    ],
    row: R.stone,
    tilt: wobble(draw, 0.03 + 0.25 * care.lean),
  });
  const thick = (y: number): number => {
    if (y < 0.16) return 0.24;
    if (y < 0.34) return 0.09;
    if (y >= h * 0.68) return 0.265;
    return lerp(0.13, 0.25, smooth(0.34, h * 0.68, y));
  };
  if (care.lean < 0.3) hewn(of, thick, h, 170);
  weathered(paint.bags.leaves, draw, thick, h, 240);
  collar(of, 0.27, 0.4);
  blocked(of, 0.32, h);
  const spilled: readonly Bough[] = [
    { c: [0, h, 0], r: [0.32, 0.22, 0.32] },
    { c: [0.2, h - 0.09, 0.14], r: [0.17, 0.22, 0.17] },
    { c: [-0.2, h - 0.04, 0.1], r: [0.17, 0.17, 0.17] },
  ];
  heap(planter, draw, spilled, {
    n: 420,
    care,
    low: h - 0.3,
    blooms: Math.round(22 * care.bloom),
    bloom: (p, d, light) =>
      bunch(planter, draw, {
        p,
        d,
        row: hues[0],
        near: hues[1],
        many: 4,
        size: 0.028,
        wide: 0.07,
        light,
        eye: R.sun,
      }),
  });
  return { radius: 0.3, height: h + 0.25 };
};

/** A four-legged wooden obelisk with a climber in it. */
const obelisk: Center = (of) => {
  const { planter, draw, care, hues } = of;
  const { paint } = planter;
  const h = lerp(1.6, 1.95, draw());
  const loose = 0.08 + 0.7 * care.lean;
  const lean: Vec3 = [wobble(draw, loose), 0, wobble(draw, loose)];
  /** A place on leg `k`. */
  const on = (k: number, t: number): Vec3 =>
    add(scale(ring(k * 1.571 + 0.785), lerp(0.3, 0.035, t)), [
      lean[0] * t,
      h * t - 0.06,
      lean[2] * t,
    ]);
  const lath = (
    line: readonly Vec3[],
    [from, to]: readonly [number, number],
    sides: number,
    seed: number,
    tone: number,
  ): void =>
    layRoundwood(paint.wood, {
      line,
      radius: (t) => lerp(from, to, t),
      row: R.timber,
      tone,
      sides,
      uneven: 0.1,
      seed,
    });
  for (let k = 0; k < 4; k++) {
    const leg = [0, 0.35, 0.7, 1].map((t) => on(k, t));
    lath(leg, [0.019, 0.015], 5, k + 1, -0.08);
  }
  for (const t of [0.2, 0.45, 0.7]) {
    for (let k = 0; k < 4; k++) {
      if (draw() <= care.dry * 0.7) continue;
      const end = on(k + 1, t + wobble(draw, 0.05 * care.dry));
      lath([on(k, t), end], [0.012, 0.012], 4, k + 9, -0.1);
    }
  }
  lathed(paint, draw, {
    outline: [
      [0.001, h - 0.07],
      [0.05, h - 0.06],
      [0.06, h - 0.01],
      [0.03, h + 0.07],
      [0.001, h + 0.1],
    ],
    row: R.timber,
    x: lean[0],
    z: lean[2],
    sides: 10,
  });
  // Three stems wind up it from leg to leg, and every leaf sits on one of them.
  for (let v = 0; v < 3; v++) {
    const first = v * 1.33 + draw();
    const turns = lerp(2.4, 5, draw());
    const top = lerp(0.62, 1, draw()) * lerp(0.7, 1, care.leaf);
    const vine = Array.from({ length: 15 }, (_, i): Vec3 => {
      const t = (i / 14) * top;
      const u = first + turns * t;
      const leg = Math.floor(u);
      return scale(mix(on(leg, t), on(leg + 1, t), u - leg), 1.03);
    });
    stalk(paint.bags.leaves, vine, {
      wide: 0.007,
      row: oneOf([R.moss, R.bark], draw),
      tone: -0.14,
      flex: 0.002,
    });
    for (let i = 0; i < 100 * lerp(0.4, 1, care.leaf); i++) {
      const t = draw() ** 0.8;
      const p = placeOn(vine, t);
      const out = normalized([
        p[0] - lean[0] * t * top,
        0.12,
        p[2] - lean[2] * t * top,
      ]);
      climbing(of, add(p, strayed(draw, 0.12, 0.12, 0.12)), out, {
        size: [0.075, 0.045],
        face: 0.45,
        dry: [R.moss, R.straw],
        bloom: 0.3,
        hues: [hues[0], hues[1]],
      });
    }
  }
  collar(of, 0.3, 0.34);
  blocked(of, 0.3, 1);
  return { radius: 0.3, height: h + 0.1 };
};

const COILS = 9;

/** A straw beehive on a flat stone. */
const skep: Center = (of) => {
  const { planter, draw, care } = of;
  const { paint } = planter;
  const wide = 0.23;
  lathed(paint, draw, {
    outline: [
      [0.001, -0.12],
      [0.3, -0.12],
      [0.31, 0.12],
      [0.28, 0.19],
      [0.001, 0.2],
    ],
    row: R.stone,
    sides: 12,
    rough: 0.09,
  });
  const coils = Array.from({ length: COILS }, (_, i) => {
    const t = i / COILS;
    const o = wide * Math.sqrt(1 - (t * 0.98) ** 2.6);
    return [
      [o * 0.95, 0.2 + t * 0.37],
      [o, 0.2 + (t + 0.5 / COILS) * 0.37],
    ] as const;
  }).flat();
  lathed(paint, draw, {
    outline: [[0.001, 0.2], ...coils, [0.001, 0.585]],
    row: R.straw,
    tone: -0.06,
    tilt: wobble(draw, 0.04 + 0.3 * care.lean),
    rough: 0.05,
  });
  const door = discOf(0.045, 10).turnedY(0.3).shifted(0.066, 0.255, 0.224);
  paint.wood.add(door, R.dark);
  // Coils of straw, each a row of slanting touches, darker in the seam between two.
  for (let i = 0; care.lean < 0.3 && i < 300; i++) {
    const t = draw() * 0.97;
    const seam = Math.abs(((t * COILS) % 1) - 0.5) * 2;
    const out = ring(draw() * ROUND);
    const o = wide * Math.sqrt(1 - t ** 2.6) * 1.015;
    paint.bags.leaves.add({
      p: [out[0] * o, 0.2 + t * 0.37, out[2] * o],
      n: out,
      dir: [-out[2], 0.35, out[0]],
      w: 0.034,
      h: 0.011,
      mark: MARK.streak,
      row: draw() < 0.75 ? R.straw : R.thatch,
      tone: -0.1 - 0.13 * seam + 0.12 * dot(out, SUNUP) + wobble(draw, 0.07),
      face: 0,
      lift: 0.008,
      flex: 0,
      seed: 0.5,
    });
  }
  weathered(paint.bags.leaves, draw, () => 0.3, 0.2, 90);
  collar(of, 0.33, 0.26, 0.08);
  blocked(of, 0.33, 0.6);
  return { radius: 0.36, height: 0.6 };
};

/** One slab of a trough, worn a little. */
function slab(
  { planter }: Setting,
  [x, z]: readonly [number, number],
  [w, d]: readonly [number, number],
  [high, long]: readonly [high: number, long: number],
): void {
  const body = boxOf(
    w,
    high + 0.12,
    d,
    Math.round(w * 12),
    5,
    Math.max(1, Math.round(d * 12)),
  );
  const places = Array.from({ length: body.count }, (_, i): Vec3 => {
    const p = body.place(i);
    return [p[0] + x, p[1] + high / 2 - 0.06, p[2] + z];
  });
  const points = places.map(([px, py, pz]): Vec3 => {
    const e = 0.022 * (fbm(px * 5 + 3, pz * 5 + py * 4, 2) - 0.5);
    return [px + e, py - 0.02 * Math.abs(px / long) + e, pz + e];
  });
  const tones = places.map(
    ([px, py, pz]) =>
      -0.1 -
      0.12 * smooth(0.25, 0, py) +
      0.12 * (fbm(px * 3, py * 4 + pz * 3, 2) - 0.5),
  );
  planter.paint.wood.add(Surface.of(points, body.index, tones), R.stone);
}

/** An old stone trough, brim full. */
const trough: Center = (of) => {
  const { planter, draw } = of;
  const { wood, bags } = planter.paint;
  const w = lerp(0.95, 1.2, draw());
  const [d, h, t] = [0.5, 0.4, 0.085];
  slab(of, [0, d / 2 - t / 2], [w, t], [h, w]);
  slab(of, [0, -d / 2 + t / 2], [w, t], [h, w]);
  slab(of, [w / 2 - t / 2, 0], [t, d - 2 * t], [h, w]);
  slab(of, [-w / 2 + t / 2, 0], [t, d - 2 * t], [h, w]);
  const water = planeOf(w - t, d - t)
    .turnedX(-Math.PI / 2)
    .shifted(0, h - 0.07, 0);
  wood.add(water, R.glass, -0.2);
  for (let i = 0; i < 9; i++) {
    const s = lerp(0.03, 0.055, draw());
    bags.leaves.add({
      p: [wobble(draw, w - 0.3), h - 0.06, wobble(draw, d - 0.25)],
      n: UP,
      dir: anyWay(draw),
      w: s,
      h: s * 0.8,
      mark: MARK.dab,
      row: oneOf([R.leaf, R.moss], draw),
      tone: -0.08 + wobble(draw, 0.08),
      face: 0,
      lift: 0.004,
      flex: 0,
      seed: 0.5,
    });
  }
  for (const z of [d / 2, -d / 2]) {
    for (let i = 0; i < 90; i++) {
      const x = wobble(draw, w);
      const y = h * draw() ** 1.3;
      if (fbm(x * 4 + z * 9, y * 5, 2) <= 0.47 + (0.25 * y) / h) continue;
      bags.leaves.add({
        p: [x, y, z * 1.02],
        n: normalized([0, 0.2, Math.sign(z)]),
        dir: anyWay(draw),
        w: 0.035,
        h: 0.024,
        mark: oneOf([MARK.blot, MARK.ragged], draw),
        row: oneOf([R.moss, R.lichen], draw),
        tone: -0.2 + wobble(draw, 0.07),
        face: 0,
        lift: 0.01,
        flex: 0,
        seed: 0.5,
      });
    }
  }
  return { radius: w * 0.5, height: h };
};

/** A shallow stone bowl of water on a foot, where birds come. */
const birdbath: Center = (of) => {
  const { planter, draw, care } = of;
  const { paint } = planter;
  const h = lerp(0.62, 0.78, draw());
  const tilt = wobble(draw, 0.04 + 0.2 * care.lean);
  const thick = (y: number): number => {
    if (y < 0.1) return 0.24;
    if (y < h - 0.16) return lerp(0.15, 0.1, y / h);
    return lerp(0.14, 0.38, smooth(h - 0.16, h, y));
  };
  lathed(paint, draw, {
    outline: [
      [0.001, -0.12],
      [0.24, -0.12],
      [0.23, 0.09],
      [0.15, 0.15],
      [0.105, 0.3],
      [0.1, h - 0.2],
      [0.17, h - 0.13],
      [0.33, h - 0.05],
      [0.385, h],
      [0.36, h + 0.02],
      [0.3, h - 0.02],
      [0.001, h - 0.07],
    ],
    row: R.stone,
    tilt,
  });
  if (Math.abs(tilt) < 0.08) hewn(of, thick, h, 150);
  weathered(paint.bags.leaves, draw, thick, h, 260);
  if (care.dry < 0.6) {
    const water = discOf(0.31, 18)
      .turnedX(-Math.PI / 2)
      .turnedZ(tilt)
      .shifted(0, h - 0.018, 0);
    paint.wood.add(water, R.glass, -0.12);
  }
  collar(of, 0.25, 0.36);
  blocked(of, 0.3, h);
  return { radius: 0.3, height: h + 0.05 };
};

/** The end of a field wall that once closed the garden. */
const wallEnd: Center = (of) => {
  const { draw } = of;
  wall(of, {
    x: 0,
    z: 0,
    a: wobble(draw, 1),
    long: lerp(1.3, 1.8, draw()),
    high: lerp(0.42, 0.6, draw()),
  });
  return { radius: 0.42, height: 0.6 };
};

/** A bench with its back to the flowers. */
const seat: Center = (of) => {
  const toSun = Math.atan2(SUNUP[2], SUNUP[0]);
  bench(of, {
    x: SUNUP[0] * 0.2,
    z: SUNUP[2] * 0.2,
    a: toSun - Math.PI / 2 + wobble(of.draw, 0.5),
    long: 1.2,
  });
  return { radius: 0.5, height: 0.95 };
};

/** Many great beds have nothing in them but flowers. */
const open: Center = () => ({ radius: 0, height: 0 });

/** What may stand in each planting. */
export const CENTERS = {
  border: [sundial, urn, obelisk, seat, open],
  foxgloves: [obelisk, wallEnd, birdbath, open],
  spires: [sundial, urn, obelisk, birdbath, open],
  lilies: [urn, birdbath, seat, open],
  irises: [trough, open, birdbath],
  poppies: [wallEnd, open, birdbath],
  lavender: [skep, sundial, seat, open],
  daisies: [skep, seat, birdbath, open],
  bluebells: [birdbath, wallEnd, open],
  meadow: [skep, wallEnd, open],
} as const satisfies Readonly<Record<string, readonly Center[]>>;
