// The roofs of landmarks: any sheet covered in slate, tile or thatch, and the round
// ones, belled, pointed or domed. Neglect tears them.

import {
  TAU,
  type Vec3,
  add,
  along,
  clamp,
  drawsFrom,
  fbm,
  lerp,
  noise,
  oneOf,
  smooth,
  sub,
} from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { cylinderOf, sphereOf } from "../bodies.ts";
import { frameAt, placeIn } from "../home/space.ts";
import { R } from "../paint/light.ts";
import { MARK, type Mark } from "../paint/marks.ts";
import { normalized } from "../paint/turns.ts";
import { Surface, gridOf } from "../surface.ts";
import type { Matrix4 } from "../three.ts";
import { climb } from "./climb.ts";
import { garland } from "./garland.ts";
import { type Field, type Sheet, sheetOf, turnOf, wayAlong } from "./sheet.ts";
import type { Roof, Site } from "./site.ts";
import { type Skin, skin } from "./skin.ts";
import { Quarry, stones } from "./stones.ts";

export const ROOFS = {
  slate: { row: R.lead, tone: -0.07 },
  tile: { row: R.clay, tone: 0.02 },
  thatch: { row: R.thatch, tone: -0.02 },
} as const satisfies Readonly<
  Record<Roof, { readonly row: number; readonly tone: number }>
>;
/** What a roof is mended with, and how much lighter that is. */
const PATCHES = {
  slate: { row: R.clay, lift: 0.02 },
  tile: { row: R.rosy, lift: -0.05 },
  thatch: { row: R.straw, lift: 0.02 },
} as const;

/** Where neglect has opened a roof: torn places with soft edges, reserved for failing and ruined buildings. */
export function tornIn(
  site: Site,
  sheet: Sheet,
  seed: number,
  size = 1.6,
  more = 0,
): Field | undefined {
  if (!site.isDerelict) return undefined;
  const d = site.decay + more;
  if (d < 0.25) return undefined;
  return (t, v) => {
    const [x, y, z] = sheet.at(t, v);
    const n = fbm(x / size + seed, z / size + y / size, 3);
    return 0.3 + (0.86 - d * 0.62 - n) * 2.2;
  };
}

interface Roofing {
  /** How much climbs it. */
  readonly green: number;
  readonly kind?: Roof | undefined;
  readonly field?: Field | undefined;
  /** Whether it is a dome of bare stone. */
  readonly isStone?: boolean;
}

class Covering {
  readonly #site: Site;
  readonly #sheet: Sheet;
  readonly #seed: number;
  readonly #kind: Roof;
  readonly #isStone: boolean;
  readonly #look: { readonly row: number; readonly tone: number };
  readonly #field: Field | undefined;

  constructor(site: Site, sheet: Sheet, seed: number, how: Roofing) {
    const { kind = site.roof, field, isStone = false } = how;
    const { main, tone } = site.hue;
    this.#site = site;
    this.#sheet = sheet;
    this.#seed = seed;
    this.#kind = kind;
    this.#isStone = isStone;
    this.#look = isStone ? { row: main, tone } : ROOFS[kind];
    this.#field = field ?? tornIn(site, sheet, seed);
  }

  get #tall(): number {
    return this.#sheet.high - this.#sheet.low;
  }

  /** The value of a place, which grows lighter toward the ridge. */
  readonly #sweep = (t: number, v: number): number => {
    const [x, y, z] = this.#sheet.at(t, v);
    const seed = this.#seed;
    const k = (v - this.#sheet.low) / this.#tall;
    const drift = fbm(x / 2.6 + seed, z / 2.6 + y / 2, 3) - 0.5;
    return (
      this.#look.tone +
      lerp(-0.09, 0.05, smooth(0, 0.8, k + drift * 0.8)) +
      (fbm(x / 1.1 + seed, z / 1.1 + y, 2) - 0.5) * 0.12
    );
  };

  cover(green: number): Skin {
    const site = this.#site;
    const sheet = this.#sheet;
    const seed = this.#seed;
    const field = this.#field;
    const { row } = this.#look;
    const laid = skin(site, sheet, {
      cell: 0.36,
      field,
      thick: 0.13,
      hasInside: true,
      row,
      second: row,
      innerRow: R.timber,
      innerTone: -0.12,
      rimTone: -0.06,
      patch: 1.2,
      rough: 0.04,
      shade: (t, v) => [this.#sweep(t, v), 0],
    });
    if (this.#isStone) {
      const shade = (t: number, v: number): readonly [number, number] => [
        this.#sweep(t, v),
        0.3,
      ];
      const laying = { course: 0.42, long: 0.8, drawn: 0.45 };
      stones(site, sheet, seed, { shade, field, ...laying });
    } else {
      this.#tiles();
      if (site.care === 1 || site.care === 2) this.#mend();
    }
    const amount = clamp(green + 0.36 * site.wild - 0.1, 0, 0.8);
    climb(site, sheet, laid.outside, seed + 9, {
      amount: amount * 0.72,
      tone: -0.04,
      per: 260,
      size: 0.095,
      from: sheet.low,
      reach: 0.5,
      keep: field && ((t, v): number => field(t, v) - 0.05),
      spread: 1.9,
      thick: 0.09,
      olive: 0.4,
      contrast: 0.75,
    });
    this.#eave(amount);
    return laid;
  }

  /** The eave's own edge, soft with moss. */
  #eave(amount: number): void {
    const { low } = this.#sheet;
    const field = this.#field;
    const line = Array.from({ length: 41 }, (_, i) => i / 40)
      .filter((t) => field === undefined || field(t, low + 0.1) > 0)
      .map((t) => this.#sheet.at(t, low + 0.03));
    if (line.length <= 30) return;
    const bare = lerp(0.66, 0.3, amount);
    const how = { per: 70, bare, size: 0.07, drop: 0.24 };
    garland(this.#site, line, this.#seed + 4, how);
  }

  /** Where a roof has been mended with what there was: a square of other tiles, course by course, its edge as ragged as the hole it closed. */
  #mend(): void {
    const sheet = this.#sheet;
    const tall = this.#tall;
    const { row, lift } = PATCHES[this.#kind];
    const draw = drawsFrom(this.#seed * 3 + 11);
    const laid = new Quarry();
    const area = sheet.long(sheet.low + tall * 0.4) * tall;
    const n = area < 5 ? 0 : 1 + Math.floor(draw() * Math.min(3, area / 26));
    for (let k = 0; k < n; k++) {
      const middle = 0.12 + 0.76 * draw();
      const foot = sheet.low + tall * (0.12 + 0.42 * draw());
      const rows = 3 + Math.floor(draw() * 4);
      const wide = 0.45 + 0.6 * draw();
      for (let j = 0; j < rows; j++) {
        const v = foot + j * 0.23;
        const long = sheet.long(v);
        const a = -wide * (0.7 + 0.5 * draw());
        const b = wide * (0.7 + 0.5 * draw());
        for (let u = a + (j % 2) * 0.12; u < b; u += 0.25) {
          const from = middle + u / long;
          const to = from + 0.25 / long;
          if (!this.#isMendable(from, to, v)) continue;
          const tone = this.#sweep(from, v) + lift + wobble(draw, 0.09);
          laid.dress(sheet, draw, {
            from,
            to,
            v,
            high: 0.25,
            out: 0.035,
            row,
            tone,
          });
        }
      }
    }
    laid.lay(this.#site);
  }

  #isMendable(from: number, to: number, v: number): boolean {
    const { high, isClosed } = this.#sheet;
    const field = this.#field;
    const isPast = !isClosed && (from < 0.02 || to > 0.98);
    if (v + 0.2 > high || isPast) return false;
    return (
      field === undefined || Math.min(field(from, v), field(to, v)) >= 0.12
    );
  }

  #isCovered(t: number, v: number): boolean {
    if (!this.#sheet.isClosed && (t < 0.015 || t > 0.985)) return false;
    return this.#field === undefined || this.#field(t, v) >= 0.06;
  }

  /** Courses of tile or straw, drawn in loose passages. */
  #tiles(): void {
    const sheet = this.#sheet;
    const seed = this.#seed;
    const draw = drawsFrom(seed * 7 + 1);
    const isThatch = this.#kind === "thatch";
    const rows = Math.round(this.#tall / (isThatch ? 0.34 : 0.22));
    for (let j = 0; j < rows; j++) {
      const v = sheet.low + ((j + 0.35) / rows) * this.#tall;
      const long = sheet.long(v);
      const n = Math.max(3, Math.round(long / (isThatch ? 0.3 : 0.25)));
      for (let i = 0; i < n; i++) {
        const t = (i + (j % 2) * 0.5 + wobble(draw, 0.16)) / n;
        if (!this.#isCovered(t, v)) continue;
        const [x, y, z] = sheet.at(t, v);
        const passage = fbm(x * 0.42 + seed + 9, z * 0.42 + y * 0.5, 2);
        const drawn =
          smooth(0.42, 0.58, passage) + 0.6 * smooth(0.12, 0.02, j / rows);
        const share = isThatch ? 0.7 + 0.3 * drawn : 0.3 + 0.6 * drawn;
        if (draw() > share) continue;
        const tile = { t, v, j, over: j / rows, long, drawn };
        if (isThatch) this.#straw(tile, draw);
        else this.#tile(tile, draw);
      }
    }
  }

  #lay(mark: Omit<Mark, "face">): void {
    this.#site.paint.bags.solids.add({ ...mark, face: 0 });
  }

  #straw({ t, v, j }: Tile, draw: Draw): void {
    const { low, high } = this.#sheet;
    const [x, y, z] = this.#sheet.at(t, v);
    const n = this.#sheet.normal(t, v);
    const drift = fbm(x * 0.55 + this.#seed, z * 0.55 + y * 0.6, 3);
    const up = this.#sheet.at(t, Math.min(high, v + 0.1));
    const way = normalized(sub(up, this.#sheet.at(t, Math.max(low, v - 0.1))));
    const value = this.#sweep(t, v);
    // One draw goes by that only a tile needs, for only a tile can slip.
    draw();
    this.#lay({
      p: along([x, y, z], n, 0.03),
      n,
      dir: add(way, [wobble(draw, 0.16), 0, wobble(draw, 0.16)]),
      w: 0.24 + 0.2 * draw(),
      h: 0.03 + 0.035 * draw(),
      mark: oneOf([MARK.streak, MARK.streak, MARK.ragged], draw),
      row: draw() < 0.2 ? R.soil : this.#look.row,
      tone:
        value -
        0.07 * (j % 3 === 0 ? 1 : 0) +
        (drift - 0.5) * 0.12 +
        wobble(draw, 0.08),
      lift: 0.02,
      seed: draw(),
    });
  }

  #tile({ t, v, over, long, drawn }: Tile, draw: Draw): void {
    const sheet = this.#sheet;
    const { row } = this.#look;
    const n = sheet.normal(t, v);
    const dir = wayAlong(sheet, t, v, 0.02);
    const value = this.#sweep(t, v);
    const isSlipped = draw() < this.#site.decay * 0.12;
    this.#lay({
      p: along(sheet.at(t, v), n, 0.03),
      n,
      dir: isSlipped ? add(dir, [0, wobble(draw, 0.7), 0]) : dir,
      w: 0.122 + 0.014 * draw(),
      h: 0.13,
      mark: MARK.dab,
      row,
      tone: value + (draw() - 0.46) * (this.#kind === "tile" ? 0.075 : 0.05),
      lift: 0.01 + 0.03 * (1 - over),
      seed: draw(),
    });
    if (draw() >= 0.3 + 0.45 * drawn) return;
    this.#lay({
      p: along(sheet.at(t, Math.max(sheet.low, v - 0.11)), n, 0.05),
      n,
      dir,
      w: Math.min(0.16 + 0.16 * draw(), long * 0.05),
      h: 0.012 + 0.012 * draw(),
      mark: MARK.streak,
      row,
      tone: value - 0.05 - 0.06 * drawn - 0.03 * draw(),
      lift: 0.05 + 0.03 * (1 - over),
      seed: draw(),
    });
  }
}

/** A tile in its course: its place, the number of the course and how far up that is, and how firmly it is drawn. */
interface Tile {
  readonly t: number;
  readonly v: number;
  readonly j: number;
  readonly over: number;
  readonly long: number;
  readonly drawn: number;
}

/** Covers any sheet: the sheet itself, its underside and edge, courses of tile, weather and moss. */
export const roofOver = (
  site: Site,
  sheet: Sheet,
  seed: number,
  how: Roofing,
): Skin => new Covering(site, sheet, seed, how).cover(how.green);

export type RoundShape = "witch" | "cone" | "dome" | "onion";

/** A pointed dome is two arcs that meet at this angle. */
const PEAK = Math.acos(0.42 / 1.42);

/** How wide and how high each is at a share of the way up, against its eave and its height, and where it is so high. */
const SHAPES: Readonly<
  Record<
    RoundShape,
    {
      readonly wide: (k: number, reach: number) => number;
      readonly high: (k: number) => number;
      readonly back: (y: number) => number;
    }
  >
> = {
  witch: {
    wide: (k, e) => e * (1 - k) ** 1.32 * 0.97 + 0.03 * (1 - k),
    high: (k) => k,
    back: (y) => y,
  },
  cone: { wide: (k, e) => e * (1 - k), high: (k) => k, back: (y) => y },
  dome: {
    wide: (k, e) => e * Math.cos((k * Math.PI) / 2) ** 0.96,
    high: (k) => Math.sin((k * Math.PI) / 2),
    back: (y) => (Math.asin(y) * 2) / Math.PI,
  },
  onion: {
    wide: (k, e) => e * (1.42 * Math.cos(k * PEAK) - 0.42),
    high: (k) => Math.sin(k * PEAK) / Math.sin(PEAK),
    back: (y) => Math.asin(y * Math.sin(PEAK)) / PEAK,
  },
};

interface RoundRoof extends Roofing {
  /** How wide what it stands on is, and how far it reaches past that. */
  readonly radius: number;
  readonly over?: number;
  readonly tall: number;
  readonly seed: number;
  readonly shape: RoundShape;
  readonly hasFinial?: boolean;
  /** How many ribs climb it. Left out, a dome has them by its size. */
  readonly ribs?: number;
}

export interface Roofed {
  /** How high its tip is. */
  readonly tip: number;
  readonly sheet: Sheet;
  readonly skin: Skin;
}

/** The sheet of a round roof, whose frame stands at its eave. */
function roundSheet(
  frame: Matrix4,
  { radius, over = 0.35, tall, seed, shape, isStone }: RoundRoof,
): Sheet {
  const reach = radius + over;
  const isDome = shape === "dome";
  const long = Math.hypot(reach, tall) * (isDome ? 1.12 : 1.02);
  const { wide, high, back } = SHAPES[shape];
  return sheetOf(frame, {
    at: (t, v) => {
      const k = v / long;
      const a = t * TAU;
      const [sin, cos] = [Math.sin(a), Math.cos(a)];
      const uneven = 1 + 0.02 * (noise(cos * 2 + seed, sin * 2 + k * 3) - 0.5);
      const q = Math.max(0.012, wide(k, reach)) * uneven;
      const sag =
        isStone === true
          ? 0
          : 0.05 * (noise(cos * 1.6 + seed, sin * 1.6) - 0.5);
      return [sin * q, high(k) * tall + sag, cos * q];
    },
    low: 0,
    high: long,
    long: (v) => TAU * Math.max(0.02, wide(v / long, reach)),
    isClosed: true,
    find: ([x, y, z]) => [
      turnOf(Math.atan2(x, z)),
      back(clamp(y / tall, 0, 1)) * long,
    ],
  });
}

const isDomed = (shape: RoundRoof["shape"]): boolean =>
  shape === "dome" || shape === "onion";

/** A round roof. It stands on its eave. */
export function roundRoof(
  site: Site,
  frame: Matrix4,
  asked: RoundRoof,
): Roofed {
  const { radius, tall, seed, field, isStone = false } = asked;
  const { kind = site.roof, green } = asked;
  const sheet = roundSheet(frame, asked);
  const long = sheet.high;
  // A torn roof still hangs from its tip, on the ribs that show through the holes.
  const torn = tornIn(site, sheet, seed);
  const hanging: Field | undefined =
    torn && ((t, v): number => torn(t, v) + 0.9 * smooth(0.5, 0.8, v / long));
  const covered = roofOver(site, sheet, seed, {
    green,
    kind,
    field: field ?? hanging,
    isStone,
  });
  if (field === undefined) bones(site, sheet, radius);
  const isLead = !isStone && kind === "slate";
  const count = asked.ribs ?? ribsOf(asked);
  for (let i = 0; i < count; i++) {
    rib(site, sheet, (i + 0.5) / count, {
      wide: 0.07 + 0.026 * radius,
      isLead,
      field,
    });
  }
  const tip = placeIn(frame, 0, tall, 0);
  if (asked.hasFinial !== false) finial(site, tip, asked);
  return { tip: tip[1], sheet, skin: covered };
}

/** The rafters of a round roof, where it is torn. */
function bones(site: Site, sheet: Sheet, radius: number): void {
  if (!site.isDerelict) return;
  const long = sheet.high * 0.92;
  const many = Math.max(8, Math.round(radius * 5));
  for (let i = 0; i < many; i++) {
    const t = (i + 0.5) / many;
    for (let k = 0; k < 6; k++) {
      const n = sheet.normal(t, long * (k / 6));
      const a = along(sheet.at(t, long * (k / 6)), n, -0.2);
      const b = along(sheet.at(t, long * ((k + 1) / 6)), n, -0.2);
      site.joiner().bar(a, b, 0.11, R.timber, -0.02);
    }
  }
}

interface Rib {
  readonly wide: number;
  /** Whether it is of lead, or else of stone. */
  readonly isLead: boolean;
  readonly field: Field | undefined;
}

/** How many ribs a dome of this size has, if nobody asks for a number. */
const ribsOf = ({ shape, radius }: RoundRoof): number =>
  isDomed(shape) && radius > 0.7 ? 2 * Math.round(3 + radius * 0.7) : 0;

/** A rib of stone or lead that climbs a dome from its drum to its crown. */
function rib(
  site: Site,
  sheet: Sheet,
  t: number,
  { wide, isLead, field }: Rib,
): void {
  const row = isLead ? ROOFS.slate.row : site.hue.trim;
  const tone = isLead ? 0.05 : -0.06;
  const long = sheet.high;
  const at = (k: number): Vec3 => {
    const v = lerp(0.02, long * 0.95, k / 14);
    return along(sheet.at(t, v), sheet.normal(t, v), 0.02);
  };
  for (let k = 0; k < 14; k++) {
    const isOpen =
      field !== undefined &&
      Math.min(
        field(t, (long * 0.95 * k) / 14),
        field(t, (long * 0.95 * (k + 1)) / 14),
      ) < 0.1;
    if (!isOpen) site.joiner().bar(at(k), at(k + 1.04), wide, row, tone);
  }
}

/** The ball and pole on the tip, which only a kept roof still has. */
function finial(site: Site, tip: Vec3, { radius, shape }: RoundRoof): void {
  if (site.isDerelict) return;
  const joiner = site.joiner(frameAt(...tip, 0));
  joiner.add(cylinderOf(0.035, 0.09, 0.7, 7).shifted(0, 0.2, 0), R.slate, 0);
  const ball = sphereOf(0.07 + radius * 0.03, 12, 9).shifted(0, 0.42, 0);
  joiner.add(ball, R.gold, 0.02);
  if (site.isThriving && radius > 0.8) {
    // A long pennant, out on the wind.
    const long = 0.9 + radius * 0.34;
    const cloth = gridOf(
      (u, v) => [
        0.03 + long * u,
        1.36 +
          0.34 * (v - 0.5) * (1 - 0.85 * u) * (0.7 + 0.3 * radius) +
          0.06 * Math.sin(u * 5),
        0.07 * Math.sin(u * 6.5) * u,
      ],
      14,
      2,
    ).withFlex((_, i) => {
      const col = i % 15;
      return col === 0 ? 0 : (col / 14) ** 1.15;
    });
    const row = site.rose === R.daisy ? R.coral : site.rose;
    const back = new Surface(
      cloth.positions,
      cloth.normals.map((v) => -v),
      cloth.index.map((v, i, a) => {
        if (i % 3 === 0) return a[i + 1] as number;
        return i % 3 === 1 ? (a[i - 1] as number) : v;
      }),
      cloth.tone,
      cloth.flex,
    );
    joiner.add(cloth, row, 0.02);
    joiner.add(back, row, 0.02);
  }
  const pole = cylinderOf(0.018, 0.025, 1.1, 5)
    .shifted(0, 0.9, 0)
    .scaled(1, isDomed(shape) ? 0.7 : 1, 1);
  joiner.add(pole, R.dark, 0.1);
}
