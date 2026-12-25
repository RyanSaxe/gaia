// The things that stand about a house, each in a frame whose z points out of the
// wall it stands at.

import type { Vec3 } from "@gaia/numbers";
import type { Draw } from "../beds/chance.ts";
import { coneOf, cylinderOf, discOf, torusOf, turnedOf } from "../bodies.ts";
import { R } from "../paint/light.ts";
import type { Joiner } from "./joiner.ts";
import { SIDES } from "./volumes.ts";

/** A rain barrel with iron hoops. */
export function barrel(joiner: Joiner): void {
  const outline = (
    [
      [0.25, 0],
      [0.31, 0.25],
      [0.32, 0.42],
      [0.31, 0.6],
      [0.26, 0.84],
      [0.22, 0.84],
      [0.22, 0.76],
      [0, 0.76],
    ] as const
  ).map(([x, y]) => [x, y - 0.06] as const);
  joiner.add(turnedOf(outline, 16).shifted(0, 0, 0.36), R.timber, -0.04);
  for (const y of [0.14, 0.64]) {
    const hoop = cylinderOf(0.312, 0.312, 0.05, 16, 1, true);
    joiner.add(hoop.shifted(0, y, 0.36), R.dark, 0.12);
  }
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * 6.28;
    const at = (radius: number, y: number): Vec3 => [
      Math.sin(a) * radius,
      y,
      0.36 + Math.cos(a) * radius,
    ];
    joiner.bar(at(0.3, 0.02), at(0.315, 0.7), 0.015, R.dark, 0.2, 0.01);
  }
  const water = discOf(0.22, 14)
    .turnedX(-Math.PI / 2)
    .shifted(0, 0.72, 0.36);
  joiner.add(water, R.glass, 0.1);
}

export function bench(joiner: Joiner): void {
  joiner.box([0, 0.44, 0.34], [1.3, 0.06, 0.4], R.timber, 0.06);
  for (const x of [-0.52, 0.52]) {
    joiner.box([x, 0.2, 0.34], [0.08, 0.44, 0.34], R.timber, -0.04);
  }
  joiner.box([0, 0.8, 0.14], [1.3, 0.1, 0.05], R.timber, 0.04);
  joiner.box([0, 0.64, 0.14], [1.3, 0.08, 0.05], R.timber, 0.02);
  for (const x of [-0.6, 0.6]) {
    joiner.box([x, 0.6, 0.14], [0.07, 0.6, 0.06], R.timber);
  }
}

/** A spade, a rake and a broom, leaning on the wall. */
export function tools(joiner: Joiner, draw: Draw): void {
  const shaft = (x: number, h: number): void => {
    const lean = 0.1 * (draw() - 0.3);
    joiner.bar([x, -0.05, 0.32], [x + lean, h, 0.06], 0.035, R.timber, 0.06);
  };
  shaft(-0.22, 1.35);
  joiner.box([-0.22, 0.1, 0.33], [0.2, 0.28, 0.03], R.slate, -0.05);
  shaft(0.02, 1.5);
  joiner.box([0.02, 0.04, 0.33], [0.36, 0.04, 0.03], R.slate, -0.05);
  for (let i = 0; i < 6; i++) {
    const at: Vec3 = [0.02 - 0.15 + i * 0.06, 0, 0.35];
    joiner.box(at, [0.014, 0.1, 0.02], R.slate, -0.05);
  }
  shaft(0.26, 1.25);
  joiner.add(coneOf(0.13, 0.36, 9).shifted(0.26, 0.1, 0.32), R.straw);
}

/** A watering can. */
export function can(joiner: Joiner): void {
  const body = cylinderOf(0.13, 0.14, 0.26, 12).shifted(0, 0.12, 0.4);
  joiner.add(body, R.slate, 0.08);
  joiner.bar([0.12, 0.08, 0.4], [0.34, 0.3, 0.42], 0.035, R.slate, 0.08);
  const handle = torusOf(0.12, 0.014, 6, 14, 3.14).shifted(0, 0.25, 0.4);
  joiner.add(handle, R.slate, 0.1);
}

/** Two worn steps before the kitchen door. */
export function doorstep(joiner: Joiner): void {
  joiner.box([0, -0.3, 0.32], [1.3, 0.72, 0.6], R.stone);
  joiner.box([0, -0.42, 0.68], [1.6, 0.72, 0.5], R.stone, 0.03);
}

/** The brackets under a small roof, at a height. */
export function brackets(joiner: Joiner, y: number): void {
  for (const s of SIDES) {
    const x = s * 0.7;
    joiner.box([x, y, 0.36], [0.09, 0.1, 0.72], R.timber);
    joiner.bar([x, y - 0.5, 0.05], [x, y - 0.03, 0.6], 0.08, R.timber);
  }
}
