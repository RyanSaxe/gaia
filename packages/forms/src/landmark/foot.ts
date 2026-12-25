// What grows where a wall meets the earth: moss on the stone, grass that nobody can
// reach with a scythe, and ferns in the damp corners. It runs the whole length of the
// wall and thins and thickens, so no wall ends in a ruled line.

import {
  TAU,
  type Vec3,
  along,
  clamp,
  drawsFrom,
  fbm,
  lerp,
  oneOf,
  scale,
  smooth,
} from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { normalized } from "../paint/turns.ts";
import { type PaintsThing, bell } from "./cover.ts";
import { type Face, type Field, planOn } from "./sheet.ts";
import type { Site } from "./site.ts";

const RUN = 0.4;
/** How thick moss and grass may stand. */
const FULL = [0.35, 0.65, 0.95] as const;
type Lush = 0 | 1 | 2;

/** Moss and long grass along 0.8 m of a wall that faces along z, thinner to both ends. */
const verge =
  (lush: Lush): PaintsThing =>
  ({ bags: { leaves } }, draw) => {
    const full = FULL[lush];
    const moss = Math.round(8 * (0.55 + 0.4 * full));
    const grass = Math.round(8 * (1.7 + 1.6 * full));
    for (let i = 0; i < moss; i++) {
      const y = (0.06 + 0.55 * full) * draw() ** 1.6;
      const w = 0.07 + 0.07 * draw();
      leaves.add({
        p: [bell(draw) * RUN, y, 0.05],
        n: [0, 0.45, 0.9],
        dir: [draw() - 0.5, draw() - 0.5, draw() - 0.5],
        w,
        h: w * 0.8,
        mark: oneOf([MARK.ragged, MARK.leaves, MARK.birch], draw),
        row: draw() < 0.7 ? R.moss : R.deep,
        tone: -0.1 + 0.12 * (y / 0.6) + (full - 0.5) * 0.08,
        face: 0.4,
        seed: draw(),
        flex: 0,
      });
    }
    for (let i = 0; i < grass; i++) {
      const off = 0.04 + 0.5 * draw() ** 1.4;
      const h = (0.08 + 0.32 * full * draw()) * (1.15 - off);
      const dir = normalized([wobble(draw, 0.7), 1, wobble(draw, 0.7) + 0.35]);
      leaves.add({
        p: along([bell(draw) * RUN, 0, off], dir, h * 0.75),
        n: [0, 0.94, 0.33],
        dir,
        w: h,
        h: 0.014 + 0.05 * h,
        mark: MARK.streak,
        row: draw() < 0.75 ? R.lawn : R.leaf,
        tone: -0.12 + 0.07 * full + 0.09 * (draw() - 0.4),
        face: 0.8,
        seed: draw(),
        flex: 0.02,
      });
    }
  };

/** The dark low heart of a fern. */
const heart: PaintsThing = ({ bags: { leaves } }, draw) => {
  for (let i = 0; i < 12; i++) {
    leaves.add({
      p: [wobble(draw, 0.3), 0.07 * draw(), wobble(draw, 0.3)],
      n: [0, 1, 0],
      dir: [draw() - 0.5, draw() - 0.5, draw() - 0.5],
      w: 0.11,
      h: 0.085,
      mark: oneOf([MARK.ragged, MARK.leaves], draw),
      row: R.deep,
      tone: -0.21 + wobble(draw, 0.03),
      face: 0.4,
      seed: draw(),
      flex: 0.01,
    });
  }
};

/** Seven fronds have no paint of their own yet. Their draws go by, so whatever grows after them stays where it is. */
const FROND_DRAWS = 7 * 5;

function fern(
  { cover, verge: paint }: Site,
  draw: Draw,
  p: Vec3,
  size: number,
): void {
  draw();
  const variant = cover.next("fern heart", 32);
  cover.place(paint, "fern heart", variant, heart, {
    p,
    turn: draw() * TAU,
    size,
    full: 0.5,
    rows: R.deep,
  });
  for (let i = 0; i < FROND_DRAWS; i++) draw();
}

interface Foot {
  readonly field?: Field | undefined;
  /** The thickness of the wall, for its far side. */
  readonly behind?: number;
  /** How high up the wall the ground is. */
  readonly base?: number;
}

/** Plants the foot of a wall. */
export function skirt(
  site: Site,
  wall: Face,
  seed: number,
  { field, behind = 0, base = 0 }: Foot,
): void {
  const draw = drawsFrom(seed + 211);
  const long = wall.long(base);
  const most = 0.75 + 0.45 * site.wild;
  const count = Math.max(1, Math.round(long / RUN));
  const stands = (t: number): boolean =>
    t >= 0 &&
    t <= 1 &&
    (field === undefined ||
      Math.min(field(t, base + 0.12), field(t, base + 0.5)) >= 0.02);
  let due = draw();
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    if (!stands(t)) continue;
    const isWhole = [-0.75, -0.25, 0.25, 0.75].every((k) =>
      stands((i + 0.5 + k) / count),
    );
    const [x, z] = planOn(wall, t, long);
    const drift = fbm(x / 1.7 + seed, z / 1.7 + (behind > 0 ? 9 : 0), 2);
    const full = (0.22 + 0.78 * smooth(0.34, 0.66, drift)) * most;
    const [nx, , nz] = wall.normal(t, base + 0.1);
    const out = normalized([nx, 0, nz]);
    const n = behind > 0 ? scale(out, -1) : out;
    const foot = (off: number): Vec3 =>
      along(wall.at(t, base), n, off + behind);
    const lush = Math.min(2, Math.floor(full * 3)) as Lush;
    // Beside a doorway it keeps to its own side.
    const size = isWhole ? 1 : 0.6;
    const key = `verge ${lush}`;
    site.cover.place(site.verge, key, site.cover.next(key, 48), verge(lush), {
      p: foot(0),
      turn: Math.atan2(n[0], n[2]) + wobble(draw, 0.06),
      size,
      mark: lerp(size, 1, 0.5),
      full:
        (0.4 + 0.6 * size) *
        clamp(0.85 + (full - FULL[lush]) * 0.5) *
        Math.min(1, long / count / RUN + 0.15),
      rows: R.lawn,
    });
    due -= (long / count) * smooth(0.5, 1, full) * 1.5;
    if (due > 0) continue;
    due = 0.6 + 0.9 * draw();
    const at = foot(0.18 + 0.2 * draw());
    fern(site, draw, at, (0.5 + 0.4 * draw()) * most);
  }
}
