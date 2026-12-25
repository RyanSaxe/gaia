// What the painters of ways share: where they paint, and the small touches that all of
// them lay.

import { MARK, type Paint, type Planter, R, yawed } from "@gaia/forms";
import { type Vec3, oneOf } from "@gaia/numbers";
import { type Draw, UP } from "../../relief/stones.ts";
import type { Row } from "../covers.ts";
import type { Square } from "../dice.ts";
import { levelOf } from "../even.ts";
import { type Bed, type Masonry, slabLine } from "../masonry.ts";
import { sprig } from "../plants/lawn.ts";
import { ROUND, lookAt } from "../plants/put.ts";
import { earthAt, rowOf } from "../skin.ts";
import { STEP } from "./tracks.ts";
import type { Walk } from "./walk.ts";
import { LIFT, type Ways } from "./ways.ts";

/** A square of ground whose ways are being painted. */
export interface Site {
  readonly paint: Paint;
  readonly planter: Planter;
  readonly stones: Masonry;
  readonly ways: Ways;
  readonly q: Square;
}

/** One way, and which of its samples lie in or near the square. */
export interface Cut {
  readonly walk: Walk;
  readonly own: readonly number[];
}

/** A direction over the ground. */
export type Way = readonly [x: number, z: number];

/** Visits each place along a way where a stone may lie, a fixed stride apart. */
export function eachStride(
  { walk, own }: Cut,
  gap: number,
  visit: (k: number, s: number) => void,
): void {
  const from = (own[0] as number) * STEP;
  const to = (own.at(-1) as number) * STEP;
  for (let k = Math.max(0, Math.floor(from / gap)); k * gap <= to; k++) {
    const s = (k + 0.5) * gap;
    if (s < walk.length) visit(k, s);
  }
}

/** Paint on a stone's top: broad soft touches of close value, and moss creeping in from the rim. */
export function wornTop(
  { paint }: Site,
  draw: Draw,
  { at, along: [ax, , az] }: Omit<Bed, "up">,
  [a, b]: readonly [a: number, b: number],
  moss: number,
): void {
  const long = Math.hypot(ax, az) || 1;
  const ux = ax / long;
  const uz = az / long;
  const s = Math.min(b, 0.2);
  for (let i = 0; i < 6; i++) {
    const t = draw() * ROUND;
    const isMoss = draw() < moss * 1.9;
    const m = isMoss ? 0.6 + 0.3 * draw() : 0.6 * draw();
    const u = Math.cos(t) * m * a;
    const v = Math.sin(t) * m * b;
    paint.bags.stains.add({
      p: [at[0] + ux * u - uz * v, at[1] + 0.012, at[2] + uz * u + ux * v],
      n: UP,
      dir: [ux, 0, uz],
      w: s * (0.55 + 0.4 * draw()),
      h: s * (0.35 + 0.3 * draw()),
      mark: MARK.dab,
      row: isMoss
        ? R.moss
        : R[oneOf(["earth", "earth", "stone", "lichen"] as const, draw)],
      tone: (isMoss ? -0.02 : -0.04) + (draw() - 0.5) * (isMoss ? 0.06 : 0.14),
      face: 0,
      lift: 0.004,
      seed: draw(),
    });
  }
}

interface Blades {
  readonly long: number;
  /** How many there are, 5 at the most. */
  readonly many?: number;
  readonly lean?: Way;
  readonly tone?: number;
  /** How far they stray from their place, in meters. */
  readonly spread?: number;
}

/** A few short blades from one root. */
export function blades(
  { ways, planter }: Site,
  draw: Draw,
  [x, y, z]: Vec3,
  { long, many = 5, lean: [lx, lz] = [0, 0], tone = 0, spread = 0.07 }: Blades,
): void {
  const s = ways.field.spot(x, z, y);
  const earth = earthAt(s);
  const row = rowOf(earth, s, 0.4 * draw());
  const lean = Math.hypot(lx, lz);
  const turn =
    lean > 0.05 ? Math.atan2(-lz, lx) + (draw() - 0.5) * 1.4 : draw() * ROUND;
  const look = lookAt(Math.floor(x / 0.15), Math.floor(z / 0.15), 20, draw);
  sprig(planter, lean, look, {
    p: [
      x + (draw() - 0.5) * spread * 0.5,
      y,
      z + (draw() - 0.5) * spread * 0.5,
    ],
    turn: yawed(-turn),
    size: long,
    tone: earth.tone + levelOf(s, row) + tone,
    row: R[row],
    full: many / 5,
    light: s.n,
  });
}

/** One flat stone sunk in the ground. */
interface Slab {
  readonly x: number;
  readonly z: number;
  /** Half its length and half its width, and the way its length runs. */
  readonly a: number;
  readonly b: number;
  readonly way: Way;
  readonly row: Row;
  readonly tone: number;
  /** How far it stands out of the ground, in meters. */
  readonly proud: number;
}

/** Sinks one flat stone in the ground, with the turf hugging part of it. */
export function slab(
  site: Site,
  draw: Draw,
  { x, z, a, b, way: [ax, az], row, tone, proud }: Slab,
): void {
  const { ways, stones, q } = site;
  const { height } = ways.field.ground;
  const up: Vec3 = [
    height(x - 0.25, z) - height(x + 0.25, z),
    0.5,
    height(x, z - 0.25) - height(x, z + 0.25),
  ];
  const turn = (draw() - 0.5) * 0.8;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const along: Vec3 = [ax * cos - az * sin, 0, az * cos + ax * sin];
  const at: Vec3 = [x, ways.foot(x, z) + LIFT[q.detail] - 0.02 + proud, z];
  const isNear = q.detail === 0;
  const line = slabLine(draw, a, b, isNear ? 26 : 12);
  stones.lay(line, { at, along, up }, row, tone, {
    lip: 0.016,
    thick: 0.12,
    bump: 0.008,
    seed: draw() * 50,
    rings: isNear ? 5 : 4,
  });
  wornTop(site, draw, { at, along }, [a, b], 0.16);
  if (!isNear) return;
  const from = draw() * ROUND;
  for (let i = 0; i < 13; i++) {
    const u = from + (draw() + draw() - 1) * 2.2;
    const m = 1.02 + 0.16 * draw();
    const p = Math.cos(u) * m * a;
    const v = Math.sin(u) * m * b;
    const px = x + along[0] * p - along[2] * v;
    const pz = z + along[2] * p + along[0] * v;
    blades(site, draw, [px, ways.foot(px, pz), pz], {
      long: 0.03 + 0.045 * draw(),
      lean: [(x - px) * 0.5, (z - pz) * 0.5],
      spread: 0.1,
    });
  }
}
