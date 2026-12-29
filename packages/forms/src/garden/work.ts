// The things of a working day that a household leaves out: hives, a woodpile, a
// bench and a wheelbarrow.

import { type Vec3, drawsFrom, lerp, noise, oneOf } from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { bush } from "../beds/mound.ts";
import type { Ground } from "../beds/plot.ts";
import { boxOf, cylinderOf, discOf, torusOf, turnedOf } from "../bodies.ts";
import type { Age } from "../form.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { normalized } from "../paint/turns.ts";
import { hay } from "../shrub/low.ts";
import { Surface } from "../surface.ts";
import { ROUND } from "../shrub/strokes.ts";
import { facets } from "./surfaces.ts";
import { board, pole } from "./timber.ts";
import { MIDDLE, type Site, type Yard, standIn, turf, wildAt } from "./yard.ts";

/** A piece of timber whose broad side runs along x unless told otherwise. */
const post = (
  site: Site,
  from: Vec3,
  to: Vec3,
  [wide, thick]: readonly [wide: number, thick: number],
  tone: number,
  across: Vec3 = [1, 0, 0],
): void => board(site, { from, to, wide, thick, across, row: R.timber, tone });

/** How thick a straw hive is at a height, a little outside its skin. */
const skepAt = (y: number, out: number): number =>
  out - Math.max(0, y - 0.13) ** 1.5 * 0.9;
const SKEP = [
  [0.25, 0],
  [0.265, 0.1],
  [0.25, 0.24],
  [0.19, 0.36],
  [0.1, 0.43],
  [0.045, 0.45],
  [0.04, 0.5],
  [0, 0.52],
] as const;

/** A hive of coiled straw, with its coils and straw streaks tilted cohesively with the body. */
function skep({ paint }: Site, draw: Draw, x: number, tilt: number): void {
  const { wood, bags } = paint;
  const pivotY = 0.36;
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  const rotZ = ([vx, vy, vz]: Vec3): Vec3 => [
    vx * ct - vy * st,
    vx * st + vy * ct,
    vz,
  ];
  const body = turnedOf(SKEP, 14).turnedZ(tilt).shifted(x, pivotY, 0);
  wood.add(body, R.thatch, 0);
  for (let j = 1; j < 8; j++) {
    const y = j * 0.055;
    const coil = torusOf(skepAt(y, 0.268), 0.012, 4, 14)
      .turnedX(Math.PI / 2)
      .shifted(0, y, 0)
      .turnedZ(tilt)
      .shifted(x, pivotY, 0);
    wood.add(coil, R.thatch, -0.1);
  }
  for (let j = 0; j < 90; j++) {
    const a = draw() * ROUND;
    const y = draw() * 0.42;
    const o = skepAt(y, 0.272);
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    const [px, py, pz] = rotZ([cos * o, y, sin * o]);
    bags.solids.add({
      p: [x + px, pivotY + py, pz],
      n: normalized(rotZ([cos, 0.35, sin])),
      dir: rotZ([-sin, 0.25, cos]),
      w: lerp(0.04, 0.09, draw()),
      h: 0.011,
      mark: MARK.streak,
      row: R.thatch,
      tone: wobble(draw, 0.26),
      face: 0,
      lift: 0.014,
      seed: draw(),
    });
  }
}

/** Two or three beehives on stands, of straw or of painted boxes. */
export function hives(yard: Yard, seed: number): void {
  const { age } = yard;
  const draw = drawsFrom(seed);
  const isPoor = age > 2;
  const many = isPoor ? 2 : 3;
  const isStraw = noise(seed % 83, 2) > 0.45;
  standIn(yard, MIDDLE, (site) => {
    const { wood } = site.paint;
    for (let i = 0; i < many; i++) {
      const at = (i - (many - 1) / 2) * 0.74;
      const tilt = isPoor ? wobble(draw, 0.3) : 0;
      const box = (
        [w, h, d]: Vec3,
        y: number,
        row: number,
        tone: number,
      ): void =>
        wood.add(
          boxOf(w, h, d)
            .turnedZ(tilt)
            .shifted(at - tilt * y, y, wobble(draw, 0.01)),
          row,
          tone,
        );
      for (const e of [-0.18, 0.18]) {
        for (const d of [-0.15, 0.15]) {
          const foot: Vec3 = [at + e, -0.12, d];
          post(site, foot, [at + e, 0.32, d], [0.05, 0.05], -0.05);
        }
      }
      box([0.56, 0.05, 0.56], 0.33, R.timber, 0.02);
      if (isStraw) skep(site, draw, at, tilt);
      else {
        const row = oneOf([R.white, R.sky, R.cream, R.rosy], draw);
        box([0.46, 0.26, 0.42], 0.49, row, -0.04);
        box([0.46, 0.2, 0.42], 0.73, row, 0);
        box([0.54, 0.05, 0.5], 0.85, R.slate, 0.05);
      }
      // The way in, tilted cohesively with the hive body.
      const door = boxOf(0.16, 0.03, 0.03);
      if (isStraw) {
        wood.add(
          door.shifted(0, 0.03, 0.26).turnedZ(tilt).shifted(at, 0.36, 0),
          R.dark,
          0,
        );
      } else {
        wood.add(
          door.turnedZ(tilt).shifted(at - tilt * 0.39, 0.39, 0.22),
          R.dark,
          0,
        );
      }
    }
  });
  turf(yard, { ...MIDDLE, n: 16, wide: 0.9, wild: wildAt(age) });
}

/** How many layers of logs are left in a woodpile, and the share of them that is missing. */
const PILES = [
  { layers: 6, gone: 0 },
  { layers: 5, gone: 0 },
  { layers: 4, gone: 0.05 },
  { layers: 3, gone: 0.2 },
  { layers: 2, gone: 0.4 },
] as const;
const PILE = 1.5;
const LOG = 0.085;

function logs({ paint: { wood } }: Site, draw: Draw, age: Age): void {
  const { layers, gone } = PILES[age];
  for (let j = 0; j < layers; j++) {
    for (let i = 0; i < 9 - (j % 2); i++) {
      if (draw() < gone) continue;
      const thick = LOG * lerp(0.82, 1.08, draw());
      const long = 0.5 + wobble(draw, 0.07);
      const x = (i + 0.5 + (j % 2) * 0.5) * (PILE / 9) - PILE / 2;
      const y = LOG + j * LOG * 1.72;
      const tone = wobble(draw, 0.1);
      const out = wobble(draw, 0.03);
      const log = cylinderOf(thick, thick, long, 8, 1, true)
        .turnedX(Math.PI / 2)
        .shifted(x, y, out);
      wood.add(log, R.bark, tone - 0.06);
      // Its pale ends share its rim. Being small, they would otherwise be dropped before the log from afar, and the stack turn dark.
      for (const e of [-1, 1]) {
        const cut = discOf(thick, 8);
        const end = e < 0 ? cut.turnedY(Math.PI) : cut;
        wood.add(
          end.shifted(x, y, out + (e * long) / 2),
          R.thatch,
          0.02 + tone,
        );
      }
    }
  }
}

/** A chopping block with chips about it, and its axe if anybody comes back for it. */
function block(site: Site, draw: Draw, age: Age): void {
  const { wood } = site.paint;
  const body = cylinderOf(0.2, 0.23, 0.42, 10).shifted(0.35, 0.17, 0.75);
  wood.add(body, R.bark, -0.02);
  const top = discOf(0.19, 10)
    .turnedX(-Math.PI / 2)
    .shifted(0.35, 0.385, 0.75);
  wood.add(top, R.thatch, 0.04);
  if (age < 2) {
    const from: Vec3 = [0.36, 0.42, 0.75];
    post(site, from, [0.62, 0.98, 0.78], [0.035, 0.025], 0.05, [0, 0, 1]);
    board(site, {
      from: [0.3, 0.42, 0.75],
      to: [0.43, 0.46, 0.75],
      wide: 0.13,
      thick: 0.03,
      across: UP,
      row: R.slate,
      tone: 0.05,
    });
  }
  for (let i = 0; i < 9; i++) {
    const chip = boxOf(0.07, 0.015, 0.03)
      .turnedY(draw() * 3)
      .shifted(0.35 + wobble(draw, 1), 0.02, 0.78 + wobble(draw, 0.7));
    wood.add(chip, R.thatch, 0.02);
  }
}

export function woodpile(yard: Yard, seed: number): void {
  const { age } = yard;
  const draw = drawsFrom(seed + 2);
  const lean = PILE / 2 + 0.09 + (age > 2 ? 0.1 : 0);
  standIn(yard, MIDDLE, (site) => {
    for (const e of [-1, 1]) {
      for (const d of [-0.2, 0.2]) {
        pole(site.paint, {
          line: [
            [e * (PILE / 2 + 0.06), -0.2, d],
            [e * lean, 1.05, d],
          ],
          thick: [0.035, 0.028],
          row: R.bark,
          tone: 0.06,
          seed: 7,
          sides: 5,
        });
      }
    }
    logs(site, draw, age);
    block(site, draw, age);
  });
  turf(yard, { ...MIDDLE, n: 16, wide: 0.8, wild: wildAt(age) });
}

/** How far a bench has sunk at one end. */
const SUNK = [0, 0, 0.02, 0.08, 0.2] as const;

/** A bench with arms and a back, which it loses at the end. */
export function bench(yard: Yard): void {
  const { draw, age } = yard;
  const long = 0.66;
  const y = (u: number): number => SUNK[age] * u;
  standIn(yard, MIDDLE, (site) => {
    for (const e of [-0.55, 0.55]) {
      post(
        site,
        [e, -0.15, -0.17],
        [e, 0.86, -0.17 - 0.07],
        [0.065, 0.065],
        -0.04,
      );
      post(site, [e, -0.15, 0.17], [e, 0.42, 0.17], [0.065, 0.065], -0.04);
      post(site, [e, 0.62, -0.2], [e, 0.62, 0.2], [0.06, 0.04], 0.04);
    }
    for (const d of [-0.12, 0, 0.12]) {
      const from: Vec3 = [-long, 0.44 + y(-long), d];
      const to: Vec3 = [long, 0.44 + y(long), d];
      const tone = 0.07 + wobble(draw, 0.04);
      post(site, from, to, [0.105, 0.03], tone, [0, 0, 1]);
    }
    if (age === 4) return;
    for (const h of [0.62, 0.77]) {
      const back = -0.2 - (h - 0.6) * 0.15;
      const from: Vec3 = [-long, h + y(-long), back];
      post(site, from, [long, h + y(long), back], [0.1, 0.025], 0.04, UP);
    }
  });
  turf(yard, { ...MIDDLE, n: 12, wide: 0.5, wild: wildAt(age) });
}

type Quad = readonly [a: Vec3, b: Vec3, c: Vec3, d: Vec3];

/** A thin board with a back of its own, from its four corners. */
function panel([a, b, c, d]: Quad): Surface {
  const flat = facets([a, b, c, a, c, d, a, c, b, a, d, c]);
  const places = Float32Array.from(flat.positions);
  for (let i = 18; i < 36; i++) {
    const n = flat.normals[i] as number;
    places[i] = (flat.positions[i] as number) + 0.012 * n;
  }
  return new Surface(places, flat.normals, flat.index);
}

/** How high the bed of the barrow is. */
const BED = 0.3;
const FLOOR: Quad = [
  [-0.2, BED + 0.05, 0.4],
  [0.2, BED + 0.05, 0.4],
  [0.24, BED + 0.12, -0.35],
  [-0.24, BED + 0.12, -0.35],
];
const BRIM: Quad = [
  [-0.3, BED + 0.34, 0.56],
  [0.3, BED + 0.34, 0.56],
  [0.36, BED + 0.4, -0.42],
  [-0.36, BED + 0.4, -0.42],
];

function wheel(site: Site): void {
  const tire = torusOf(0.19, 0.03, 6, 16)
    .turnedY(Math.PI / 2)
    .shifted(0, 0.2, 0.74);
  site.paint.wood.add(tire, R.timber, -0.1);
  for (let i = 0; i < 3; i++) {
    const y = 0.18 * Math.cos(i * 1.05);
    const z = 0.18 * Math.sin(i * 1.05);
    const from: Vec3 = [0, 0.2 - y, 0.74 - z];
    post(site, from, [0, 0.2 + y, 0.74 + z], [0.03, 0.03], 0);
  }
}

/** A wheelbarrow with flowers in it, or with grass that has grown through it. */
export function barrow(yard: Yard, seed: number): void {
  const { age } = yard;
  const draw = drawsFrom(seed);
  const flat: Ground = {
    height: () => BED + 0.2,
    normal: () => UP,
    tone: () => -0.1,
    onPath: () => 0,
  };
  standIn(yard, MIDDLE, (site) => {
    for (const e of [-1, 1]) {
      const [back, front]: readonly Vec3[] = [
        [e * 0.14, BED - 0.02, 0.62],
        [e * 0.3, BED + 0.16, -0.85],
      ];
      post(site, back as Vec3, front as Vec3, [0.05, 0.045], 0.04);
      const top: Vec3 = [e * 0.24, BED + 0.1, -0.3];
      post(site, top, [e * 0.26, -0.02, -0.34], [0.045, 0.045], -0.04);
    }
    const { wood } = site.paint;
    wood.add(panel(FLOOR), R.timber, -0.05);
    for (const [i, tone] of [0.05, 0, 0.02, -0.02].entries()) {
      const next = (i + 1) % 4;
      const side = [FLOOR[i], FLOOR[next], BRIM[next], BRIM[i]];
      wood.add(panel(side as unknown as Quad), R.timber, tone);
    }
    wheel(site);
    if (age > 2) {
      hay(site, draw, { x: 0, z: 0, high: 0.8, n: 12, dry: 0.3, spread: 0.2 });
      return;
    }
    const row = oneOf([R.coral, R.gold, R.rose, R.daisy], draw);
    const size = { x: 0, z: 0.05, w: 0.3, h: 0.3, n: 130, bunches: 9 };
    bush(site, draw, flat, { ...size, row });
  });
  turf(yard, { ...MIDDLE, n: 10, wide: 0.4, wild: wildAt(age) });
}
