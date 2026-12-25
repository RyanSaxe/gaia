// What makes one kind of tree another: a plan drawn at scale 1, standing at the
// origin.

import { TAU, type Vec3, lerp, smooth } from "@gaia/numbers";
import type { Mass } from "./lobes.ts";

export interface Plan {
  readonly stem: readonly Vec3[];
  readonly girth: number;
  /** How far its roots spread, against its girth. */
  readonly roots: number;
  readonly masses: readonly Mass[];
  /** How far its limbs rise before they reach their masses, against their length. */
  readonly lift: number;
  /** How many lobes a mass opens into, and how close they lie. */
  readonly lobes: number;
  readonly tight?: number;
  /** How much of the crown is open to the sky. */
  readonly air?: number;
}

const ring = (a: number, o: number, y: number): Vec3 => [
  Math.cos(a) * o,
  y,
  Math.sin(a) * o,
];

/** Broad and low, wider than it is tall, with limbs that leave the bole early and one that reaches far out. */
function oak(draw: () => number): Plan {
  const first = draw() * TAU;
  const s = draw() < 0.5 ? -1 : 1;
  const around = Array.from({ length: 6 }, (_, i): Mass => {
    const o = 3.0 + 1.1 * draw();
    const a = first + (i * TAU) / 6 + (draw() - 0.5) * 0.5;
    const y = lerp(6.1, 4.5, ((i * 5) % 6) / 5) + 0.3 * draw();
    return {
      c: ring(a, o, y),
      r: [1.75 + 0.4 * draw(), 1.15 + 0.2 * draw()],
      t: 0.36 + 0.3 * draw(),
    };
  });
  return {
    stem: [
      [0, 0, 0],
      [0.1 * s, 1.3, 0.05],
      [-0.08 * s, 2.8, 0],
      [0.18 * s, 4.6, 0.12],
      [0.25 * s, 7, 0],
    ],
    girth: 0.4,
    roots: 2,
    masses: [
      { c: [0.3 * s, 7.5, 0], r: [2.1, 1.35], t: 0.98 },
      { c: ring(first + 1, 1.5, 6.5), r: [1.9, 1.25], t: 0.78 },
      ...around,
      { c: ring(first + 3, 1.6, 6.2), r: [1.8, 1.2], t: 0.7 },
      { c: ring(first + 5, 1.7, 5.5), r: [1.8, 1.1], t: 0.6 },
      { c: ring(first + 0.4, 5, 4.1), r: [1.5, 0.95], t: 0.33 },
    ],
    lift: 0.2,
    lobes: 5,
  };
}

/** Tall, even and round-shouldered, its crown an egg on a straight stem. */
function lime(draw: () => number): Plan {
  const first = draw() * TAU;
  const around = Array.from({ length: 9 }, (_, i): Mass => {
    const f = i / 8;
    const o =
      1.95 * Math.sin(Math.PI * (0.24 + 0.6 * f)) * (0.85 + 0.3 * draw());
    return {
      c: ring(first + i * 2.4, o, lerp(3.5, 8.3, f)),
      r: [1.7 + 0.25 * draw() - 0.3 * f, 1.4],
      t: lerp(0.24, 0.72, f),
    };
  });
  return {
    stem: [
      [0, 0, 0],
      [0.06, 2, 0.04],
      [-0.05, 4.4, 0],
      [0.05, 9.2, 0],
    ],
    girth: 0.27,
    roots: 1.5,
    masses: [{ c: [0, 9.3, 0], r: [1.6, 1.5], t: 0.98 }, ...around],
    lift: 0.08,
    lobes: 4,
  };
}

/** A tall narrow flame: one unbroken body, widest a third of the way up. */
function poplar(draw: () => number): Plan {
  const first = draw() * TAU;
  const around = Array.from({ length: 11 }, (_, i): Mass => {
    const f = i / 10;
    const w = 1.55 * (1 - 0.66 * f ** 1.35) * smooth(-0.4, 0.3, f);
    return {
      c: ring(first + i * 2.4, 0.14 * w, lerp(2.7, 11.5, f)),
      r: [w * (0.95 + 0.1 * draw()), 1.6],
      t: Math.max(0.06, lerp(0.1, 0.8, f)),
    };
  });
  return {
    stem: [
      [0, 0, 0],
      [0.05, 3, 0],
      [-0.04, 7, 0.03],
      [0, 12.4, 0],
    ],
    girth: 0.24,
    roots: 1.3,
    masses: [{ c: [0, 12.6, 0], r: [0.36, 1.4], t: 0.98 }, ...around],
    lift: -0.1,
    lobes: 4,
    tight: 0.38,
    air: 0.1,
  };
}

export const PLANS = { oak, lime, poplar } as const;
