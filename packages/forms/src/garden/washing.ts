// Washing on a line: two posts, a rope that sags, and cloths that blow.

import { type Vec3, drawsFrom, lerp, oneOf } from "@gaia/numbers";
import { type Draw, UP } from "../beds/chance.ts";
import { R } from "../paint/light.ts";
import type { Paint } from "../paint/paint.ts";
import { Surface, gridOf } from "../surface.ts";
import { flipped } from "./surfaces.ts";
import { board, pole } from "./timber.ts";
import { MIDDLE, type Site, type Yard, standIn, turf, wildAt } from "./yard.ts";

/** Half the length of the line, and how high it hangs. */
const HALF = 1.75;
const TOP = 1.86;

/** Colors that one household hangs out together. */
const CLOTHS = [
  [R.white, R.sky, R.white, R.rosy, R.cream],
  [R.cream, R.rose, R.white, R.sky],
  [R.white, R.white, R.gold, R.sky, R.cream],
] as const;

function posts(site: Site): void {
  for (const e of [-1, 1]) {
    pole(site.paint, {
      line: [
        [e * HALF, -0.3, 0],
        [e * HALF, 1, 0.01],
        [e * (HALF + 0.06), TOP + 0.08, 0],
      ],
      thick: [0.036, 0.03],
      row: R.timber,
      tone: -0.04,
      seed: 4 + e,
      sides: 7,
    });
    board(site, {
      from: [e * HALF, TOP - 0.02, -0.3],
      to: [e * HALF, TOP - 0.02, 0.3],
      wide: 0.06,
      thick: 0.05,
      across: UP,
      row: R.timber,
      tone: 0,
    });
  }
}

/** How high the line hangs at a place along it. */
const sagAt = (u: number): number => TOP - 0.13 * (1 - (u / HALF) ** 2);

/** Squares of a cloth from side to side, and from the line to its hem. */
const ACROSS = 12;
const DOWN = 9;

/** One cloth, `from` where it is pegged. */
interface Cloth {
  readonly from: number;
  readonly wide: number;
  readonly long: number;
  readonly k: number;
  readonly hasSleeves: boolean;
  /** How far the wind lifts its hem. */
  readonly blow: number;
}

function clothOf({ from, wide, long, k, hasSleeves, blow }: Cloth): Surface {
  return gridOf(
    (a, b) => {
      const isSleeve = hasSleeves && b < 0.32;
      const out = (a - 0.5) * wide * (isSleeve ? 1.35 : 1) * (1 - 0.06 * b);
      const low = isSleeve ? -0.07 * Math.abs(a - 0.5) : 0;
      return [
        from + wide / 2 + out,
        sagAt(from + a * wide) - 0.01 - b * long + low,
        blow * b ** 1.4 * (0.75 + 0.35 * Math.sin(a * 5 + k)) +
          0.03 * Math.sin(a * 13 + k) * b,
      ];
    },
    ACROSS,
    DOWN,
  ).withFlex((_, j) => {
    const row = Math.floor(j / (ACROSS + 1));
    return row === 0 ? 0 : (row / DOWN) ** 1.35;
  });
}

/** The back of a cloth is a surface too. It lies a little behind the front, sewn to it at the hem: in one place, whichever is drawn last would show from both sides. */
function backOf({ positions, normals, index, tone, flex }: Surface): Surface {
  const places = Float32Array.from(positions);
  const away = normals.map((v) => -v);
  for (let j = 0; j < positions.length / 3; j++) {
    const row = Math.floor(j / (ACROSS + 1));
    const isSide = (j % (ACROSS + 1)) % ACROSS === 0;
    const isHem = isSide || row === 0 || row === DOWN;
    for (let i = j * 3; i < j * 3 + 3; i++) {
      const by = (isHem ? 0 : 0.004) * (away[i] as number);
      places[i] = (positions[i] as number) + by;
    }
  }
  return new Surface(places, away, flipped(index), tone, flex);
}

function hang({ washes }: Paint, cloth: Cloth, row: number): void {
  const front = clothOf(cloth);
  const tone = Array.from({ length: front.count }, (_, j) => {
    const a = (j % (ACROSS + 1)) / ACROSS;
    const down = Math.floor(j / (ACROSS + 1));
    return -0.03 + (0.05 * Math.sin(a * 13 + cloth.k) * down) / DOWN;
  });
  const look = { tone, row, patch: 0.6, rough: 0.08 };
  washes.push({ mesh: front, ...look }, { mesh: backOf(front), ...look });
}

function clothsOn({ paint }: Site, draw: Draw): void {
  const colors = oneOf(CLOTHS, draw);
  let u = -HALF + 0.28;
  for (let i = 0; u < HALF - 0.4 && i < 6; i++) {
    const usual = oneOf([0.42, 0.55, 0.95, 0.34], draw);
    const wide = Math.min(HALF - 0.15 - u, usual);
    const cloth = {
      from: u,
      wide,
      long: wide > 0.8 ? 1.02 : lerp(0.45, 0.8, draw()),
      k: draw() * 9,
      hasSleeves: wide < 0.5 && draw() < 0.6,
      blow: lerp(0.05, 0.12, draw()),
    };
    hang(paint, cloth, colors[i % colors.length] as number);
    u += wide + lerp(0.1, 0.22, draw());
  }
}

/** Washing on a line. Where few people come only the line is left. */
export function washing(yard: Yard, seed: number): void {
  const { age } = yard;
  const draw = drawsFrom(seed + 5);
  standIn(yard, MIDDLE, (site) => {
    posts(site);
    const line = Array.from({ length: 9 }, (_, i): Vec3 => {
      const u = lerp(-HALF, HALF, i / 8);
      return [u, sagAt(u), 0];
    });
    const thick = [0.008, 0.008] as const;
    const how = { row: R.white, tone: -0.06, seed: 2, sides: 4 };
    pole(site.paint, { line, thick, ...how });
    if (age < 2) clothsOn(site, draw);
  });
  for (const e of [-1, 1]) {
    turf(yard, { x: e * HALF, z: 0, n: 7, wild: wildAt(age) });
  }
}
