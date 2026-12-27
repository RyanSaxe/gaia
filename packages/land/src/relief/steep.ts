// What stands on steep ground: the cliffs of a square, the bushes and the long grass
// of their gullies, the stones that have come down before them, and thickets and
// small trees along the hillside that ends the walk.

import { R, blades } from "@gaia/forms";
import { clamp, drawsFrom, lerp, noise, smooth } from "@gaia/numbers";
import type { Landform, Point as Place } from "@gaia/plan";
import { type Standing, bramble, sapling } from "./bushes.ts";
import { isGreen } from "./dress.ts";
import { CHUNK } from "./laid.ts";
import type { Land } from "./land.ts";
import { type Corner, type StoneKind, type Triangle, rockOn } from "./rock.ts";
import { CELL, SIDE } from "./squares.ts";
import { type Site, boulder } from "./stones.ts";
import { CRAG, MARGIN, WIDE, type Wall, between, wallOf } from "./wall.ts";

/** The rock of each landform. */
const STONE: Readonly<Record<Landform, StoneKind>> = {
  "rolling-downs": {
    tone: -0.07,
    bed: 0.8,
    size: 0.95,
    sharp: 0.44,
    green: 0.8,
  },
  "sunk-dell": { tone: -0.09, bed: 0.85, size: 0.95, sharp: 0.52, green: 1 },
  "stepped-terraces": {
    tone: -0.09,
    bed: 0.75,
    size: 0.95,
    sharp: 0.56,
    green: 0.9,
  },
  "long-ridge": { tone: -0.09, bed: 1.1, size: 1.2, sharp: 0.65, green: 0.8 },
  "stone-tor": {
    tone: -0.09,
    bed: 1.25,
    size: 1.15,
    sharp: 0.72,
    green: 0.75,
  },
  "river-flats": { tone: -0.09, bed: 0.75, size: 0.85, sharp: 0.5, green: 0.9 },
};
/** That of the coast, which goes so many meters inland. */
const COAST: StoneKind = {
  tone: -0.11,
  bed: 1.5,
  size: 1.5,
  sharp: 0.78,
  green: 0.7,
};
const COAST_TO = 75;

/** Draws that belong to a cell of the world, so squares may come in any order. */
const drawsAt = (u: number, v: number, salt: number): (() => number) =>
  drawsFrom((u * 73856093) ^ (v * 19349663) ^ salt);

/** Which stone each point of a wall is made of, found once for each, so two squares agree along their border. */
function kindsOf(
  land: Land,
  { x0, z0 }: Wall,
): (a: number, b: number) => StoneKind {
  const kinds = new Map<number, StoneKind>();
  const find = (p: number, q: number): StoneKind => {
    const x = x0 + p * CELL;
    const z = z0 + q * CELL;
    if (land.wild.toSea(x, z) < COAST_TO) return COAST;
    const region = land.plan.regions[land.regions(x, z).a];
    return STONE[region?.chosen.landform as Landform];
  };
  return (a, b) => {
    const p = Math.round(a);
    const q = Math.round(b);
    const k = q * WIDE + p;
    const had = kinds.get(k);
    if (had !== undefined) return had;
    const kind = find(p, q);
    kinds.set(k, kind);
    return kind;
  };
}

/** The triangles of the ground that hold any rock, and some past the border, by which it is shaped. */
function trianglesOf({ rock, h }: Wall, by: number): Triangle[] {
  const out: Triangle[] = [];
  const from = MARGIN;
  const to = SIDE + MARGIN;
  const isIn = (p: number): boolean => p >= from && p < to;
  const hasRock = (p: number, q: number): boolean => {
    for (let v = q; v <= q + by; v++) {
      for (let u = p; u <= p + by; u++) {
        if ((rock[v * WIDE + u] as number) > 0) return true;
      }
    }
    return false;
  };
  const at = (u: number, v: number): Corner => [
    u,
    h[v * WIDE + u] as number,
    v,
  ];
  for (let q = from - 4; q < to + 4; q += by) {
    for (let p = from - 4; p < to + 4; p += by) {
      if (!hasRock(p, q)) continue;
      const isOwn = isIn(p) && isIn(q);
      const [a, b] = [at(p, q), at(p + by, q)];
      const [c, d] = [at(p, q + by), at(p + by, q + by)];
      out.push([isOwn, a, c, b], [isOwn, b, c, d]);
    }
  }
  return out;
}

/** Paints all of a square that is steep. */
export function steepOn(site: Site, i: number, j: number): void {
  const { land, fine } = site;
  const wall = wallOf(land, i, j);
  if (fine !== 3) hillsideOn({ ...site, fine }, i, j);
  if (wall === undefined) return;
  const kindAt = kindsOf(land, wall);
  const { x0, z0, crag } = wall;
  const isRock = rockOn(site, {
    scale: CELL,
    isLand: true,
    long: [0.95, 1.5, 2.4, 3][fine] as number,
    seed: (i * 73856093) ^ (j * 19349663),
    // Across a valley every other point of the mesh is enough.
    triangles: trianglesOf(wall, fine > 1 ? 2 : 1),
    faceAt: (u, _, v) => {
      const read = (of: Float32Array): number => between(of, u, v);
      const ox = read(wall.sin);
      const oz = read(wall.cos);
      const l = Math.hypot(ox, oz) || 1;
      const nearest =
        Math.min(WIDE - 2, Math.floor(v)) * WIDE +
        Math.min(WIDE - 2, Math.floor(u));
      const x = x0 + u * CELL;
      const z = z0 + v * CELL;
      return {
        x,
        z,
        lo: read(wall.foot),
        hi: read(wall.lip),
        kind: kindAt(u, v),
        ox: ox / l,
        oz: oz / l,
        rock: read(wall.rock),
        turf: read(wall.turf),
        isCrag: (crag[nearest] as number) < CRAG,
        calm: land.calm(x, z),
      };
    },
  });
  if (isRock && fine < 2) screeOn(site, wall, kindAt, i, j);
  if (fine !== 3) gulliesOn({ ...site, fine }, wall, i, j);
}

/** Visits every point of a square itself, with its place and its number among the points of the world. */
function eachPoint(
  { x0, z0 }: Wall,
  i: number,
  j: number,
  visit: (k: number, at: Place, world: readonly [u: number, v: number]) => void,
): void {
  for (let q = MARGIN; q < SIDE + MARGIN; q++) {
    for (let p = MARGIN; p < SIDE + MARGIN; p++) {
      visit(
        q * WIDE + p,
        [x0 + p * CELL, z0 + q * CELL],
        [p + i * SIDE, q + j * SIDE],
      );
    }
  }
}

/** Stones that have come down lie before a cliff, large ones near it and small ones farther out, in companies with open turf between them. */
function screeOn(
  site: Site,
  wall: Wall,
  kindAt: (a: number, b: number) => StoneKind,
  i: number,
  j: number,
): void {
  const { land, fine } = site;
  const { sin, cos, foot, lip, h } = wall;
  eachPoint(wall, i, j, (k, [x, z], [u, v]) => {
    const y = h[k] as number;
    const s = sin[k] as number;
    const c = cos[k] as number;
    if ((lip[k] as number) - y < 2.2 || y - (foot[k] as number) > 1.1) return;
    if (s === 0 && c === 0) return;
    const draw = drawsAt(u, v, 5);
    const fallen = smooth(0.05, 0.4, land.wild.gap(x, z));
    const lies =
      0.13 * smooth(0.4, 0.7, noise(x / 3.4 + 9, z / 3.4)) +
      0.5 * fallen * smooth(0.6, 0.78, noise(x / 5.2 + 31, z / 5.2));
    if (draw() >= lies) return;
    const { size: block } = kindAt(k % WIDE, Math.floor(k / WIDE));
    for (let m = 1 + Math.trunc(draw() * 3); m > 0; m--) {
      const away = lerp(3.4, 7, fallen) * draw() ** lerp(2, 1.2, fallen);
      const size =
        (0.12 + 0.5 * draw() * draw()) *
        (0.8 + 0.4 * block) *
        lerp(1.15, 0.5, away / 7);
      const a = 0.7 + size + away;
      const b = (draw() - 0.5) * 2.4;
      const sx = x + s * a + c * b;
      const sz = z + c * a - s * b;
      if (!isGreen(land, sx, sz)) continue;
      const coarser = Math.min(3, fine + (size < 0.35 ? 2 : 1));
      boulder({ ...site, fine: coarser as Site["fine"] }, draw, {
        x: sx,
        z: sz,
        size,
        tone: -0.1,
        row: R.stone,
      });
    }
  });
}

/** Bushes hold the steep turf of a gully, in companies, larger toward its foot, and long grass that nobody mows hangs down it in swathes. */
function gulliesOn(site: Standing, wall: Wall, i: number, j: number): void {
  const { canvas, land, fine } = site;
  const { rock, foot, lip, h } = wall;
  const read = (k: number): number => h[k] as number;
  eachPoint(wall, i, j, (k, [x, z], [u, v]) => {
    const steep =
      Math.hypot(read(k + 1) - read(k - 1), read(k + WIDE) - read(k - WIDE)) /
      (2 * CELL);
    if (steep < 0.55 || (rock[k] as number) > 0.5) return;
    if (land.wild.gap(x, z) < 0.08) return;
    const draw = drawsAt(u, v, 41);
    const near = (far: number): number => (draw() - 0.5) * far * CELL;
    const tall = 0.5 + 0.9 * noise(x / 2.6, z / 2.6);
    const swathes = [1.5, 0.9, 0.3][fine] as number;
    for (
      let m = Math.round(swathes * (0.5 + tall) + draw() - 0.5);
      m > 0;
      m--
    ) {
      const bx = x + near(1.3);
      const bz = z + near(1.3);
      blades(canvas, draw, [bx, land.height(bx, bz), bz], {
        sprigs: 4,
        wide: 0.3,
        tall: (0.24 + 0.34 * draw()) * tall * (1 + 0.4 * fine),
        dry: 0.2,
      });
    }
    const y = read(k);
    const high = clamp(
      (y - (foot[k] as number)) /
        Math.max(1, (lip[k] as number) - (foot[k] as number)),
    );
    const company = noise((x + 0.6 * y) / 6 + 5, (z - 0.8 * y) / 6);
    if (draw() > lerp(0.4, 0.16, high) * smooth(0.58, 0.74, company)) return;
    const wide = lerp(1.5, 0.9, high) * (0.4 + 0.9 * draw());
    const bx = x + near(1);
    const bz = z + near(1);
    bramble(site, draw, {
      at: [bx, land.height(bx, bz) - 0.15, bz],
      wide,
      high: wide * (0.6 + 0.4 * draw()),
      lies: true,
    });
  });
}

/** Meters between places where something may grow on the hillside that ends the walk. */
const STEP = 1.5;

/** What grows on the hillside that ends the walk: thickets of every size along its foot and in its hollows, small trees among them and on its brow, long grass before it, and stones that lie about the ends of its crags. The turf between is left open. */
function hillsideOn(site: Standing, i: number, j: number): void {
  const { land } = site;
  const n = CHUNK / STEP;
  const thirds = [0, 0.5, 1];
  const isNear = thirds.some((u) =>
    thirds.some(
      (v) => land.wild.slope((i + u) * CHUNK, (j + v) * CHUNK) !== undefined,
    ),
  );
  if (!isNear) return;
  for (let q = 0; q < n; q++) {
    for (let p = 0; p < n; p++) {
      const draw = drawsAt(p + i * n, q + j * n, 911);
      const x = i * CHUNK + (p + draw()) * STEP;
      const z = j * CHUNK + (q + draw()) * STEP;
      const up = land.wild.slope(x, z);
      if (up === undefined || up < -16 || up > 12) continue;
      if (land.worn(x, z) > 0.15 || land.damp(x, z) > 0.9) continue;
      hillsideAt(site, draw, x, z, up);
    }
  }
}

/** How thick bushes stand at a place on the hillside, `up` meters above its line. */
function thicketAt(
  { wild }: Land,
  x: number,
  z: number,
  up: number,
  reach: number,
): number {
  const company = noise(x / 13 + 5, z / 13);
  const hollow = wild.hollow(x, z);
  const foot = smooth(-8, -4, up) * smooth(1.5, -1.5, up);
  return Math.max(
    foot *
      Math.max(
        smooth(0.56, 0.72, company),
        0.9 *
          smooth(0.3, 0.7, hollow) *
          smooth(0.38, 0.6, noise(x / 8 + 21, z / 8)),
        0.8 *
          smooth(0.25, 0.6, reach) *
          smooth(0.5, 0.68, noise(x / 6 + 40, z / 6)),
      ),
    // Where it is thickest it climbs up a hollow, and nowhere else does a bush stand on the open slope.
    smooth(0.3, 0.7, hollow) *
      smooth(-4, -1, up) *
      smooth(5, 1, up) *
      smooth(0.6, 0.74, company),
  );
}

function hillsideAt(
  site: Standing,
  draw: () => number,
  x: number,
  z: number,
  up: number,
): void {
  const { canvas, land, fine } = site;
  const reach = land.wild.crag(x, z);
  const y = land.height(x, z);
  const thick = thicketAt(land, x, z, up, reach);
  // A few leaves alone on open turf would be a dot on it, so a thicket begins at some size, and up on the slope only its thickest part shows.
  const high = smooth(-3, 0, up);
  if (thick > lerp(0.35, 0.72, high) && draw() < 0.7 * thick) {
    const wide = lerp(0.35, 0.95, high) + 2.1 * thick * draw() ** 1.6;
    bramble(site, draw, {
      at: [x, y - 0.15, z],
      wide,
      high: wide * (0.65 + 0.45 * draw()),
      lies: true,
    });
  }
  const brow =
    smooth(-2, 1, up) *
    smooth(11, 7, up) *
    smooth(0.56, 0.68, noise(x / 19 + 70, z / 19));
  // No tree stands on a crag.
  const isBare = reach > 0.1 && Math.abs(up) < 4;
  if (!isBare && draw() < 0.07 * thick * thick + 0.07 * brow) {
    const tall = lerp(2.6, 6, draw()) * (1 + 0.4 * brow);
    sapling(site, draw, [x, y - 0.1, z], tall);
  }
  const long = [0.75, 0.45, 0.12][fine] as number;
  if (up < -2 && draw() < long) {
    blades(canvas, draw, [x, y, z], {
      sprigs: 4,
      wide: 0.34,
      tall:
        (0.16 + 0.3 * draw()) *
        (0.5 + noise(x / 3.1, z / 3.1)) *
        (1 + 0.4 * fine),
      dry: 0.12,
    });
  }
  if (up > -11 && up < -2.5) stoneBeside(site, draw, x, z, reach);
}

/** Stones lie about a crag, the larger ones against its ends. */
function stoneBeside(
  site: Standing,
  draw: () => number,
  x: number,
  z: number,
  reach: number,
): void {
  const end = smooth(-0.35, -0.02, reach) * smooth(0.5, 0.2, reach);
  if (draw() >= 0.05 * smooth(0.05, 0.4, reach) + 0.09 * end) return;
  boulder(site, draw, {
    x,
    z,
    size: 0.16 + (0.7 + 0.7 * end) * draw() ** 2,
    tone: -0.1,
    row: R.stone,
  });
}
