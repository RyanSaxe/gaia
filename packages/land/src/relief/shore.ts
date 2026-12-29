// Paints what stands and floats at the water's edge, and the beach.

import {
  MARK,
  type Marks,
  R,
  Surface,
  beds,
  normalized,
  sphereOf,
} from "@gaia/forms";
import {
  TAU,
  type Vec3,
  drawsFrom,
  fbm,
  lerp,
  noise,
  oneOf,
  smooth,
} from "@gaia/numbers";
import type { Point, Reach } from "@gaia/plan";
import type { Standing } from "./bushes.ts";
import { type Brink, brinksOn, stepOn, tonguesOf } from "./falls.ts";
import { CHUNK } from "./laid.ts";
import type { Land } from "./land.ts";
import { type Draw, type Site, UP, boulder, tuft } from "./stones.ts";
import { type Pace, type Thing, paceAt } from "./waterside.ts";

/** Something that stands in still water: where, how high the water is and how wide it spreads. */
interface Afloat {
  readonly x: number;
  readonly z: number;
  readonly level: number;
  readonly wide: number;
}

/** A place in a round patch: how far out it is, 0 to 1, and the way to it. */
const inPatch = (draw: Draw): { readonly a: number; readonly o: number } => {
  const a = draw() * TAU;
  return { a, o: Math.sqrt(draw()) };
};

/** One stand of reeds rooted in shallow water: tall at its middle, thin at its edge, every blade bending its own way. */
function reeds(
  { canvas, land, fine }: Standing,
  draw: Draw,
  { x, z, level, wide }: Afloat,
): void {
  const { grass, solids, stains } = canvas.paint.bags;
  const lean = draw() * TAU;
  const tall = 0.9 + 0.7 * draw();
  const far = [1, 1.7, 3][fine] as number;
  for (let i = 0; i < (50 + 80 * wide) / far; i++) {
    const { a, o } = inPatch(draw);
    const px = x + Math.cos(a) * o * wide;
    const pz = z + Math.sin(a) * o * wide * 0.7;
    const deep = level - land.height(px, pz);
    if (deep < 0.02 || deep > 0.75) continue;
    const h = tall * lerp(1.05, 0.55, o) * (0.6 + 0.55 * draw());
    const bx = Math.cos(lean) * 0.12 + (draw() - 0.5) * 0.24;
    const bz = Math.sin(lean) * 0.12 + (draw() - 0.5) * 0.24;
    const tone =
      -0.05 + 0.16 * (noise(px * 1.4, pz * 1.4) - 0.5) + 0.05 * (draw() - 0.5);
    const broad = (0.014 + 0.011 * draw()) * far;
    const row = reedRow(draw);
    // A blade is two touches: a dark straight foot and a lighter tip that bends over. Down among the feet it is dark and close.
    grass.add({
      p: [px + bx * h * 0.25, level + h * 0.27, pz + bz * h * 0.25],
      n: normalized([0.1, 0.8, 0.5]),
      dir: [bx, 1, bz],
      w: h * 0.36,
      h: broad,
      mark: MARK.streak,
      row: R.leaf,
      tone: tone - 0.12,
      face: 0.95,
      seed: draw(),
      flex: 0.01,
    });
    const seed = draw();
    const hasMace = fine < 2 && draw() < 0.03 * far;
    // One that carries a mace stands straight, or its tip would bend away from under it.
    const [over, bend] = hasMace ? [0.72, 1] : [0.85, 2.6];
    grass.add({
      p: [px + bx * h * over, level + h * 0.72, pz + bz * h * over],
      n: normalized([0.1, 0.9, 0.3]),
      dir: [bx * bend, 1, bz * bend],
      w: h * 0.36,
      h: broad * 0.95,
      mark: MARK.streak,
      row,
      tone,
      face: 0.95,
      seed,
      flex: 0.05,
    });
    if (!hasMace) continue;
    solids.add({
      p: [px + bx * h, level + h, pz + bz * h],
      n: [0, 0.3, 1],
      dir: [bx, 1, bz],
      w: 0.075,
      h: 0.015,
      mark: MARK.dab,
      row: R.bark,
      tone: -0.2,
      face: 0.95,
      seed: draw(),
      flex: 0.05,
    });
  }
  // Their own dark standing in the water under them.
  for (let i = 0; i < 5 * wide; i++) {
    stains.add({
      p: [x + (draw() - 0.5) * wide, level + 0.012, z + (draw() - 0.5) * wide],
      n: UP,
      dir: [1, 0, draw() - 0.5],
      w: 0.35 + 0.4 * draw(),
      h: 0.22 + 0.15 * draw(),
      mark: MARK.dab,
      row: R.water,
      tone: -0.24,
      face: 0,
      lift: 0.006,
      seed: draw(),
    });
  }
}

function reedRow(draw: Draw): number {
  if (draw() < 0.05) return R.straw;
  return draw() < 0.6 ? R.lawn : R.leaf;
}

/** A lily pad: its place and how wide it is. */
type Pad = readonly [x: number, z: number, size: number];

/** A raft of lily pads: round leaves lying flat and close, big ones inside and small ones strayed, with a flower or two standing up from it. */
function pads(
  { canvas, land, fine }: Standing,
  draw: Draw,
  { x, z, level, wide }: Afloat,
  bloom: number,
): void {
  const { solids } = canvas.paint.bags;
  const n = Math.round(46 * wide * wide);
  const turn = draw() * TAU;
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const put: Pad[] = [];
  const hasRoom = (px: number, pz: number, size: number): boolean =>
    !put.some((q) => Math.hypot(q[0] - px, q[1] - pz) < (q[2] + size) * 0.72);
  /** Whether the water is deep enough, and no gap in the raft. */
  const isAfloat = (px: number, pz: number, o: number): boolean =>
    level - land.height(px, pz) >= 0.12 &&
    noise(px * 1.1 + 3, pz * 1.1) >= 0.3 + 0.2 * o;
  const flowers = (): void => {
    for (let i = 0; i < Math.min(5, 1.6 * wide); i++) {
      const [px, pz] = oneOf(put, draw);
      waterLily(canvas.paint.bags.bloom, draw, [px, level, pz], bloom);
    }
  };
  for (let i = 0; i < n * 3 && put.length < n; i++) {
    const a = draw() * TAU;
    const o = draw() ** 0.62;
    const u = Math.cos(a) * o * wide * 1.5;
    const v = Math.sin(a) * o * wide * 0.8;
    const px = x + u * c - v * s;
    const pz = z + u * s + v * c;
    const size = (0.1 + 0.09 * draw()) * lerp(1.15, 0.6, o);
    if (!isAfloat(px, pz, o) || !hasRoom(px, pz, size)) continue;
    put.push([px, pz, size]);
    const tone =
      0.02 + 0.14 * (noise(px * 0.8, pz * 0.8) - 0.5) + 0.05 * (draw() - 0.5);
    const dir: Vec3 = [draw() - 0.5, 0, draw() - 0.5];
    const leaf = { dir, mark: MARK.dab, face: 0, lift: 0, flex: 0.015 };
    if (fine === 0) {
      solids.add({
        ...leaf,
        p: [px, level + 0.008, pz],
        n: UP,
        w: size * 1.1,
        h: size * 0.98 * 1.35,
        row: R.water,
        tone: -0.2,
        seed: draw(),
      });
    }
    solids.add({
      ...leaf,
      p: [px - 0.012, level + 0.022, pz + 0.01],
      n: normalized([0.08 * (draw() - 0.5), 1, 0.08 * (draw() - 0.5)]),
      w: size,
      h: size * 1.32,
      row: draw() < 0.75 ? R.leaf : R.lawn,
      tone,
      seed: draw(),
    });
  }
  if (put.length > 0 && fine < 2) flowers();
}

function waterLily(
  marks: Marks,
  draw: Draw,
  [x, y, z]: Vec3,
  bloom: number,
): void {
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * TAU + draw() * 0.3;
    const isOuter = k % 2 === 1;
    const o = isOuter ? 0.045 : 0.028;
    marks.add({
      p: [
        x + Math.cos(a) * o,
        y + 0.07 + (isOuter ? 0 : 0.022),
        z + Math.sin(a) * o,
      ],
      n: normalized([Math.cos(a) * 0.5, 0.8, Math.sin(a) * 0.5]),
      dir: [Math.cos(a), 0.9, Math.sin(a)],
      w: 0.045,
      h: 0.022,
      mark: MARK.dab,
      row: bloom,
      tone: isOuter ? -0.03 : 0.05,
      face: 0.3,
      seed: draw(),
      flex: 0.015,
    });
  }
  marks.add({
    p: [x, y + 0.1, z],
    n: UP,
    dir: [1, 0, 0],
    w: 0.018,
    h: 0.016,
    mark: MARK.dab,
    row: R.gold,
    tone: 0,
    face: 0.8,
    seed: draw(),
    flex: 0.015,
  });
}

/** Duckweed: a soft green skin of tiny leaves, close in the middle and broken at its edge. */
function duckweed(
  { canvas, land, fine }: Standing,
  draw: Draw,
  { x, z, level, wide }: Afloat,
): void {
  const n = (150 * wide * wide) / ([1, 2.2, 5][fine] as number);
  const size = 0.07 * ([1, 1.5, 2.2][fine] as number);
  for (let i = 0; i < n; i++) {
    const { a, o } = inPatch(draw);
    const lump = noise(Math.cos(a) * 1.7 + x, Math.sin(a) * 1.7 + z);
    const far = o * wide * (0.65 + 0.7 * lump);
    const px = x + Math.cos(a) * far * 1.3;
    const pz = z + Math.sin(a) * far;
    if (level - land.height(px, pz) < 0.03) continue;
    const w = size * (0.7 + 0.7 * draw());
    canvas.paint.bags.solids.add({
      p: [px, level + 0.012, pz],
      n: UP,
      dir: [draw() - 0.5, 0, draw() - 0.5],
      w: w * 1.3,
      h: w * 1.1,
      mark: oneOf([MARK.dots, MARK.dots, MARK.clump, MARK.blot3], draw),
      row: R.moss,
      tone:
        0.02 + 0.12 * (noise(px * 1.3, pz * 1.3) - 0.5) + 0.03 * (draw() - 0.5),
      face: 0,
      lift: 0,
      seed: draw(),
      flex: 0.015,
    });
  }
}

/** A worn stone on the ground, or on a floor of water at height `floor`. A great one is the garden's own stone, a middling one a broken block, and a small one a smooth pebble. */
function stone(
  site: Standing,
  draw: Draw,
  x: number,
  z: number,
  size: number,
  floor: number,
): void {
  const { canvas, land, fine } = site;
  // A small stone is less than a speck across a valley.
  if (fine > 1 && size < 0.42) return;
  const height = (a: number, b: number): number =>
    Math.max(land.height(a, b), floor);
  if (size > 0.45 && fine === 0) {
    beds.rock(canvas, draw, { height, tone: land.tone }, { x, z, size });
    return;
  }
  if (size > 0.24) {
    // On the turf it is mossy with grass about it, and in the water bare.
    const isDry = land.height(x, z) > floor + 0.1;
    const at = { x, z, size, tone: -0.1, row: R.stone };
    boulder(site, draw, isDry ? at : { ...at, floor: floor - 0.15 * size });
    return;
  }
  const ball = sphereOf(
    1,
    [12, 9, 6][fine] as number,
    [8, 6, 4][fine] as number,
  );
  const k = draw() * 99;
  const pebble = ball.scaled(size * (1.1 + 0.5 * draw()), size * 0.7, size);
  const points = Array.from({ length: pebble.count }, (_, i): Vec3 => {
    const [px, py, pz] = pebble.place(i);
    const e = 1 + 0.35 * (noise(px / size + k, pz / size + py * 3) - 0.5);
    return [px * e, py * e, pz * e];
  });
  const lying = Surface.of(points, pebble.index)
    .turnedY(draw() * TAU)
    .shifted(x, height(x, z) + size * 0.12, z)
    .relit();
  canvas.paint.built.add(lying, R.stone, -0.12 - 0.08 * draw());
}

/** One pace of a brook's edge: turf that hangs over the water, with tussocks of sedge, and on the inside of a bend a shelf of pebbles. */
class Bank {
  readonly #site: Standing;
  readonly #draw: Draw;
  readonly #p: Reach;
  /** The ways from the water to the bank and along it. */
  readonly #out: Point;
  readonly #along: Point;
  /** Meters from the middle of the brook to where its water really ends here. */
  readonly #edge: number;

  constructor(site: Standing, draw: Draw, { p, out, along }: Pace) {
    this.#site = site;
    this.#draw = draw;
    this.#p = p;
    this.#out = out;
    this.#along = along;
    let d = p.half;
    for (let t = 0; t < 4; t++) {
      d -= 0.8 * site.land.brook(p.x + out[0] * d, p.z + out[1] * d);
    }
    this.#edge = Math.max(0.1, d);
  }

  /** A place `u` meters along the bank and `v` from the middle of the brook. */
  #at(u: number, v: number): Point {
    return [
      this.#p.x + this.#along[0] * u + this.#out[0] * v,
      this.#p.z + this.#along[1] * u + this.#out[1] * v,
    ];
  }

  #many(n: number): number {
    const m = n / ([1, 2.5, 14][this.#site.fine] as number);
    return Math.trunc(m) + (this.#draw() < m % 1 ? 1 : 0);
  }

  paint(): void {
    const { land } = this.#site;
    const [x, z] = [
      this.#p.x + this.#out[0] * this.#edge,
      this.#p.z + this.#out[1] * this.#edge,
    ];
    const gravel = land.gravel(x, z);
    const isLost = Math.abs(this.#edge - this.#p.half) > 1.6;
    if (isLost || land.worn(x, z) > 0.2) return;
    if (gravel > 0.35) this.#pebbles(gravel);
    else this.#turf(x, z);
  }

  #pebbles(gravel: number): void {
    const { land, canvas } = this.#site;
    const draw = this.#draw;
    for (let k = this.#many(26 * gravel); k > 0; k--) {
      const u = (draw() - 0.5) * 0.9;
      const [x, z] = this.#at(u, this.#edge + lerp(-0.7, 0.75, draw()));
      const w = 0.025 + 0.06 * draw() * draw();
      canvas.paint.bags.solids.add({
        p: [x, land.height(x, z) + 0.012, z],
        n: UP,
        dir: [draw() - 0.5, 0, draw() - 0.5],
        w,
        h: w * (0.55 + 0.35 * draw()),
        mark: MARK.dab,
        row: oneOf([R.stone, R.lichen, R.stone, R.soil], draw),
        tone: -0.12 + 0.2 * draw(),
        face: 0,
        lift: 0.01,
        seed: draw(),
      });
    }
  }

  /** Long blades that root on the lip and bow down to the water, side by side as rain has laid them, in companies of unlike length. */
  #turf(x0: number, z0: number): void {
    const { land } = this.#site;
    const draw = this.#draw;
    const p = this.#p;
    const [ox, oz] = [-this.#out[0], -this.#out[1]];
    const [ax, az] = this.#along;
    const company = noise(x0 / 1.7 + 3, z0 / 1.7 + 11);
    const long = 0.14 + 0.36 * company;
    const laid = 1.1 * (noise(x0 / 2.3 + 40, z0 / 2.3) - 0.5);
    for (let k = this.#many(36 + 30 * company); k > 0; k--) {
      const u = (draw() - 0.5) * 0.95;
      const q = draw();
      const [x, z] = this.#at(u, this.#edge - 0.04 + 0.42 * q * q);
      const h = long * (0.6 + 0.7 * draw());
      const lean = lerp(1.15, 0.35, q) + 0.3 * (draw() - 0.5);
      const side = laid + 0.45 * (draw() - 0.5);
      this.#blade(
        [x, Math.max(p.level + 0.03, land.height(x, z)), z],
        normalized([
          ox * lean + ax * side,
          lerp(0.35, 1, q),
          oz * lean + az * side,
        ]),
        h,
        land.tone(x, z) - 0.07 * (1 - q) + 0.1 * (draw() - 0.45),
        draw() < 0.85 ? R.lawn : R.moss,
      );
    }
    if (draw() < 0.12 + 0.16 * company) this.#tussock();
    else if (draw() < 0.1) {
      boulder(this.#site, draw, {
        x: x0 + ox * 0.1,
        z: z0 + oz * 0.1,
        size: 0.16 + 0.24 * draw() * draw(),
        tone: -0.08,
        row: R.stone,
        floor: p.level - 0.1,
      });
    }
  }

  /** A tussock of sedge now and then stands right in the edge and breaks its line. */
  #tussock(): void {
    const { land } = this.#site;
    const draw = this.#draw;
    const u = (draw() - 0.5) * 0.8;
    const [x, z] = this.#at(u, this.#edge - 0.2 * draw());
    const tall = 0.3 + 0.3 * draw();
    const y = Math.max(this.#p.level - 0.03, land.height(x, z));
    for (let k = this.#many(70); k > 0; k--) {
      const { a, o } = inPatch(draw);
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const spread = 0.1 + 0.55 * o;
      this.#blade(
        [x + c * o * 0.12, y, z + s * o * 0.12],
        normalized([
          c * spread + 0.2 * -this.#out[0],
          1,
          s * spread + 0.2 * -this.#out[1],
        ]),
        tall * (0.7 + 0.5 * draw()) * (1.1 - 0.35 * o),
        -0.1 + 0.15 * draw() + 0.05 * o,
        draw() < 0.7 ? R.lawn : R.leaf,
      );
    }
  }

  #blade(
    [x, y, z]: Vec3,
    dir: Vec3,
    h: number,
    tone: number,
    row: number,
  ): void {
    const draw = this.#draw;
    const { canvas, fine } = this.#site;
    canvas.paint.bags.grass.add({
      p: [
        x + dir[0] * h * 0.42,
        y + Math.max(0.02, dir[1] * h * 0.42),
        z + dir[2] * h * 0.42,
      ],
      n: UP,
      dir,
      w: h * 0.5,
      h: (0.02 + 0.016 * draw()) * ([1, 1.8, 4.4][fine] as number),
      mark: MARK.streak,
      row,
      tone,
      face: 0.85,
      seed: draw(),
      flex: 0.015,
    });
  }
}

/** Paints one thing at the water's edge. */
export function thingOn(
  site: Standing,
  { x, z, kind, seed, own }: Thing,
): void {
  const { land } = site;
  const draw = drawsFrom(seed);
  const [level, wide, bloom] = own;
  switch (kind) {
    case "reeds":
      return reeds(site, draw, { x, z, level, wide });
    case "pads":
      return pads(site, draw, { x, z, level, wide }, bloom);
    case "duckweed":
      return duckweed(site, draw, { x, z, level, wide });
    case "stones":
      stone(site, draw, x, z, wide, level - 0.06);
      if (draw() >= 0.6) return undefined;
      return stone(
        site,
        draw,
        x + wide * 1.6,
        z + 0.2,
        wide * 0.5,
        level - 0.08,
      );
    case "stone":
      return stone(site, draw, x, z, wide, level);
    case "rock":
      return boulder(site, draw, {
        x,
        z,
        size: wide,
        tone: -0.12,
        row: R.stone,
        floor: land.height(x, z) - wide * 0.12,
      });
    case "step": {
      const [id, i] = own;
      const brinks = brinksOn(land.brooks[id] as readonly Reach[]);
      const f = brinks.find((brink) => brink.i === i) as Brink;
      return stepOn(site, f, tonguesOf(f));
    }
    case "bank": {
      const [id, i, side] = own;
      const brook = land.brooks[id] as readonly Reach[];
      return new Bank(site, draw, paceAt(brook, i, side)).paint();
    }
  }
}

/** The beach in one square, on a grid of its own. */
class Beach {
  readonly #site: Site;
  readonly #x0: number;
  readonly #z0: number;
  readonly #n: number;
  readonly #cell: number;
  /** How much of each point is sand, 0 to 1. */
  readonly #sand: number[] = [];

  constructor(site: Site, i: number, j: number) {
    this.#site = site;
    this.#x0 = i * CHUNK;
    this.#z0 = j * CHUNK;
    this.#cell = [0.75, 1.5, 1.5, 3][site.fine] as number;
    this.#n = CHUNK / this.#cell;
  }

  #height(x: number, z: number): number {
    const { land, fine } = this.#site;
    if (fine > 0) return land.rough(x, z);
    // The last row still belongs to this square.
    const most = CHUNK - 1e-6;
    return land.height(
      Math.min(x, this.#x0 + most),
      Math.min(z, this.#z0 + most),
    );
  }

  /** The four corners of a cell, by their numbers. */
  #corners(a: number, b: number): readonly [number, number, number, number] {
    const wide = this.#n + 1;
    const k = b * wide + a;
    return [k, k + 1, k + wide, k + wide + 1];
  }

  /** Pale sand laid over the earth, damp and darker along the water, with a line where the last tide stood. Says whether there is any. */
  lay(): boolean {
    const { land, canvas } = this.#site;
    const wide = this.#n + 1;
    const positions: number[] = [];
    const tone: number[] = [];
    for (let k = 0; k < wide * wide; k++) {
      const x = this.#x0 + (k % wide) * this.#cell;
      const z = this.#z0 + Math.floor(k / wide) * this.#cell;
      const sand = land.sand(x, z);
      const d = land.wild.toSea(x, z);
      this.#sand.push(sand);
      // It lies a few fingers deep and runs out under the turf. Where the beach runs against a cliff it ends under the rock.
      const y =
        this.#height(x, z) -
        0.06 +
        0.1 * sand -
        4 * smooth(0.1, 0.6, land.face(x, z));
      positions.push(x, y, z);
      tone.push(
        0.02 -
          0.17 * smooth(2.6, 0.3, d) +
          0.05 * (fbm(x / 9, z / 7, 2) - 0.5) -
          0.04 *
            smooth(3.4, 3, Math.abs(d - 3.2 + 1.5 * noise(x / 6, z / 6)) * 9),
      );
    }
    const index: number[] = [];
    this.#eachCell((_, corners) => {
      const [p, q, r, s] = corners;
      if (Math.max(...corners.map((k) => this.#sandAt(k))) > 0.02) {
        index.push(p, r, q, q, r, s);
      }
    });
    if (index.length === 0) return false;
    canvas.paint.washes.push({
      mesh: { positions, normals: tone.flatMap(() => UP), index },
      row: R.ochre,
      patch: 3,
      rough: 0.03,
      shift: -0.1,
      tone,
      cast: false,
    });
    return true;
  }

  #sandAt(k: number): number {
    return this.#sand[k] as number;
  }

  #eachCell(
    visit: (
      at: Point,
      corners: readonly [number, number, number, number],
    ) => void,
  ): void {
    for (let b = 0; b < this.#n; b++) {
      for (let a = 0; a < this.#n; a++) {
        visit([a, b], this.#corners(a, b));
      }
    }
  }

  /** The sheet of sand meets the turf along the mesh, in steps. Turf breaks over that line in ragged tongues, with grass leaning out over the sand. */
  fray(draw: Draw): void {
    const cell = this.#cell;
    const edge = 0.6;
    this.#eachCell(([a, b], corners) => {
      const four = corners.map((k) => this.#sandAt(k)) as [
        number,
        number,
        number,
        number,
      ];
      if (Math.min(...four) > edge || Math.max(...four) < edge) return;
      const x0 = this.#x0 + a * cell;
      const z0 = this.#z0 + b * cell;
      if (this.#site.land.wild.toSea(x0, z0) < 2) return;
      const gx = four[1] + four[3] - four[0] - four[2];
      const gz = four[2] + four[3] - four[0] - four[1];
      const l = Math.hypot(gx, gz) || 1;
      const out: Point = [gx / l, gz / l];
      const off =
        ((edge - (four[0] + four[1] + four[2] + four[3]) / 4) * 2 * cell) / l;
      this.#frayAt(
        draw,
        this.#x0 + (a + 0.5) * cell + out[0] * off,
        this.#z0 + (b + 0.5) * cell + out[1] * off,
        out,
      );
    });
  }

  #frayAt(draw: Draw, x1: number, z1: number, [ox, oz]: Point): void {
    const { land, canvas, fine } = this.#site;
    const { stains, grass } = canvas.paint.bags;
    const thick = smooth(0.25, 0.6, noise(x1 / 1.9 + 3, z1 / 1.9));
    const at = (u: number, v: number): Point => [
      x1 + ox * u - oz * v,
      z1 + oz * u + ox * v,
    ];
    const across = (): number => (draw() - 0.5) * 1.3 * this.#cell;
    const row = (): number => (draw() < 0.85 ? R.lawn : R.moss);
    for (let m = 3; m > 0; m--) {
      const u = (draw() - 0.62) * 0.7 * (0.5 + thick);
      const [x, z] = at(u, across());
      const w = 0.2 + 0.3 * draw();
      stains.add({
        p: [x, this.#height(x, z) + 0.05, z],
        n: UP,
        dir: normalized([ox + draw() - 0.5, 0, oz + draw() - 0.5]),
        w,
        h: w * (0.45 + 0.3 * draw()),
        mark: oneOf([MARK.ragged, MARK.clump, MARK.ragged], draw),
        row: row(),
        tone: land.tone(x, z) + 0.05 * (draw() - 0.5),
        face: 0,
        lift: 0.03,
        seed: draw(),
      });
    }
    const many = Math.round((fine === 0 ? 7 : 3) * (0.35 + thick));
    for (let m = many; m > 0; m--) {
      const u = 0.35 * draw() - 0.25;
      const [x, z] = at(u, across());
      const h = (0.12 + 0.26 * draw()) * (0.6 + 0.8 * thick);
      const d = normalized([
        0.55 * ox + (draw() - 0.5) * 0.8,
        1,
        0.55 * oz + (draw() - 0.5) * 0.8,
      ]);
      grass.add({
        p: [
          x + d[0] * h * 0.45,
          this.#height(x, z) + h * 0.42,
          z + d[2] * h * 0.45,
        ],
        n: UP,
        dir: d,
        w: h * 0.6,
        h: (0.02 + 0.016 * draw()) * (1 + 0.8 * fine),
        mark: MARK.streak,
        row: row(),
        tone: land.tone(x, z) + 0.08 * (draw() - 0.5),
        face: 0.7,
        seed: draw(),
        flex: 0.02,
      });
    }
  }

  #anywhere(draw: Draw): Point {
    return [this.#x0 + draw() * CHUNK, this.#z0 + draw() * CHUNK];
  }

  /** Dune grass stands in clumps where the turf gives out, thick behind and thin before, so sand and field have no line between them. */
  dunes(draw: Draw): void {
    const { land, canvas, fine } = this.#site;
    for (let k = 0; k < 900; k++) {
      const [x, z] = this.#anywhere(draw);
      const many = draw();
      const tall = 0.35 + 0.4 * draw();
      const sand = land.sand(x, z);
      if (sand < 0.02 || draw() > 1.15 - sand) continue;
      if (land.wild.toSea(x, z) < 3 || land.damp(x, z) > 0.4) continue;
      const n =
        (9 + 26 * many * (1 - 0.6 * sand)) / ([1, 2, 6][fine] as number);
      for (let q = 0; q < n; q++) {
        const { a, o } = inPatch(draw);
        const far = o * (0.16 + 0.35 * many);
        tuft(
          canvas.paint,
          draw,
          land,
          x + Math.cos(a) * far,
          z + Math.sin(a) * far,
          tall * (0.6 + 0.6 * draw()),
          fine,
        );
      }
    }
  }

  /** Shells and small stones, most of them where the last tide stood. */
  shells(draw: Draw): void {
    const { land, canvas } = this.#site;
    for (let k = 0; k < 1700; k++) {
      const [x, z] = this.#anywhere(draw);
      const d = land.wild.toSea(x, z);
      if (d < 0.2 || land.sand(x, z) < 0.9) continue;
      const line = Math.abs(d - 3.2 + 1.5 * noise(x / 6, z / 6));
      const share =
        (line < 0.35 ? 1 : 0.12) * smooth(0.35, 0.6, noise(x / 3, z / 3 + 9));
      if (draw() > share) continue;
      const w = 0.02 + 0.045 * draw() * draw();
      canvas.paint.bags.solids.add({
        p: [x, land.height(x, z) + 0.05, z],
        n: UP,
        dir: [draw() - 0.5, 0, draw() - 0.5],
        w,
        h: w * (0.6 + 0.3 * draw()),
        mark: MARK.dab,
        row: oneOf([R.stone, R.daisy, R.clay, R.stone], draw),
        tone: -0.1 + 0.1 * draw(),
        face: 0,
        lift: 0.01,
        seed: draw(),
      });
    }
  }
}

/** Whether the sea comes anywhere near a square. */
function isCoastal({ wild }: Land, i: number, j: number): boolean {
  if (wild.seaward === undefined) return false;
  const d = wild.toSea((i + 0.5) * CHUNK, (j + 0.5) * CHUNK);
  return Math.abs(d) <= CHUNK * 1.15;
}

export function beachOn(site: Site, i: number, j: number): void {
  const { land, fine } = site;
  if (!isCoastal(land, i, j)) return;
  const beach = new Beach(site, i, j);
  if (!beach.lay()) return;
  const draw = drawsFrom(Math.trunc(i * 977 + j * 131 + land.plan.seed));
  if (fine < 2) beach.fray(draw);
  if (fine < 3) beach.dunes(draw);
  if (fine < 2) beach.shells(draw);
}
