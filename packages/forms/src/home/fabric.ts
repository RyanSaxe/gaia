// What a home is built of, as shared parts: the grain of its timber, its tiles and
// thatch, its stones and boards.

import { UP, wobble } from "../beds/chance.ts";
import { type Vec3, add, oneOf, scale } from "@gaia/numbers";
import { R } from "../paint/light.ts";
import { MARK, type Mark } from "../paint/marks.ts";
import { type PaintsPart, TINT } from "../paint/paint.ts";
import { OUT, RIGHT, ROUND, inward, lay, solid } from "./laying.ts";

/** How long a run of planed grain is, in meters, before it is scaled. */
export const GRAIN_LONG = 0.7;

/** What the brush leaves on a planed timber so many meters wide. x runs along it. */
const grain =
  (wide: number): PaintsPart =>
  (marks, draw) => {
    const n = Math.min(62, Math.round(GRAIN_LONG * wide * 330));
    for (let i = 0; i < n; i++) {
      const long = 0.07 + 0.13 * draw();
      const a = wobble(draw, 1);
      marks.add({
        p: [
          a * (GRAIN_LONG - long * 1.5),
          ((i + draw()) / n - 0.5) * wide * 0.8,
          0,
        ],
        n: OUT,
        dir: RIGHT,
        w: long,
        h: 0.006 + wide * 0.07 * draw(),
        mark: MARK.streak,
        row: TINT,
        tone: wobble(draw, 0.2),
        face: 0,
        lift: 0.006,
        seed: draw(),
      });
    }
  };

/** How wide and long a run of hewn timber is. */
export const HEWN = { wide: 0.13, long: 0.45 } as const;

/** The grain of a hewn timber, all the way round it. y is its upper side. */
const hewn: PaintsPart = (marks, draw) => {
  for (let i = 0; i < 25; i++) {
    const a = i * 2.4 + draw();
    const n: Vec3 = [0, Math.sin(a), Math.cos(a)];
    marks.add({
      p: add(scale(n, 0.0769), [wobble(draw, 0.36), 0, 0]),
      n,
      dir: RIGHT,
      w: 0.08 + 0.16 * draw(),
      h: 0.006 + 0.012 * draw(),
      mark: MARK.streak,
      row: draw() < 0.2 ? R.bark : TINT,
      tone: (n[1] > 0.35 ? 0.07 : -0.03) + (draw() - 0.55) * 0.16,
      face: 0,
      lift: 0.008,
      seed: draw(),
    });
  }
};

/** Tiles lie in runs of 6 by 2. */
export const TILES = { cols: 6, rows: 2 } as const;
/** How wide and deep one is, and how deep the shade under it, by its cover. */
export const TILE = {
  tile: [0.23, 0.2, 0.024],
  slate: [0.24, 0.19, 0.024],
  shingle: [0.17, 0.24, 0.03],
  pantile: [0.24, 0.34, 0.036],
} as const;

/** The lips of the courses outlast the tiles, whose own color comes and goes over a roof. */
const tiles =
  (cover: keyof typeof TILE): PaintsPart =>
  (marks, draw) => {
    const [w, d, lip] = TILE[cover];
    const isPan = cover === "pantile";
    const isRough = cover === "shingle";
    const lips: Mark[] = [];
    const own: Mark[] = [];
    const across = (i: number, j: number): number => {
      const half = isPan ? 0 : (j - 0.5) * 0.5;
      const stray = wobble(draw, isRough ? 0.3 : 0.12);
      return (i - (TILES.cols - 1) / 2 + half + stray) * w;
    };
    const streak = { n: OUT, mark: MARK.streak, row: TINT, face: 0 };
    const down: Vec3 = [0, -1, 0];
    const lipOf = (x: number, y: number, j: number): void => {
      if (draw() >= 0.92) return;
      lips.push({
        ...streak,
        p: [x, y - d * 0.5, 0.05],
        dir: [1, wobble(draw, 0.08), wobble(draw, 0.08)],
        w: w * (0.56 + 0.2 * draw()),
        h: lip + 0.01 * draw(),
        tone: -0.2,
        lift: 0.065 + 0.004 * j,
        seed: draw(),
      });
    };
    /** The shade beside a pan, and the light along its back. */
    const rollOf = (x: number, y: number, j: number): void => {
      const lift = 0.07 + 0.004 * j;
      if (draw() < 0.6) {
        lips.push({
          ...streak,
          p: [x + w / 2, y, 0.045],
          dir: down,
          w: d * 0.66,
          h: 0.024 + 0.012 * draw(),
          tone: -0.1 + 0.03 * draw(),
          lift,
          seed: draw(),
        });
      }
      if (draw() >= 0.36) return;
      lips.push({
        ...streak,
        p: [x, y, 0.05],
        dir: down,
        w: d * 0.5,
        h: 0.035,
        tone: 0.035,
        lift,
        seed: draw(),
      });
    };
    for (let j = 0; j < TILES.rows; j++) {
      for (let i = 0; i < TILES.cols; i++) {
        const x = across(i, j);
        const y = (0.5 - j) * d;
        lipOf(x, y, j);
        if (isPan) rollOf(x, y, j);
        if (draw() >= 0.8) continue;
        own.push({
          p: [x, y, 0.03],
          n: OUT,
          dir: RIGHT,
          w: (w / 2) * (isRough ? 0.75 + 0.5 * draw() : 0.98 + 0.08 * draw()),
          h: d * (isRough ? 1.75 : 0.62),
          mark: isRough ? MARK.flat : MARK.dab,
          row: TINT,
          tone: -0.035 + wobble(draw, 0.045),
          face: 0,
          lift: 0.025 + 0.004 * j,
          seed: draw(),
        });
      }
    }
    lay(marks, [...lips.toSorted(() => draw() - 0.5), ...own]);
  };

/** How wide a run of thatch is. */
export const REED_WIDE = 0.8;

/** One course of straw, with the shade it throws on the next and a few stalks in the light. y 0 is where its straws end. */
const reed: PaintsPart = (marks, draw) => {
  const list: Mark[] = [];
  const straw = { n: OUT, mark: MARK.streak, row: TINT, face: 0 };
  for (let i = 0; i < 12; i++) {
    const half = 0.15 + 0.12 * draw();
    list.push({
      ...straw,
      p: [
        ((i + draw()) / 12 - 0.5) * REED_WIDE,
        half + wobble(draw, 0.13),
        0.022,
      ],
      dir: [wobble(draw, 0.12), -1, 0],
      w: half,
      h: 0.085 * (0.7 + 0.6 * draw()),
      tone: 0.006 + wobble(draw, 0.065),
      lift: 0.055,
      seed: draw(),
    });
  }
  for (let i = 0; i < 5; i++) {
    list.push({
      ...straw,
      p: [wobble(draw, REED_WIDE), -0.05, 0.02],
      dir: [wobble(draw, 0.12), -1, 0],
      w: 0.05 + 0.06 * draw(),
      h: 0.05 + 0.03 * draw(),
      tone: -0.045,
      lift: 0.04,
      seed: draw(),
    });
  }
  for (let i = 0; i < 4; i++) {
    list.push({
      ...straw,
      p: [wobble(draw, REED_WIDE), draw() * 0.42, 0.03],
      dir: [wobble(draw, 0.25), -1, 0],
      w: 0.08 + 0.13 * draw(),
      h: 0.022 + 0.016 * draw(),
      tone: (draw() < 0.4 ? 0.045 : -0.05) + wobble(draw, 0.03),
      lift: 0.07,
      seed: draw(),
    });
  }
  lay(
    marks,
    list.toSorted(() => draw() - 0.5),
  );
};

/** Moss along the lip of a course. */
const moss: PaintsPart = (marks, draw) => {
  for (let i = 0; i < 18; i++) {
    marks.add({
      p: [wobble(draw, 0.5), 0.07 * (0.3 - draw()), 0.05],
      n: OUT,
      dir: [1, wobble(draw, 0.7), 0],
      w: 0.03 + 0.05 * draw(),
      h: 0.018 + 0.02 * draw(),
      mark: oneOf([MARK.clump, MARK.ragged], draw),
      row: R.moss,
      tone: wobble(draw, 0.14),
      face: 0,
      lift: 0.09,
      seed: draw(),
    });
  }
};

/** Limewash worn off in flakes. */
const flakes: PaintsPart = (marks, draw) => {
  const list: Mark[] = [];
  for (let i = 0; i < 16; i++) {
    const a = draw() * ROUND;
    const q = 0.42 * draw() ** 0.54;
    list.push({
      p: [Math.cos(a) * q, Math.sin(a) * q, 0],
      n: OUT,
      dir: [wobble(draw, 1), wobble(draw, 1), 0],
      w: 0.13 + 0.1 * draw(),
      h: 0.1 + 0.07 * draw(),
      mark: oneOf([MARK.blot, MARK.blot3, MARK.ragged], draw),
      row: TINT,
      tone: wobble(draw, 0.05),
      face: 0,
      lift: 0.006,
      seed: draw(),
    });
  }
  lay(marks, inward(list));
};

/** Fitted stones: 4 courses of 3, where a course is one unit deep and a stone two long. */
export const STONES = { rows: 4, wide: 6 } as const;
/** How far course `j` is set in. Runs lock together because every second one is. */
export const setIn = (j: number): number => (j % 2 > 0 ? 0.25 : -0.25);

/** Now and then a stone is painted in another ramp, `odd`. */
const stones =
  (odd: number): PaintsPart =>
  (marks, draw) => {
    const list: Mark[] = [];
    for (let j = 0; j < STONES.rows; j++) {
      const y = STONES.rows / 2 - 0.5 - j;
      const cut = [0, 2 + wobble(draw, 0.9), 4 + wobble(draw, 0.9), 6].map(
        (x) => x - 3 + setIn(j),
      );
      for (let i = 0; i < 3; i++) {
        const [from, to] = [cut[i] as number, cut[i + 1] as number];
        const half = (to - from) / 2;
        const c = from + half;
        const own = wobble(draw, 0.05);
        const isOdd = draw() < 0.066;
        const put = (
          [x, dy]: readonly [number, number],
          [w, h]: readonly [number, number],
          tone: number,
          lift: number,
          dir: Vec3 = [1, wobble(draw, 0.03), 0],
        ): void => {
          const joint = { mark: MARK.streak, row: TINT };
          const face = { mark: MARK.flat, row: isOdd ? odd : TINT };
          list.push({
            ...(tone === 0 ? face : joint),
            p: [x, y + dy, 0],
            n: OUT,
            dir,
            w,
            h,
            tone: own + tone,
            face: 0,
            lift,
            seed: draw(),
          });
        };
        if (isOdd || draw() < 0.62) put([c, 0], [half * 1.05, 1.75], 0, 0.008);
        // The joints: a soft line of shade beneath a stone and beside it, and light along its upper edge.
        if (draw() < 0.95) {
          put([c, -0.5], [half * 1.12, 0.058 + 0.036 * draw()], -0.175, 0.012);
        }
        if (draw() < 0.82) {
          const size = [0.5, 0.042 + 0.036 * draw()] as const;
          put([to, 0], size, -0.165, 0.012, [wobble(draw, 0.12), 1, 0]);
        }
        if (draw() < 0.38) put([c, 0.36], [half * 0.8, 0.062], 0.055, 0.011);
      }
    }
    lay(
      marks,
      list.toSorted(() => draw() - 0.5),
    );
  };

/** Weatherboards: 3 laps, 1.3 m of each. */
export const LAPS = { rows: 3, lap: 0.19, wide: 1.3 } as const;

const laps: PaintsPart = (marks, draw) => {
  const { lap, wide } = LAPS;
  const len = wide / 3;
  for (let j = 0; j < LAPS.rows; j++) {
    const y = (1 - j) * lap;
    let end = wide * (draw() * 2.4 - 0.5);
    let own = wobble(draw, 0.05);
    let x = -wide / 2;
    for (let i = 0; i < 3; i++) {
      const c = x + len / 2;
      const put = (
        [dx, dy]: readonly [number, number],
        [w, h]: readonly [number, number],
        tone: number,
        lift: number,
        dir = RIGHT,
      ): void =>
        marks.add({
          p: [c + dx, y + dy, 0.015],
          n: OUT,
          dir,
          w,
          h,
          mark: tone === 0 ? MARK.flat : MARK.streak,
          row: TINT,
          tone: own + tone,
          face: 0,
          lift,
          seed: draw(),
        });
      if (x + len > end) {
        put([end - c, 0], [lap * 0.5, 0.009], -0.18, 0.015, UP);
        end = 9;
        own = wobble(draw, 0.05);
      }
      x += len;
      if (draw() < 0.2) {
        put([0, -0.01], [len * 0.7, lap * (1.2 + 0.6 * draw())], 0, 0.008);
      }
      if (draw() < 0.6) {
        put(
          [wobble(draw, len * 0.4), (draw() - 0.6) * lap * 0.6],
          [len * (0.3 + 0.4 * draw()), 0.008 + 0.014 * draw()],
          (draw() - 0.4) * 0.13,
          0.0125,
        );
      }
      put([0, lap / 2 - 0.032], [len * 0.85, 0.036], -0.09, 0.0115);
      put([0, lap / 2], [len * 0.85, 0.012 + 0.005 * draw()], -0.21, 0.015);
    }
  }
};

/** The widths, in centimeters, that planed grain is painted for. */
export const GRAINS = [8.5, 11, 14, 18, 24, 31] as const;

export const FABRIC = {
  "grain 8.5": solid(24, grain(8.5 / 100)),
  "grain 11": solid(24, grain(11 / 100)),
  "grain 14": solid(24, grain(14 / 100)),
  "grain 18": solid(24, grain(18 / 100)),
  "grain 24": solid(24, grain(24 / 100)),
  "grain 31": solid(24, grain(31 / 100)),
  hewn: solid(32, hewn),
  "tiles of tile": solid(48, tiles("tile")),
  "tiles of slate": solid(48, tiles("slate")),
  "tiles of shingle": solid(48, tiles("shingle")),
  "tiles of pantile": solid(48, tiles("pantile")),
  reed: solid(48, reed),
  moss: solid(32, moss),
  flakes: solid(32, flakes),
  stones: solid(48, stones(R.lichen)),
  bricks: solid(48, stones(R.timber)),
  laps: solid(32, laps),
} as const;
