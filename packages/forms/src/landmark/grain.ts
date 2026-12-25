// The grain of planed wood, laid along beams and posts in shared pieces.

import { type Vec3, along, clamp, cross, noise } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { outOf, placeIn, wayIn } from "../home/space.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { TINT } from "../paint/paint.ts";
import type { Grain } from "../paint/solids.ts";
import { ASIDE, type PaintsThing, bell, facing } from "./cover.ts";
import type { Site } from "./site.ts";

const STROKES = 24;
/** Strokes along x, on a face that looks along z. */
const strokes: PaintsThing = ({ bags: { solids } }, draw) => {
  const o = draw() * 90;
  for (let i = 0; i < STROKES; i++) {
    const x = bell(draw) * 0.3;
    const y = wobble(draw, 0.12);
    solids.add({
      p: [x, y, 0],
      n: [0, 0, 1],
      dir: [1, 0, 0],
      w: 0.07 + 0.13 * draw(),
      h: 0.006 + 0.0105 * draw(),
      mark: MARK.streak,
      row: TINT,
      tone: (noise(x * 2 + o, y * 20 + o) - 0.5) * 0.22 + wobble(draw, 0.08),
      face: 0,
      lift: 0.006,
      seed: draw(),
    });
  }
};

/** Grains every beam and post that is built of planed wood. */
export const planed =
  ({ cover, paint }: Site, draw: Draw): Grain =>
  ({ p, way, long, wide, row, tone, pose }) => {
    const isTimber = row === R.timber || row === R.white;
    if (!isTimber || wide < 0.075 || long < 0.5) return;
    const n = outOf(pose);
    const run = wayIn(pose, ...way);
    const middle = placeIn(pose, ...p);
    // Its strokes stay on the face.
    const size = clamp(wide / 0.15, 0.55, 1.4);
    const across: Vec3 = cross(n, run);
    const spare = Math.max(0, wide * 0.8 - 0.12 * size);
    // Half of what one piece covers, with the ends of its strokes.
    const reach = 0.42 * size;
    const room = Math.max(0, long - 2 * reach);
    const all = long * wide * 330;
    const count = Math.max(
      1,
      Math.round(room / (0.36 * size)) + 1,
      Math.ceil(all / STROKES),
    );
    const turn = facing(n, 0, across);
    for (let i = 0; i < count; i++) {
      const at = count > 1 ? (i / (count - 1) - 0.5) * room : 0;
      const beside = (((i * 0.618) % 1) - 0.5) * spare;
      cover.place(paint, "grain", cover.next("grain", 64), strokes, {
        p: along(along(middle, run, at), across, beside),
        turn,
        aside: ASIDE.grain,
        size: Math.min(size, long / 0.84),
        mark: 1.1 * Math.sqrt(size),
        full: Math.min(1, all / count / STROKES),
        rows: row,
        tone: tone + (row === R.white ? -0.05 : 0) + wobble(draw, 0.06),
      });
    }
  };
