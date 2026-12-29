// The well: a ring of coursed stone with a worn kerb and dark water in it, under
// a small roof. Where nobody draws from it any more the kerb has tumbled in.

import {
  type Vec3,
  drawsFrom,
  fbm,
  lerp,
  noise,
  oneOf,
  smooth,
} from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { cylinderOf, discOf } from "../bodies.ts";
import type { Age } from "../form.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { FINE } from "../paint/masses.ts";
import type { Parts } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { sprig } from "../shrub/foot.ts";
import { polar } from "../shrub/growing.ts";
import { gridOf } from "../surface.ts";
import { ROUND } from "../shrub/strokes.ts";
import { COURSE } from "./parts.ts";
import { cope, faceOf, stone } from "./stone.ts";
import { board, pole } from "./timber.ts";
import {
  MIDDLE,
  type Site,
  type Yard,
  stand,
  standIn,
  wildAt,
} from "./yard.ts";

/** How far out its ring goes, and how wide its water is. */
const OUT = 0.64;
const IN = 0.43;
/** How high its water stands. */
const WET = 0.1;
const SIDES = 30;

/** How many courses have broken down on its bad side, by its age. */
const BROKEN = [0, 0, 0, 1.6, 3.2] as const;

/** A well while it is painted round its own middle. */
interface Sunk {
  readonly parts: Parts;
  readonly site: Site;
  readonly draw: Draw;
  readonly age: Age;
  readonly k: number;
  /** How high its ring still is at an angle. */
  readonly head: (a: number) => number;
}

/** The dark heart of the ring, under its stones. */
function ringOf({ site, head }: Sunk): void {
  const body = gridOf(
    (u, v) => {
      const a = -u * ROUND;
      const h = head(a);
      const outline = [
        [OUT + 0.03, -0.3],
        [OUT, h - 0.05],
        [OUT - 0.04, h],
        [IN + 0.03, h],
        [IN, h - 0.05],
        [IN - 0.02, -0.2],
      ] as const;
      const [d, y] = outline[Math.round(v * 5)] as readonly [number, number];
      return polar(a, d, y);
    },
    SIDES,
    5,
  );
  const tone = [-0.26, -0.14, -0.12, -0.14, -0.2, -0.4].flatMap((v) =>
    Array.from({ length: SIDES + 1 }, () => v),
  );
  const look = { row: R.stone, patch: 0.5, rough: 0.14 };
  site.paint.washes.push({ mesh: body, tone, ...look });
}

/** Courses of stone on the outside of the ring, or on the inside down to the water. */
function facesOf(sunk: Sunk, isInner: boolean): void {
  const { site, draw, k, head } = sunk;
  const { solids } = site.paint.bags;
  const { d, many, e, dim } = isInner
    ? { d: IN, many: 11, e: -1, dim: -0.12 }
    : { d: OUT, many: 16, e: 1, dim: 0 };
  for (let c = 0; c < 6; c++) {
    for (let i = 0; i < many; i++) {
      const a = ((i + (c % 2) * 0.5 + wobble(draw, 0.2)) / many) * ROUND;
      const y = 0.6 - (c + 0.5) * COURSE;
      const wider = isInner ? 0 : 0.03 * smooth(0.6, -0.3, y);
      const far = d + 0.014 * e + wider;
      if (y + 0.05 > head(a) || y < (isInner ? WET : -0.05)) continue;
      const [cos, sin] = [Math.cos(a), Math.sin(a)];
      const marks = faceOf(draw, {
        at: (along, up) => polar(a + along / d, far, y + up),
        n: normalized([cos * e, 0.1, sin * e]),
        dir: [-sin, wobble(draw, 0.05), cos],
        l: lerp(0.09, 0.14, draw()),
        tone:
          -0.12 +
          dim +
          0.16 * (fbm(cos + k, c * 0.3 + sin, 2) - 0.5) +
          wobble(draw, 0.05),
      });
      for (const mark of marks) solids.add(mark);
    }
  }
}

const KERB = 11;
/** The stones of the kerb. Most are gone where the ring has broken down. */
function kerbOf({ parts, site, draw, head }: Sunk): void {
  for (let i = 0; i < KERB; i++) {
    const a = ((i + wobble(draw, 0.14)) / KERB) * ROUND;
    const h = head(a);
    if (h < 0.6 && draw() < 0.6) continue;
    const at = polar(a, 0.535, h + 0.025);
    stand(site.paint, parts, at, -a - Math.PI / 2, (own) =>
      cope(own.paint, draw, [
        0.165 + wobble(draw, 0.02),
        0.06 + wobble(draw, 0.016),
        0.145 + wobble(draw, 0.02),
      ]),
    );
  }
}

function waterOf({ site, draw }: Sunk): void {
  const { wood, bags } = site.paint;
  const water = discOf(IN + 0.02, 20)
    .turnedX(-Math.PI / 2)
    .shifted(0, WET, 0);
  wood.add(water, R.dark, -0.03);
  for (let i = 0; i < 7; i++) {
    bags.solids.add({
      p: [wobble(draw, 0.4), WET, wobble(draw, 0.4)],
      n: UP,
      dir: [1, 0, 0.3],
      w: lerp(0.06, 0.16, draw()),
      h: lerp(0.01, 0.03, draw()),
      mark: MARK.streak,
      row: R.blue,
      tone: -0.22 + wobble(draw, 0.08),
      face: 0,
      lift: 0.006,
      seed: draw(),
    });
  }
}

/** Stones that have fallen: beside the ring, and into it at the end. */
function tumbled({ site, draw, age }: Sunk): void {
  const loose = ([x, y, z]: Vec3, q = 1): void => {
    const body = stone(draw, [0.17 * q, 0.08 * q, 0.125 * q])
      .turnedZ(wobble(draw, 0.5))
      .turnedY(draw() * ROUND)
      .shifted(x, y, z);
    const row = draw() < 0.3 ? R.lichen : R.stone;
    site.paint.wood.add(body, row, wobble(draw, 0.08) - 0.1);
  };
  if (age > 2) {
    for (let i = 0; i < (age === 4 ? 7 : 5); i++) {
      const a = draw() * ROUND;
      const [x, , z] = polar(a, lerp(0.85, 1.25, draw()), 0);
      loose([x, 0.03, z]);
    }
  }
  if (age < 4) return;
  for (let i = 0; i < 6; i++) {
    const x = wobble(draw, 0.5);
    const y = WET + 0.02 + 0.05 * draw();
    loose([x, y, wobble(draw, 0.5)], 0.9);
  }
}

/** Moss and small leaves in patches round its outside. */
function mossed({ site, draw, age, k, head }: Sunk): void {
  const { leaves } = site.paint.bags;
  const wild = wildAt(age);
  for (let i = 0; i < 70 + 90 * wild; i++) {
    const a = draw() * ROUND;
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    const cover = fbm(cos * 1.4 + k, sin * 1.4 + 5, 2);
    if (cover < 0.52 - 0.12 * wild) continue;
    leaves.add({
      p: polar(a, OUT + 0.02, head(a) - 0.55 * draw() ** 1.6),
      n: normalized([cos, 0.4, sin]),
      dir: [wobble(draw, 1), -0.8, wobble(draw, 1)],
      w: lerp(0.035, 0.06, draw()),
      h: 0.034,
      mark: oneOf(FINE, draw),
      row: draw() < 0.6 ? R.moss : R.leaf,
      tone: -0.12 + wobble(draw, 0.05),
      face: 0.3,
      seed: draw(),
    });
  }
}

/** Two posts, the windlass between them with its crank, and the bucket on its rope. */
function windlass({ site }: Sunk): void {
  const { paint } = site;
  for (const e of [-1, 1]) {
    board(site, {
      from: [e * 0.71, -0.2, 0],
      to: [e * 0.71, 1.72, 0],
      wide: 0.09,
      thick: 0.09,
      across: [1, 0, 0],
      row: R.timber,
      tone: -0.02,
    });
  }
  const y = 1.18;
  pole(paint, {
    line: [
      [-0.75, y, 0],
      [0.85, y, 0],
    ],
    thick: [0.05, 0.05],
    row: R.bark,
    tone: 0.04,
    seed: 3,
    sides: 8,
  });
  pole(paint, {
    line: [
      [0.85, y, 0],
      [0.89, 0.96, 0.05],
      [1.03, 0.95, 0.05],
    ],
    thick: [0.014, 0.014],
    row: R.slate,
    tone: 0,
    seed: 3,
    sides: 5,
  });
  pole(paint, {
    line: [
      [0.1, 1.16, 0.05],
      [0.1, 0.9, 0.05],
    ],
    thick: [0.008, 0.008],
    row: R.straw,
    tone: 0,
    seed: 3,
    sides: 4,
  });
  const bucket = cylinderOf(0.13, 0.1, 0.2, 10).shifted(0.1, 0.82, 0.05);
  paint.wood.add(bucket, R.timber, 0.04);
}

/** Timber gable trusses, ridge beam, purlins, and roof boards in three courses. One slope has gone when few come. */
function roofOf({ site, draw, age }: Sunk): void {
  const slopes = age > 2 ? ([-1] as const) : ([-1, 1] as const);
  // Ridge beam uniting the two gable trusses along the peak of the roof.
  board(site, {
    from: [-0.86, 2.08, 0],
    to: [0.86, 2.08, 0],
    wide: 0.075,
    thick: 0.075,
    across: [0, 0, 1],
    row: R.timber,
    tone: -0.05,
  });
  // Gable tie beams, king posts, and rafters resting directly on top of the windlass posts (y = 1.72).
  for (const sx of [-0.71, 0.71]) {
    board(site, {
      from: [sx, 1.68, -0.56],
      to: [sx, 1.68, 0.56],
      wide: 0.085,
      thick: 0.075,
      across: [1, 0, 0],
      row: R.timber,
      tone: -0.04,
    });
    board(site, {
      from: [sx, 1.68, 0],
      to: [sx, 2.08, 0],
      wide: 0.075,
      thick: 0.075,
      across: [1, 0, 0],
      row: R.timber,
      tone: -0.04,
    });
    for (const e of slopes) {
      board(site, {
        from: [sx, 2.09, 0],
        to: [sx, 1.61, e * 0.62],
        wide: 0.07,
        thick: 0.07,
        across: [1, 0, 0],
        row: R.timber,
        tone: -0.03,
      });
    }
  }
  // Longitudinal purlins tying the rafters together under the roof courses.
  for (const e of slopes) {
    for (const [py, pz] of [
      [1.87, 0.28],
      [1.68, 0.52],
    ] as const) {
      board(site, {
        from: [-0.85, py, e * pz],
        to: [0.85, py, e * pz],
        wide: 0.055,
        thick: 0.055,
        across: [0, 1, 0],
        row: R.timber,
        tone: -0.04,
      });
    }
  }
  for (const e of slopes) {
    for (let i = 0; i < 9; i++) {
      for (let j = 0; j < 3; j++) {
        const u = lerp(-0.85, 0.85, (i + 0.5) / 9);
        const low = j * 0.155;
        const out = j * 0.2;
        board(site, {
          from: [u, 2.12 - low, e * (0.02 + out)],
          to: [u + wobble(draw, 0.02), 1.93 - low, e * (0.26 + out)],
          wide: 0.185,
          thick: 0.03,
          across: [1, 0, 0],
          row: R.timber,
          tone: wobble(draw, 0.1) + 0.02,
        });
      }
    }
  }
}

/** Grass that stands up against its foot. */
function grassed({ loose, age }: Yard, draw: Draw): void {
  const { grass } = loose.paint.bags;
  const wild = wildAt(age);
  for (let i = 0; i < 30; i++) {
    const a = draw() * ROUND;
    const o = lerp(0.68, 0.95, draw());
    sprig(grass, draw, {
      x: Math.cos(a) * o,
      z: Math.sin(a) * o,
      long: lerp(0.1, 0.22, draw()) * (1 + wild),
      dry: wild * 0.2,
      lean: 0.6,
    });
  }
}

export function well(yard: Yard, seed: number): void {
  const { age, parts } = yard;
  const draw = drawsFrom(seed);
  const k = seed % 71;
  const head = (a: number): number => {
    const uneven = noise(Math.cos(a) * 2 + k, Math.sin(a) * 2) - 0.5;
    const bad = smooth(-0.35, 0.75, Math.cos(a - k) + 0.7 * uneven);
    return 0.64 - COURSE * Math.round(BROKEN[age] * bad);
  };
  standIn(yard, MIDDLE, (site) => {
    const sunk = { parts, site, draw, age, k, head };
    ringOf(sunk);
    facesOf(sunk, false);
    facesOf(sunk, true);
    kerbOf(sunk);
    waterOf(sunk);
    tumbled(sunk);
    mossed(sunk);
    if (age === 4) return;
    windlass(sunk);
    roofOf(sunk);
  });
  grassed(yard, draw);
}
