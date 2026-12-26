// What is left of the ancient tree: a fluted shell of silver wood, split from its fork
// to its foot so that the sky and a young wood show inside. One living limb still
// carries a whole crown, and what the people made is still there: their door among
// the roots, a piece of a balcony, a window, a stair, a lantern.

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
  power,
  scale,
  smooth,
  sub,
} from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { frameAt, placeIn, within } from "../home/space.ts";
import { SIDES, type Side } from "../home/volumes.ts";
import { R } from "../paint/light.ts";
import { MARK, type Marks, PER_MARK } from "../paint/marks.ts";
import type { Paint } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { scatter } from "../scatter.ts";
import { Matrix4 } from "../three.ts";
import { type Bedded, footBeds, garden, ledgeBush } from "./beds.ts";
import { climb, crest } from "./climb.ts";
import { garland } from "./garland.ts";
import { floor } from "./ground.ts";
import { type Bough, limb, splinter } from "./limb.ts";
import { archway } from "./openings.ts";
import {
  type Sheet,
  type Top,
  brokenTop,
  sheetOf,
  turnOf,
  turned,
} from "./sheet.ts";
import { type Site, at5, range } from "./site.ts";
import { type Shade, type Skin, skin } from "./skin.ts";
import { Quarry } from "./stones.ts";
import { keepWood, plant } from "./trees.ts";

export interface Grown {
  readonly size: number;
  readonly high: number;
  readonly seed: number;
  readonly side: Side;
}

/** Wood that has been dead for a hundred years is gray, and not green. */
const OLD = R.timber;
/** The way out at an angle. */
const outAt = (a: number): Vec3 => [Math.sin(a), 0, Math.cos(a)];
/** How far apart two angles are. */
const apart = (a: number, b: number): number =>
  Math.abs((((((a - b) / TAU) % 1) + 1.5) % 1) - 0.5) * TAU;

/** A window that people cut in it: its place, and how wide it is. */
type Eye = readonly [t: number, v: number, wide: number];

/** The bole of the tree as a sheet, and where it has opened. */
class Shell {
  readonly tall: number;
  readonly girth: number;
  /** Where the trunk has split, as an angle from the door. */
  readonly rift: number;
  readonly door: { readonly w: number; readonly h: number };
  readonly sheet: Sheet;
  readonly eyes: readonly Eye[];
  readonly top: Top;
  readonly #size: number;
  readonly #seed: number;
  readonly #folds: number;
  /** How far the grain turns on its way up. */
  readonly wind: number;
  readonly #toes: number;

  constructor({ rank }: Site, { size, high, seed, side }: Grown, draw: Draw) {
    this.#size = size;
    this.#seed = seed;
    this.girth = 1.28 * size;
    this.tall = high * 0.55;
    this.#folds = 7 + Math.floor(draw() * 4);
    this.wind = side * range(draw, 0.24, 0.42);
    this.#toes = 5 + Math.floor(draw() * 2);
    const tall = this.tall;
    const lean = (y: number): number =>
      0.075 * Math.max(0, y) * -side + 0.05 * size * Math.sin(y / size);
    this.sheet = sheetOf(frameAt(0, 0, 0, 0), {
      at: (t, y) => {
        const a = t * TAU;
        const d = this.reach(a, y);
        return [Math.sin(a) * d + lean(y), y, Math.cos(a) * d];
      },
      low: -0.9,
      high: tall * 1.12,
      long: () => TAU * this.girth,
      isClosed: true,
      find: ([x, y, z]) => [turnOf(Math.atan2(x - lean(y), z)), y],
    });
    this.rift = side * range(draw, 0.85, 1.05);
    const broken = brokenTop(this.sheet, seed, tall * 0.56, tall * 1.1, {
      breach: turnOf(this.rift),
      wide: 0.2,
      course: 0.3,
      block: 0.5,
    });
    this.top = (t): number =>
      broken(t) +
      0.55 * size * (noise(t * 46 + seed, 1) - 0.5) +
      0.3 * size * (noise(t * 110 + seed, 4) - 0.5);
    this.door = {
      w: at5([0.75, 0.95, 1.15, 1.4, 1.7], rank),
      h: at5([1.5, 1.85, 2.2, 2.7, 3.3], rank),
    };
    this.eyes = Array.from({ length: 1 + rank }, (_, i): Eye => {
      const off = i > 0 ? range(draw, -0.15, 0.15) : 0;
      const a = -side * (0.55 + i * 1.05) + off;
      const v =
        i > 0
          ? range(draw, 0.3, 0.62) * tall
          : Math.max(this.door.h * 1.35, tall * 0.42);
      return [turnOf(a), v, 0.42 + 0.07 * rank];
    });
  }

  /** How near a place is to the ridge of a fold, 0 to 1. */
  fold(a: number, y: number): number {
    const turn = a + (this.wind * y) / this.#size;
    const wave = 0.5 * Math.sin(a * 2 + this.#seed);
    return power(Math.abs(Math.sin((turn * this.#folds) / 2 + wave)), 0.8);
  }

  /** How far it is from its axis at an angle and a height. */
  reach(a: number, y: number): number {
    const seed = this.#seed;
    const size = this.#size;
    const { wind, tall } = this;
    const u = Math.max(0, y) / size;
    const swing = 1.2 * Math.sin(a + seed);
    const toe = power(
      0.5 + 0.5 * Math.cos(a * this.#toes + seed + swing + wind * u),
      1.7,
    );
    const thread = a * this.#folds * 1.5 + (wind * y * 9) / size + seed;
    const uneven = noise(Math.cos(a) * 2 + seed, Math.sin(a) * 2 + y * 0.3);
    return (
      this.girth *
      (0.5 +
        0.52 * this.fold(a, y) +
        0.05 * Math.abs(Math.sin(thread)) +
        0.14 * uneven +
        0.34 * Math.exp(-u * 1.4) +
        1.35 * toe * Math.exp(-u * 3) +
        0.2 * smooth(tall * 0.5, tall, y))
    );
  }

  /** Meters to the edge of the rift. */
  split(t: number, y: number): number {
    const size = this.#size;
    const { tall } = this;
    const a =
      t * TAU -
      this.rift +
      ((this.wind * y) / size) * 0.7 +
      0.14 * Math.sin((y * 1.7) / size + this.#seed);
    const half = 0.62 * smooth(tall * 0.12, tall * 0.8, y) ** 1.2 - 0.02;
    return (
      apart(a, 0) * this.girth -
      size * half -
      0.1 * (noise(y * 3, this.#seed) - 0.5)
    );
  }

  /** Meters to the edge of all that is left. */
  readonly field = (t: number, y: number): number => {
    const { w, h } = this.door;
    const beside = Math.min(t, 1 - t) * TAU * this.girth;
    const mouth =
      Math.hypot(beside / (w * 0.62), Math.max(0, y - h * 0.42) / (h * 0.64)) -
      1;
    const room = Math.min(this.top(t) - y, mouth * w * 0.6, this.split(t, y));
    return this.eyes.reduce((d, [at, v, wide]) => {
      const x = apart(at * TAU, t * TAU) * this.girth;
      return Math.min(d, Math.hypot(x, (y - v) * 0.72) - wide);
    }, room);
  };

  readonly shade: Shade = (t, y) => {
    const a = t * TAU;
    const seed = this.#seed;
    const { tall } = this;
    const mossy = fbm(
      Math.cos(a) * 1.6 + seed + 7,
      Math.sin(a) * 1.6 + (y * 0.35) / this.#size,
      3,
    );
    return [
      -0.4 +
        0.48 * this.fold(a, y) ** 1.2 +
        0.2 * (fbm(a * 2.4 + seed, y * 0.18, 3) - 0.5) -
        0.1 * smooth(1.8, 0, y) +
        0.05 * smooth(tall * 0.4, tall, y),
      0.7 * smooth(0.46, 0.6, mossy + 0.2 * smooth(tall * 0.4, 0, y)),
    ];
  };
}

/** Drops the marks that lie no higher than `low`. */
const cut = (marks: Marks, low: number): void =>
  marks.thin((i) => (marks.numbers[i * PER_MARK + 1] as number) > low);

/** Takes the roots off a tree, so that its stem can grow out of a bough. */
function shear(tree: Paint, y: number): void {
  const { positions } = tree.wood;
  const highAt = (corner: number): number =>
    positions[corner * 3 + 1] as number;
  keepWood(tree, (i) => Math.max(highAt(i), highAt(i + 1), highAt(i + 2)) >= y);
  cut(tree.bags.solids, y);
  for (const bag of ["leaves", "bloom", "grass", "stains"] as const) {
    cut(tree.bags[bag], y + 1.2);
  }
}

class Hollow {
  readonly #site: Site;
  readonly #size: number;
  readonly #high: number;
  readonly #seed: number;
  readonly #side: Side;
  readonly #shell: Shell;
  readonly #draw: Draw;
  /** The angle of the limb that lives. */
  readonly #alive: number;
  /** The draws of what has grown up since. */
  readonly #heirs: Draw;
  /** The draws of what the people left. */
  readonly #left: Draw;

  constructor(site: Site, grown: Grown, draw: Draw) {
    this.#site = site;
    this.#size = grown.size;
    this.#high = grown.high;
    this.#seed = grown.seed;
    this.#side = grown.side;
    this.#draw = draw;
    this.#shell = new Shell(site, grown, draw);
    this.#alive = -grown.side * range(draw, 1.15, 1.4);
    this.#heirs = site.draws("heirs");
    this.#left = site.draws("left");
  }

  /** Lays a limb. A dead one ends in splinters. */
  #limb(bough: Bough, isDead: boolean): void {
    limb(this.#site, bough, this.#seed);
    if (isDead) splinter(this.#site, bough, this.#size ** 0.5, this.#draw);
  }

  /** Where the wall is at an angle and a height. */
  #on(a: number, y: number): Vec3 {
    return this.#shell.sheet.at(turnOf(a), y);
  }

  build(): number {
    const site = this.#site;
    const { rank } = site;
    const { sheet, field, girth, tall } = this.#shell;
    this.#wall();
    const grow = this.#living();
    const dead = this.#dead();
    this.#wood();
    this.#doorway();
    this.#eyes();
    if (rank >= 1) {
      const y = Math.max(this.#shell.door.h * 1.95, tall * 0.56);
      this.#balcony(y);
      this.#stair(y);
    }
    this.#lantern(dead ?? grow);
    this.#log();
    footBeds(site, site.draws("beds"), girth * 1.75, {
      n: 13 + rank * 3,
      clear: 0.5,
      size: 1.15,
    });
    site.ring(sheet, field, tall, 0.4);
    return girth * 2 + 1.6;
  }

  /** The shell itself, with its bark, its grain and what climbs it. */
  #wall(): void {
    const site = this.#site;
    const { rank } = site;
    const seed = this.#seed;
    const shell = this.#shell;
    const { sheet, field, shade, girth, door } = shell;
    const thick = 0.2 + 0.06 * rank;
    const laid = skin(site, sheet, {
      cell: 0.17 + 0.03 * rank,
      field,
      thick,
      hasInside: true,
      row: OLD,
      second: R.moss,
      innerRow: R.timber,
      innerTone: -0.06,
      rimTone: 0.1,
      shade,
      patch: 1.4,
      rough: 0.05,
    });
    this.#plates();
    this.#grain(laid);
    this.#inside(laid, thick + 0.015);
    crest(site, sheet, laid, seed, { thick: 0.35, high: 0.2, flower: 0.12 });
    climb(site, sheet, laid.outside, seed + 8, {
      amount: 0.44,
      per: 380 - rank * 45,
      size: 0.078 + rank * 0.007,
      keep: (t, v) =>
        Math.min(field(t, v), Math.min(t, 1 - t) * TAU * girth - door.w),
      spread: 2.2,
    });
  }

  /** Bark still holds in long plates along the ridges, each a hair lighter or darker than the next. */
  #plates(): void {
    const size = this.#size;
    const { sheet, field, shade, girth, tall, wind } = this.#shell;
    const plates = new Quarry();
    const draw = drawsFrom(this.#seed + 31);
    const many = Math.round(TAU * girth * tall * 7);
    for (let k = 0; k < many; k++) {
      const t = draw();
      const y = tall * 1.05 * draw();
      const high = (0.4 + 0.75 * draw()) * size ** 0.4;
      const wide = ((0.06 + 0.1 * draw()) * size ** 0.4) / sheet.long(y);
      const room = Math.min(
        field(t, y - high / 2),
        field(t, y + high / 2),
        field(t + wide, y),
        field(t - wide, y),
      );
      if (this.#shell.fold(t * TAU, y) < 0.34 || room < 0.12) continue;
      // A plate leans with the grain.
      const lean = (a: number, b: number): number =>
        a - ((b - y) * wind) / size / TAU;
      const face = {
        isClosed: false,
        long: (b: number): number => sheet.long(b),
        at: (a: number, b: number): Vec3 => sheet.at(lean(a, b), b),
        normal: (a: number, b: number): Vec3 => sheet.normal(lean(a, b), b),
      };
      const [tone, mix] = shade(t, y);
      plates.dress(face, draw, {
        from: t - wide / 2,
        to: t + wide / 2,
        v: y,
        high,
        out: 0.012,
        row: draw() < mix * 0.7 ? R.moss : OLD,
        tone: tone + wobble(draw, 0.07),
        gap: 0.004,
        worn: 0.09,
      });
    }
    plates.lay(this.#site);
  }

  /** Long strokes that follow the turn of the wood, dark in the folds and silver on the ridges. */
  #grain({ outside }: Skin): void {
    const site = this.#site;
    const seed = this.#seed;
    const { sheet, shade, wind } = this.#shell;
    const turn = (wind * 0.1) / this.#size / TAU;
    scatter(outside, 36 - 3 * site.rank, seed + 3, (p, n, draw) => {
      const [t, y] = sheet.find(p);
      const f = this.#shell.fold(t * TAU, y);
      const up = sub(sheet.at(t - turn, y + 0.1), sheet.at(t, y));
      const isPale = fbm(t * TAU * 4 + seed, y * 0.25, 2) > 0.52 && f > 0.55;
      const [tone, mix] = shade(t, y);
      const stray: Vec3 = [wobble(draw, 0.012), 0, wobble(draw, 0.012)];
      site.paint.bags.solids.add({
        p,
        n,
        dir: normalized(add(up, stray)),
        w: 0.16 + 0.42 * draw(),
        h: 0.016 + 0.04 * draw(),
        mark: MARK.streak,
        row: draw() < mix ? R.moss : OLD,
        tone:
          tone +
          (isPale ? 0.03 : 0) +
          (draw() - 0.55) * 0.09 -
          (f < 0.4 ? 0.05 : 0),
        face: 0,
        lift: 0.01,
        seed: draw(),
      });
    });
  }

  /** The bare wood inside: long pale grain, burnt dark in its hollows. */
  #inside({ outside }: Skin, deep: number): void {
    const site = this.#site;
    const seed = this.#seed;
    const { positions, normals, index } = outside;
    const core = {
      positions: Float32Array.from(
        positions,
        (x, i) => x - (normals[i] as number) * deep,
      ),
      normals: Float32Array.from(normals, (x) => -x),
      index,
    };
    scatter(core, 26 - 2 * site.rank, seed + 4, (p, n, draw) => {
      const [x, y, z] = p;
      const f = this.#shell.fold(Math.atan2(x, z), y);
      const burnt = fbm(x * 0.7 + seed, y * 0.3 + z * 0.6, 2) - 0.5;
      site.paint.bags.solids.add({
        p,
        n,
        dir: [wobble(draw, 0.16), 1, wobble(draw, 0.16)],
        w: 0.2 + 0.5 * draw(),
        h: 0.016 + 0.045 * draw(),
        mark: MARK.streak,
        row: draw() < 0.25 ? R.bark : R.timber,
        tone: -0.16 + 0.16 * (1 - f) + 0.3 * burnt + wobble(draw, 0.12),
        face: 0,
        lift: 0.01,
        seed: draw(),
      });
    });
  }

  /** The living limb, on the far side from the split. It turns up into the light and carries leaves as if nothing had happened. */
  #living(): readonly Vec3[] {
    const site = this.#site;
    const { rank } = site;
    const seed = this.#seed;
    const size = this.#size;
    const { girth, tall, top } = this.#shell;
    const alive = this.#alive;
    const y = Math.min(top(turnOf(alive)) - 0.5 * size, tall * 0.62);
    const from = this.#on(alive, y);
    const grow = Array.from({ length: 25 }, (_, k): Vec3 => {
      const u = k / 24;
      const inward = -0.5 * girth * (1 - u) * (k < 4 ? 1 : 0);
      const out = inward + size * 1.35 * 1.1 * u ** 0.85;
      return add(along(from, outAt(alive), out), [
        0,
        size * (0.62 * u + 0.62 * u ** 2.2),
        0.13 * size * Math.sin(u * 5),
      ]);
    });
    const girthAt = (k: number): number =>
      girth *
      (lerp(0.3, 0.15, k ** 0.8) +
        0.2 * Math.exp(-k * 9) +
        0.02 * Math.sin(k * 17));
    const bough = { line: grow, thick: girth * 0.3, moss: 0.6, girth: girthAt };
    this.#limb(bough, false);
    const end = grow[24] as Vec3;
    const crown = plant(site, this.#heirs, {
      x: end[0],
      y: end[1] - 0.4 * size,
      z: end[2],
      kind: "oak",
      scale: 0.44 * size,
      leaves: at5([7000, 9000, 14_000, 21_000, 34_000], rank),
    });
    shear(crown, end[1] - 0.06 * size);
    for (const i of [5, 10, 15]) {
      const line = [grow[i] as Vec3, grow[i + 3] as Vec3];
      const drop = 0.9 + 0.2 * rank;
      garland(site, line, seed + i, { per: 160, wide: 0.34, drop, bare: 0.2 });
    }
    // Ferns and ivy have made a nest where the bough turns up into its crown.
    const nest = { n: 300 + 90 * rank, row: R.ivy };
    const above = (by: number): Vec3 => add(end, [0, by * size, 0]);
    ledgeBush(site, above(0.02), girth * 0.27, seed + 21, nest);
    garland(site, [grow[21] as Vec3, above(0.1)], seed + 22, {
      per: 420,
      wide: girth * 0.42,
      drop: 0.8 + 0.2 * rank,
      bare: 0.05,
    });
    return grow;
  }

  /** The dead limbs, each with a fork. Gives back the first. */
  #dead(): readonly Vec3[] | undefined {
    const site = this.#site;
    const size = this.#size;
    const draw = this.#draw;
    const { girth, tall, top, rift } = this.#shell;
    let first: readonly Vec3[] | undefined;
    for (let i = 0; i < 2 + (site.rank >> 1); i++) {
      const off = this.#side * (0.75 + i * 1.05);
      const a = rift + off + range(draw, -0.2, 0.2);
      if (apart(a, this.#alive) < 0.5) continue;
      const y = Math.min(
        top(turnOf(a)) - 0.4 * size,
        tall * range(draw, 0.55, 0.8),
      );
      const long = size * range(draw, 1.1, 2.2);
      const bend = range(draw, -0.5, 0.5);
      const from = this.#on(a, y);
      const line = Array.from({ length: 8 }, (_, k): Vec3 => {
        const u = k / 7;
        const out = -0.4 * (1 - u) + long * u;
        const up = size * (0.5 * u + 0.35 * Math.sin(u * 4 + i)) * 0.8;
        return add(along(from, outAt(a + bend * u), out), [0, up, 0]);
      });
      const thick = girth * range(draw, 0.1, 0.15);
      this.#limb({ line, thick, moss: 0.45 }, true);
      const way = outAt(a - Math.sign(bend) * 0.9);
      const fork = Array.from({ length: 5 }, (_, k): Vec3 => {
        const out = along(line[4] as Vec3, way, (long * 0.36 * k) / 4);
        return add(out, [0, 0.1 * size * k * 0.8, 0]);
      });
      this.#limb({ line: fork, thick: thick * 0.5, moss: 0.3 }, true);
      first ??= line;
      if (i % 2 === 0) continue;
      const how = { per: 100, wide: 0.26, drop: 1.1, bare: 0.32 };
      garland(site, line, this.#seed + i, how);
    }
    return first;
  }

  /** Young trees in the light that comes through, tallest where the split lets them lean out. */
  #wood(): void {
    const site = this.#site;
    const { rank } = site;
    const draw = this.#heirs;
    const { girth, rift } = this.#shell;
    floor(site, frameAt(0, 0.12, 0, 0), girth * 0.95, {
      seed: this.#seed,
      tone: -0.04,
      tufts: 160,
    });
    const [x, , z] = scale(outAt(rift), girth * 0.22);
    plant(site, draw, {
      x,
      y: 0.1,
      z,
      kind: "birch",
      scale: clamp(this.#high * 0.072, 0.5, 1.9),
      leaves: 5000 + rank * 3500,
    });
    const spots = Array.from({ length: 4 + rank }, (): Bedded => {
      const a = draw() * TAU;
      const d = girth * 0.65 * Math.sqrt(draw());
      return {
        x: Math.sin(a) * d,
        z: Math.cos(a) * d - 0.2,
        y: 0.12,
        back: draw(),
      };
    });
    garden(site, spots, draw);
    for (let i = 0; i < 1 + (rank >> 1); i++) {
      const a = Math.PI + (i - 0.5) * 1.5 + draw() * 0.5;
      const d = girth * range(draw, 2, 2.7);
      plant(site, draw, {
        x: Math.sin(a) * d,
        z: Math.cos(a) * d,
        kind: oneOf(["birch", "lime", "oak"] as const, draw),
        scale: range(draw, 0.24, 0.42) * this.#size ** 0.5,
        leaves: 3000 + rank * 800,
      });
    }
  }

  /** Their arch of cut stone, set a little askew by the roots that have grown over its feet, and half of the door. */
  #doorway(): void {
    const site = this.#site;
    const { rank } = site;
    const side = this.#side;
    const draw = this.#left;
    const { sheet, door } = this.#shell;
    const { w, h } = door;
    const z = this.#shell.reach(0, h * 0.45) + 0.12;
    const askew = new Matrix4().makeRotationZ(side * 0.045);
    const frame = within(frameAt(0, 0, z, 0), askew);
    archway(site, frame, { w, h, isArched: true }, draw, {
      wide: clamp(w * 0.24, 0.2, 0.42),
      deep: 0.55,
      out: 0.1,
      gone: 0.04,
    });
    const hinge = frameAt(-side * w * 0.46, 0, -0.2, -side * 1.15);
    const joiner = site.joiner(within(frame, hinge));
    for (const i of [0, 1, 2, 4]) {
      const x = side * ((i + 0.5) / 5) * w * 0.92;
      const round = (w / 2) ** 2 - (Math.abs(x) - w * 0.46) ** 2;
      const y = h - w / 2 + Math.sqrt(Math.max(0, round));
      const at: Vec3 = [x, y / 2 - (i === 4 ? 0.1 : 0), 0];
      const size: Vec3 = [w * 0.17, y * (i === 1 ? 0.8 : 0.97), 0.07];
      joiner.box(at, size, R.blue, -0.02 + wobble(draw, 0.1));
    }
    for (const y of [0.22, 0.62]) {
      const at: Vec3 = [side * w * 0.4, h * y, 0.05];
      joiner.box(at, [w * 0.7, 0.08, 0.03], R.dark, 0.1);
    }
    for (const e of SIDES) {
      const isNear = e === side;
      // A root leaves the bark high up and crosses in front of the stones on its way to the ground.
      const line = Array.from({ length: 13 }, (_, k): Vec3 => {
        const u = k / 12;
        const x = e * w * lerp(1.05, isNear ? 0.2 : 0.75, u ** 1.5);
        const y = lerp(h * (isNear ? 1.5 : 0.95), -0.3, u ** 0.85);
        const t = x / (TAU * this.#shell.reach(0, Math.max(y, 0)));
        const out = lerp(-0.12, 0.34 + 0.05 * rank, smooth(0.1, 0.55, u));
        const on = sheet.at(turned(t), Math.max(y, -0.5));
        return add(on, [0, 0, out + 0.25 * u]);
      });
      const thick = 0.13 + 0.035 * rank;
      const swell = thick * (isNear ? 1 : 1.25);
      const girth = (k: number): number =>
        swell * (0.35 + 0.9 * smooth(0, 0.35, k) - 0.35 * smooth(0.6, 1, k));
      const bough = { line, thick: thick * (isNear ? 1 : 1.3), moss: 0.8 };
      this.#limb({ ...bough, girth }, false);
    }
  }

  /** The frames of its windows. The one beside the door hangs by one corner. */
  #eyes(): void {
    const site = this.#site;
    const side = this.#side;
    const draw = this.#left;
    const { sheet, eyes, top } = this.#shell;
    for (const [i, [t, v, wide]] of eyes.entries()) {
      const isLost = this.#shell.split(t, v) < wide || top(t) < v + wide * 1.6;
      if (isLost) continue;
      const isFirst = i === 0;
      const roll = isFirst ? side * 0.24 : 0.05;
      const frame = within(
        sheet.frameAt(t, v - wide * 1.1, 0.02),
        new Matrix4().makeRotationZ(roll),
      );
      const joiner = site.joiner(frame);
      const h = wide * 2.2;
      for (const s of SIDES) {
        const at: Vec3 = [s * wide * 0.82, h / 2, 0.05];
        joiner.box(at, [0.12, h, 0.14], R.timber, 0.05);
      }
      for (const y of [0, 1]) {
        const beam: Vec3 = [wide * 1.95, 0.12, 0.16];
        joiner.box([0, h * y, 0.05], beam, R.timber, 0.08);
      }
      joiner.box([0, h / 2, 0.05], [0.05, h, 0.05], R.white, -0.14);
      if (isFirst) {
        const bar: Vec3 = [wide * 1.6, 0.05, 0.05];
        joiner.box([0, h * 0.62, 0.05], bar, R.white, -0.14, 0.14);
        for (let k = 0; k < 4; k++) {
          const x = -side * (wide * 1.18 + k * 0.13 * wide);
          const slat: Vec3 = [wide * 0.12, h * 0.9, 0.05];
          const tone = -0.02 + wobble(draw, 0.06);
          joiner.box([x, h * 0.46, 0.08], slat, R.blue, tone, 0.1 * side);
        }
      }
      const line = [
        placeIn(frame, -wide, 0.02, 0.12),
        placeIn(frame, wide, 0.02, 0.12),
      ];
      const how = { per: 170, drop: 0.8, bare: 0.2, wide: 0.2 };
      garland(site, line, this.#seed + 40 + i, how);
    }
  }

  /** A piece of the balcony that ran all the way round. */
  #balcony(y: number): void {
    const site = this.#site;
    const side = this.#side;
    const draw = this.#left;
    const { sheet, field, girth } = this.#shell;
    const n = 8 + site.rank * 2;
    let post: Vec3 | undefined;
    for (let i = 0; i < n; i++) {
      const t = turnOf(-side * 0.35 - side * i * (0.3 / girth));
      if (field(t, y) < 0.1 || (i > 2 && draw() < 0.16)) {
        post = undefined;
        continue;
      }
      const sag = i > n - 4 ? -0.14 * (i - n + 4) : 0;
      const frame = sheet.frameAt(t, y, 0);
      const joiner = site.joiner(frame);
      const tone = 0.04 + wobble(draw, 0.12);
      const size: Vec3 = [0.29, 0.08, 1.25];
      joiner.box([0, sag, 0.5], size, R.timber, tone, wobble(draw, 0.06));
      if (i % 3 === 0) {
        const out: Vec3 = [0, sag - 0.04, 0.9];
        joiner.bar([0, -0.85, -0.1], out, 0.13, R.timber, -0.05);
        const at: Vec3 = [0, sag + 0.48, 1.02];
        joiner.box(at, [0.09, 0.96, 0.09], R.timber, 0.04);
        const p = placeIn(frame, 0, sag + 0.92, 1.02);
        if (post !== undefined && draw() < 0.8) {
          site.joiner().bar(post, p, 0.09, R.timber, 0.07);
        }
        post = p;
      }
      if (i % 4 !== 1) continue;
      const line = [
        placeIn(frame, -0.3, sag + 0.05, 1.05),
        placeIn(frame, 0.3, sag + 0.05, 1.05),
      ];
      const how = { per: 200, drop: 1.1, bare: 0.15, wide: 0.24 };
      garland(site, line, this.#seed + 60 + i, how);
    }
  }

  /** What is left of the stair that wound up to it: some planks in the bark, with a gap in the middle. */
  #stair(high: number): void {
    const draw = this.#left;
    const side = this.#side;
    const { sheet, field } = this.#shell;
    const n = Math.round(high / 0.27);
    for (let i = 1; i < n; i++) {
      const a = this.#alive - side * -0.2 + side * -1 * (1 - i / n) * 1.6;
      const t = turnOf(a);
      const y = (i * high) / n;
      if (draw() < 0.3 || (i > n * 0.45 && i < n * 0.62)) continue;
      if (field(t, y) < 0.15) continue;
      const joiner = this.#site.joiner(sheet.frameAt(t, y, 0));
      const tone = 0.05 + wobble(draw, 0.1);
      const size: Vec3 = [0.42, 0.07, 0.95];
      joiner.box([0, 0, 0.34], size, R.timber, tone, wobble(draw, 0.2));
      const foot: Vec3 = [0, -0.42, -0.05];
      joiner.bar(foot, [0, -0.05, 0.6], 0.08, R.timber, -0.04);
    }
  }

  /** Their lantern still hangs on a bough. Nobody lights it. */
  #lantern(bough: readonly Vec3[]): void {
    const [x, y, z] = bough[Math.max(0, bough.length - 3)] as Vec3;
    const drop = Math.min(1.6, y * 0.3);
    const joiner = this.#site.joiner(frameAt(x, y - drop, z, 0.4));
    joiner.bar([0, 0.2, 0], [0, drop, 0], 0.03, R.dark, 0.1);
    joiner.box([0, 0.18, 0], [0.28, 0.06, 0.28], R.dark, 0.1);
    joiner.box([0, -0.18, 0], [0.24, 0.05, 0.24], R.dark, 0.08);
    for (const sx of SIDES) {
      for (const sz of SIDES) {
        const at: Vec3 = [sx * 0.09, 0, sz * 0.09];
        joiner.box(at, [0.025, 0.34, 0.025], R.dark, 0.12);
      }
    }
    joiner.box([0, -0.02, 0], [0.14, 0.3, 0.14], R.gold, -0.12);
  }

  /** The great bough that fell, with its forks, sinking into fern and flowers. */
  #log(): void {
    const site = this.#site;
    const seed = this.#seed;
    const size = this.#size;
    const { girth, rift } = this.#shell;
    const draw = this.#heirs;
    const a = rift + this.#side * 0.95;
    const way = outAt(a);
    const line = Array.from({ length: 11 }, (_, k): Vec3 => {
      const out = scale(way, girth * 1.75 + k * size * 0.4);
      return add(out, [
        0.25 * size * Math.sin(k * 0.6),
        girth * 0.2 + 0.07 * size * Math.sin(k * 0.8),
        0.28 * size * Math.cos(k * 0.5),
      ]);
    });
    const girthAt = (k: number): number =>
      girth * 0.3 * (1 - 0.5 * k) * (0.72 + 0.28 * smooth(0, 0.12, k));
    const log = { line, thick: girth * 0.3, moss: 0.55, girth: girthAt };
    this.#limb(log, true);
    this.#torn(line[0] as Vec3, a);
    for (const [k, off, long] of [
      [3, 0.9, 1.1],
      [5, -0.8, 1.3],
      [7, 0.7, 0.8],
    ] as const) {
      const side = outAt(a + off);
      const rise = off > 0 ? 1 : 0.55;
      const fork = Array.from({ length: 6 }, (_, i): Vec3 => {
        const out = along(line[k] as Vec3, side, (long * size * i) / 5);
        return add(out, [0, 0.16 * size * i * rise * (1 - i * 0.06), 0]);
      });
      this.#limb({ line: fork, thick: girth * 0.11, moss: 0.4 }, true);
    }
    garland(site, line, seed + 12, {
      per: 130,
      wide: girth * 0.34,
      drop: 0.3,
      bare: 0.36,
      row: R.moss,
    });
    const spots = line
      .flatMap(([x, , z]) =>
        [1, -1].map((e): Bedded => ({
          x: x + Math.cos(a) * e * girth * 0.5,
          z: z - Math.sin(a) * e * girth * 0.5,
          back: 0.3 + 0.6 * draw(),
        })),
      )
      .filter(() => draw() < 0.62);
    garden(site, spots, draw, 0.9);
  }

  /** Where the bough tore from the trunk it is long splinters too. */
  #torn(from: Vec3, a: number): void {
    const { girth } = this.#shell;
    const draw = this.#draw;
    const way = outAt(a);
    const carver = this.#site.carver();
    for (let k = 0; k < 40; k++) {
      const g = draw() * TAU;
      const d = girth * 0.2 * Math.sqrt(draw());
      const at = add(from, [
        Math.cos(a) * Math.cos(g) * d,
        Math.sin(g) * d,
        -Math.sin(a) * Math.cos(g) * d,
      ]);
      const long = (0.05 + 0.5 * draw() * (1 - d / girth)) * this.#size ** 0.6;
      const tone = -0.04 + wobble(draw, 0.12);
      const [inner, end] = [along(at, way, 0.5), along(at, way, -long)];
      carver.bar(inner, end, girth * 0.055, R.timber, tone);
    }
  }
}

/** Raises what is left of the ancient tree, and says how far before its middle one arrives. */
export const hollow = (site: Site, grown: Grown, draw: Draw): number =>
  new Hollow(site, grown, draw).build();
