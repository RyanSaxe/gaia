// Cut stones that stand out from a wall or lie loose: string courses, brackets, single
// old blocks, and the toothed ends of a broken wall.

import { type Vec3, cross, drawsFrom, noise, smooth, sub } from "@gaia/numbers";
import { boxOf } from "../bodies.ts";
import { type Draw, gapOf, wobble } from "../beds/chance.ts";
import { reshaped } from "../home/sheets.ts";
import { within } from "../home/space.ts";
import { normalized } from "../paint/turns.ts";
import { Matrix4, Vector3 } from "../three.ts";
import type { Surface } from "../surface.ts";
import type { Skin, Spot } from "./skin.ts";
import { type Field, type Sheet, turned } from "./sheet.ts";
import type { Site } from "./site.ts";

interface Ring {
  readonly seed: number;
  /** How high and how deep a stone is, and how long. */
  readonly h?: number;
  readonly deep?: number;
  readonly long?: number;
  /** How far it stands out. */
  readonly out?: number;
  /** The share that has fallen. */
  readonly gone?: number;
  readonly row?: number;
  readonly tone?: number;
  readonly field?: Field | undefined;
  /** The stretch of the wall it runs along. */
  readonly from?: number;
  readonly till?: number;
}

const RING = {
  h: 0.28,
  deep: 0.3,
  long: 0.7,
  out: 0.1,
  gone: 0,
  tone: -0.06,
  from: 0,
  till: 1,
} as const;

/** A course of cut stones that stands out from a wall. */
export function ring(site: Site, wall: Sheet, v: number, asked: Ring): void {
  const { h, deep, long, out, gone, row, tone, from, till, seed } = {
    ...RING,
    row: site.hue.trim,
    ...asked,
  };
  const { field } = asked;
  const draw = drawsFrom(seed * 31 + Math.round(v * 97));
  const whole = wall.long(v);
  const n = Math.max(3, Math.round((whole * (till - from)) / long));
  const hangs = (t: number): boolean =>
    field !== undefined &&
    Math.min(
      field(t, v + h * 0.4),
      ...[-0.5, 0.5].map((e) => field(turned(t + (e * (till - from)) / n), v)),
    ) < 0;
  for (let i = 0; i < n; i++) {
    const t = from + ((i + 0.5) / n) * (till - from);
    if (draw() < gone || hangs(t)) continue;
    const at: Vec3 = [0, 0, wobble(draw, 0.03)];
    const wide = (whole * (till - from)) / n + (wall.isRound ? 0.02 : -0.006);
    const size: Vec3 = [wide, h * (0.96 + 0.06 * draw()), deep];
    const value = tone + wobble(draw, 0.09);
    site
      .joiner(wall.frameAt(t, v, out - deep / 2))
      .box(at, size, row, value, wobble(draw, 0.012));
  }
}

/** The four beams, or courses, that a timber room is framed in: two at its foot, the upper one at a height of its own, and two at its head. */
export function beams(
  site: Site,
  sheet: Sheet,
  [tall, second]: readonly [tall: number, second: number],
  seed: number,
  row: number,
): void {
  for (const v of [0.08, second, tall * 0.84, tall - 0.06]) {
    const beam = { h: 0.14, deep: 0.16, out: 0.08, long: 0.85, tone: -0.02 };
    ring(site, sheet, v, { ...beam, seed: seed + v * 9, row });
  }
}

interface Corbels {
  readonly seed: number;
  readonly h: number;
  /** How far they reach out, and how far apart they are. */
  readonly out: number;
  readonly every: number;
  readonly gone?: number;
}

/** Rounded brackets that carry whatever leans out above them. */
export function corbels(
  site: Site,
  wall: Sheet,
  v: number,
  { seed, h, out, every, gone = 0 }: Corbels,
): void {
  const draw = drawsFrom(seed * 17 + 5);
  const { trim } = site.hue;
  const n = Math.max(4, Math.round(wall.long(v) / every));
  for (let i = 0; i < n; i++) {
    if (draw() < gone) continue;
    const joiner = site.joiner(wall.frameAt((i + 0.5) / n, v));
    const a = draw() * 0.06 - 0.12;
    for (const [y, z, wide, high, share, tone] of [
      [0.17, 0.5, 0.34, 0.34, 1, a],
      [0.5, 0.32, 0.32, 0.34, 0.64, a - 0.04],
      [0.82, 0.16, 0.3, 0.32, 0.32, a - 0.08],
    ] as const) {
      const size: Vec3 = [every * wide, h * high, out * share];
      joiner.box([0, -h * y, out * z], size, trim, tone);
    }
  }
}

interface Block {
  readonly size: Vec3;
  readonly row: number;
  readonly tone: number;
  /** How far its corners are knocked about. */
  readonly rough: number;
  /** The radius of the wall it is laid in, if that is round. */
  readonly bend?: number;
}

/** One old block, its corners knocked about. */
export function block(
  site: Site,
  frame: Matrix4,
  draw: Draw,
  { size: [w, h, d], row, tone, rough, bend = 0 }: Block,
): void {
  const k = draw() * 90;
  const body = reshaped(
    boxOf(w, h, d, bend > 0 ? 4 : 2, 1, 2).apart(),
    ([x, y, z]) => {
      const stray = (a: number): number =>
        (noise(x * 3.1 + a + k, y * 2.7 + z * 3.3 + a) - 0.5) * 2 * rough;
      const isCorner = Math.abs(x) > w * 0.4 && Math.abs(z) > d * 0.4;
      const c = isCorner ? 1 - 0.1 - rough * 0.8 : 1;
      return [
        x * c + stray(1) * w,
        y * (c < 1 && y > 0 ? 0.9 : 1) + stray(5) * h,
        z * c + stray(9) * d - (bend > 0 ? (x * x) / (2 * bend) : 0),
      ];
    },
  );
  site.joiner(frame).add(body.relit(), row, tone);
}

interface Teeth {
  /** How thick the wall is, and how long and high its stones. */
  readonly thick: number;
  readonly size: number;
  readonly high: number;
  readonly field?: Field | undefined;
  /** Whether nothing is laid at a place on the edge. */
  readonly skips: (t: number, v: number) => boolean;
}

class Toothing {
  readonly #site: Site;
  readonly #wall: Sheet;
  readonly #how: Teeth;
  readonly #draw: Draw;
  readonly #done = new Set<string>();
  /** The longest a stone may be in this wall. */
  readonly #long: number;
  readonly #bend: number;
  /** How much of the next loose stone is due. */
  #due = 0;

  constructor(site: Site, wall: Sheet, seed: number, how: Teeth) {
    this.#site = site;
    this.#wall = wall;
    this.#how = how;
    this.#draw = drawsFrom(seed + 77);
    const radius = wall.radius(wall.high * 0.5);
    this.#long = Math.min(1.25, wall.isRound ? 0.42 * radius + 0.16 : 9);
    this.#bend = wall.isRound ? radius : 0;
  }

  /** How much wall there is to hold a stone, going sideways from the break. */
  #holds(t: number, v: number, way: number, most: number): number {
    const { field } = this.#how;
    if (field === undefined) return most;
    const long = this.#wall.long(v);
    let w = 0;
    while (w < most && field(t + (way * (w + 0.12)) / long, v) > 0) w += 0.12;
    return w;
  }

  #lay(frame: Matrix4, size: Vec3, back: number): void {
    const { main, alt, tone } = this.#site.hue;
    const draw = this.#draw;
    const roll = wobble(draw, 0.03);
    const lies = new Matrix4().makeRotationZ(roll).setPosition(0, 0, -back);
    const row = draw() < 0.8 ? main : alt;
    const value = tone - 0.02 + wobble(draw, 0.07);
    const look = { size, row, tone: value, rough: 0.035, bend: this.#bend };
    block(this.#site, within(frame, lies), draw, look);
  }

  edge(a: Spot, b: Spot): void {
    const wall = this.#wall;
    const t = (a.t + b.t) / 2;
    const v = (a.v + b.v) / 2;
    if (this.#how.skips(t, v)) return;
    const from = wall.at(a.t, a.v);
    const to = wall.at(b.t, b.v);
    const frame = wall.frameAt(turned(t), v);
    const out = normalized(cross(sub(to, from), wall.normal(a.t, a.v)));
    const along = new Vector3().setFromMatrixColumn(frame, 0);
    const side = new Vector3(...out).dot(along);
    if (Math.abs(side) > 0.62) this.#tooth(t, v, side);
    else if (out[1] >= 0) this.#loose({ t, v }, frame, gapOf(from, to));
  }

  /** Each course ends in one long or one short stone by turns, built well into the wall. */
  #tooth(t: number, v: number, side: number): void {
    const wall = this.#wall;
    const { thick, high } = this.#how;
    const draw = this.#draw;
    const j = Math.floor(v / high);
    const key = `${j}:${Math.round((t * wall.long(v)) / 0.8)}${side > 0}`;
    if (this.#done.has(key)) return;
    this.#done.add(key);
    const inward = -Math.sign(side);
    const past = j % 2 === 0 ? 0.03 + 0.07 * draw() : 0.16 + 0.24 * draw();
    const reach = past * smooth(0.1, 1.1, this.#holds(t, v, inward, 1.2));
    const y = (j + 0.5) * high;
    const most = Math.min(this.#long, 0.55 + 0.6 * draw());
    const bed = this.#holds(t, y, inward, most);
    const w = bed + reach;
    if (bed < 0.2) return;
    const middle = t + (Math.sign(side) * (reach - w / 2)) / wall.long(v);
    const at = wall.isClosed ? turned(middle) : middle;
    const size: Vec3 = [w, high - 0.025, thick + 0.035];
    this.#lay(wall.frameAt(at, y), size, thick / 2);
  }

  /** Where the break lies level a few loose stones still sit in their bed. */
  #loose({ t, v }: Spot, frame: Matrix4, long: number): void {
    const { thick, size, high } = this.#how;
    const draw = this.#draw;
    this.#due += long / (size * 1.5);
    if (this.#due < draw()) return;
    this.#due -= 1;
    if (draw() < 0.3) return;
    const half =
      Math.min(
        this.#holds(t, v - 0.2, 1, 0.6),
        this.#holds(t, v - 0.2, -1, 0.6),
      ) + 0.08;
    const own = size * (0.75 + draw() ** 1.5);
    const w = Math.min(this.#long, 2 * half, own);
    const h = high * (0.6 + 0.35 * draw());
    const isWhole = draw() < 0.6;
    const up = h * (0.02 + 0.3 * draw());
    if (w < 0.25) return;
    const lies = within(frame, new Matrix4().setPosition(0, up, 0));
    const deep = thick * (isWhole ? 0.96 : 0.5);
    const back = isWhole ? thick / 2 : thick * (draw() < 0.5 ? 0.26 : 0.72);
    this.#lay(lies, [w, h, deep], back);
  }
}

/** Ends a broken wall the way masons leave one they mean to go on with. */
export function teeth(
  site: Site,
  wall: Sheet,
  { rims }: Pick<Skin, "rims">,
  seed: number,
  how: Teeth,
): void {
  const toothing = new Toothing(site, wall, seed, how);
  for (const [a, b] of rims) toothing.edge(a, b);
}

/** One of the `many` stones of an arch, narrower toward the middle, so the joints stay thin. */
export function wedgeOf(
  long: number,
  radius: number,
  many: number,
  deep: number,
): Surface {
  return reshaped(boxOf(long, 1, deep).apart(), ([x, y, z]) => {
    const wide = ((radius + (x > 0 ? long : 0)) * Math.PI) / many - 0.014;
    return [x, y * wide, z];
  }).relit();
}
