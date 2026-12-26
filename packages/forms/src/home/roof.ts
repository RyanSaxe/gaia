// One sheet of a roof, laid in thatch, tile, slate, shingles, turf or pantiles, with
// what grows on it.

import { type Vec3, add, clamp, cross, fbm, smooth, sub } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import type { Mesh } from "../mesh.ts";
import { R } from "../paint/light.ts";
import type { Wash } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { scatter } from "../scatter.ts";
import { type Surface, gridOf } from "../surface.ts";
import { climbOver } from "./climbing.ts";
import { courses, mossed } from "./courses.ts";
import { edges } from "./eaves.ts";
import { type Clipped, type Values, clipped } from "./fields.ts";
import type { Roofing } from "./roofing.ts";
import { RoofSheet, type SheetAsked } from "./roofsheet.ts";
import { straw } from "./straw.ts";
import { sward } from "./sward.ts";

/** The colors of a sheet: a value at each place, and either a second ramp or the shares of four. */
type Colors = Pick<Wash, "row" | "rows"> & {
  readonly tone: Float32Array;
  /** The second ramp, and how much of it there is. */
  readonly second: number;
  readonly mix: Float32Array;
  readonly share?: Float32Array;
};

/** The colors of every place of a sheet. From far off only this wash is left, so it holds the courses, the moss and what is mended by itself. */
function colorsOf(sheet: RoofSheet): Colors {
  const { roofing, nu, nv } = sheet;
  const { cover, isOvergrown, isReed, isHard, site } = roofing;
  const count = (nu + 1) * (nv + 1);
  const tone = new Float32Array(count);
  const mix = new Float32Array(count);
  const share = new Float32Array(count * 4);
  const sharesAt = isReed ? strawAt : tilesAt;
  const isShared = isReed || isHard;
  for (let i = 0; i < count; i++) {
    const t = (i % (nu + 1)) / nu;
    const k = Math.floor(i / (nu + 1)) / nv;
    const c = smooth(0.42, 0.62, sheet.grown(t, k));
    mix[i] = isOvergrown ? 1 - c : c;
    tone[i] = sheet.sweep(t, k) + (isOvergrown ? 0 : -0.04 * c);
    if (!isShared) continue;
    const own = sharesAt(sheet, t, k, c, tone[i] as number);
    share.set(own.shares, i * 4);
    tone[i] = own.tone;
  }
  const { mass } = site.like;
  if (isShared) {
    const rows = [cover.row, cover.drift, mass, R.moss];
    // Beside four ramps nobody sees the mix. It only decides which corners stay when a roof is packed, and can go.
    return { rows, share, second: 0, tone, mix };
  }
  const [row, second] = isOvergrown ? [mass, cover.row] : [cover.row, mass];
  return { row, second, tone, mix };
}

interface Colored {
  readonly shares: readonly [number, number, number, number];
  readonly tone: number;
}

/** Tiles in two ramps, with moss between them, under a climber that covers a share `c`. */
function tilesAt(
  sheet: RoofSheet,
  t: number,
  k: number,
  c: number,
  tone: number,
): Colored {
  const m = 0.5 * smooth(0.72, 0.98, sheet.damped(t, k)) * (1 - c);
  const b = sheet.turned(t, k);
  const bare = 1 - 0.8 * c - m;
  return {
    shares: [bare * (1 - b), bare * b, 0.8 * c, m],
    tone: tone - 0.03 * m,
  };
}

function strawAt(
  sheet: RoofSheet,
  t: number,
  k: number,
  covered: number,
): Colored {
  const { seed, long, deep } = sheet.asked;
  const { worn } = sheet.roofing.site.care;
  const m = sheet.moss(t, k) * (1 - covered);
  const c = 0.35 * covered;
  const fresh = sheet.fresh(t, k);
  const honey = 0.16 * (1 - worn) + 0.7 * fresh;
  const bare = 1 - c - 0.55 * m;
  // Streaks down the slope. The courses are for the strokes: a wash seen from afar would show them as bars.
  const streak = 0.09 * (fbm(t * long * 1.3 + seed, k * deep * 0.2, 2) - 0.5);
  const frayed = sheet.isOpen ? sheet.frayed(t, k) : 0;
  return {
    shares: [bare * (1 - honey), bare * honey, c, 0.55 * m],
    tone: sheet.sweep(t, k) + streak + 0.05 * fresh - 0.03 * m - 0.12 * frayed,
  };
}

/** Cuts the holes into a mesh of the sheet. */
function pierced(
  sheet: RoofSheet,
  surface: Surface,
  values: readonly Values[],
): Clipped {
  const { uv, leftOut } = sheet.asked;
  if (!sheet.isOpen && leftOut === undefined) {
    return { surface, values: values.map(({ of }) => of), rim: [] };
  }
  return clipped(surface, values, (p) =>
    Math.max(sheet.lost(...uv(p)) - 0.02, leftOut?.(p) ?? -1),
  );
}

function roughOf({ isReed, isHard }: Roofing): number {
  if (isReed) return 0.05;
  return isHard ? 0.09 : 0.18;
}

/** Washes the sheet, and its underside, and the edge of its holes. Gives back what is left of it. */
function wash(sheet: RoofSheet): Surface {
  const { roofing } = sheet;
  const { cover, isReed, site } = roofing;
  const { washes } = site.paint;
  const { tone, mix, share, second, ...rows } = colorsOf(sheet);
  const cut = pierced(sheet, sheet.mesh(), [
    { of: tone, wide: 1 },
    { of: mix, wide: 1 },
    ...(share === undefined ? [] : [{ of: share, wide: 4 }]),
  ]);
  const [ownTone, ownMix, ownShare] = cut.values as [
    Float32Array,
    Float32Array,
    Float32Array?,
  ];
  washes.push({
    ...rows,
    mesh: cut.surface,
    tone: ownTone,
    second: { row: second, mix: ownMix },
    ...(ownShare === undefined ? {} : { share: ownShare }),
    shift: cover.tone,
    patch: cover.patch,
    rough: roughOf(roofing),
  });
  if (cut.surface.index.length > 0) washUnder(sheet);
  if (cut.rim.length > 0) {
    washes.push({
      mesh: brokenEdge(cut.rim, sheet.asked.thick * (isReed ? 0.3 : 0.9)),
      row: roofing.isBulky ? cover.row : R.timber,
      shift: edgeTone(roofing),
      patch: 0.5,
      rough: 0.3,
    });
  }
  return cut.surface;
}

function washUnder(sheet: RoofSheet): void {
  const { isReed, cover, site } = sheet.roofing;
  const [nu, nv] = sheet.isOpen ? [sheet.nu, sheet.nv] : [16, 6];
  const under = gridOf(
    (t, k) => add(sheet.at(t, k), [0, -sheet.under(t, k), 0]),
    nu,
    nv,
  );
  site.paint.washes.push({
    mesh: pierced(sheet, sheet.facing(under, true), []).surface,
    row: isReed ? cover.row : R.timber,
    shift: isReed ? 0 : -0.03,
    patch: 1,
    rough: 0.3,
  });
}

function edgeTone({ isReed, isTurf }: Roofing): number {
  if (isReed) return -0.24;
  return isTurf ? -0.1 : -0.18;
}

/** The broken edge shows how deep the roof was. The light runs smoothly along it, for it is torn and not folded. */
function brokenEdge(rim: Clipped["rim"], deep: number): Mesh {
  const down: Vec3 = [0, -deep, 0];
  const ways = new Map<string, Vec3>();
  for (const [a, b] of rim) {
    const out = cross(down, sub(b, a));
    for (const key of [a.join(), b.join()]) {
      ways.set(key, add(ways.get(key) ?? [0, 0, 0], out));
    }
  }
  const facing = (p: Vec3): Vec3 => {
    const [x, , z] = normalized(ways.get(p.join()) as Vec3);
    return [x, 0.4, z];
  };
  const corners = rim.flatMap(([a, b]) => {
    const [low, far] = [add(a, down), add(b, down)];
    const [near, next] = [facing(a), facing(b)];
    return [
      { p: a, n: near },
      { p: far, n: next },
      { p: b, n: next },
      { p: a, n: near },
      { p: low, n: near },
      { p: far, n: next },
    ];
  });
  return {
    positions: Float32Array.from(corners.flatMap(({ p }) => p)),
    normals: Float32Array.from(corners.flatMap(({ n }) => n)),
    index: corners.map((_, i) => i),
  };
}

/** Whether a wash that reaches `s` from its middle stays clear of every edge. */
const hasRoom = (sheet: RoofSheet, t: number, k: number, s: number): boolean =>
  sheet.side(t, k) >= s * 1.1 &&
  Math.min(k, 1 - k) * sheet.asked.deep >= s * 0.7;

/** The ramp of a drift of weather. */
function weathered(sheet: RoofSheet, t: number, k: number, draw: Draw): number {
  const { cover, isHard } = sheet.roofing;
  if (isHard) return draw() < sheet.turned(t, k) ? cover.drift : cover.row;
  return sheet.aged(t, k) > 0.62 && draw() < 0.5 ? R.moss : cover.row;
}

/** Broad quiet washes: weather on the roof, and folds of light and shade in the mass of leaves. Straw has its courses instead. */
function stains(sheet: RoofSheet, surface: Surface): void {
  const { roofing, asked } = sheet;
  const { cover, isHard, site } = roofing;
  const { seed, isSmall, uv } = asked;
  scatter(surface, 1.8, seed + 60, (p, n, draw) => {
    const [t, k] = uv(p);
    const s = (0.3 + 0.35 * draw()) * (isSmall ? 0.5 : 1);
    if (!hasRoom(sheet, t, k, s)) return;
    if (sheet.hides(p) || sheet.lost(t, k) > -0.4) return;
    const isGrown = sheet.grown(t, k) > 0.6;
    const b = fbm(p[0] / 2.2 + seed, p[1] / 1.4 + p[2] / 3, 3);
    const dir: Vec3 = [1, wobble(draw, 0.8), 0];
    const [base, vary] = isHard ? [0.015, 0.12] : [0.05, 0.24];
    site.stain(
      draw,
      p,
      n,
      dir,
      [s * 1.2, s * 0.6],
      isGrown ? site.like.mass : weathered(sheet, t, k, draw),
      (isGrown ? 0 : cover.tone + base) +
        sheet.sweep(t, k) +
        (b - 0.5) * (isGrown ? 0.25 : vary),
      isGrown ? 0.2 : 0.075,
    );
  });
}

/** Leaves combed down the pitch in close values, so a roof stays one long quiet slope beside the busier wall. */
function leaves(sheet: RoofSheet, surface: Surface): void {
  const { isOvergrown, isHard, site } = sheet.roofing;
  const { seed, deep, uv } = sheet.asked;
  climbOver(site, surface, {
    part: "ivy on a roof",
    per: 330,
    seed,
    cover: (p) => (sheet.hides(p) ? 0 : sheet.grown(...uv(p))),
    tone: -0.03,
    clump: 1.9,
    ...(isOvergrown
      ? { size: 0.07, olive: 0.07, contrast: 0.55, fray: 0.45 }
      : { size: 0.074, olive: 0.13, contrast: 0.8, fray: 0.2 }),
    shade: (p) => {
      const [t, k] = uv(p);
      if (!isHard) return sheet.sweep(t, k);
      // The upper edge of a hard roof's leaves takes the sun.
      const rise = sheet.grown(t, k) - sheet.grown(t, k - 0.35 / deep);
      return sheet.sweep(t, k) + (0.02 + 0.16 * clamp(rise * 2.2));
    },
  });
}

/** Lays a sheet of roof, and gives it back for what grows along its edges. */
export function layRoof(roofing: Roofing, asked: SheetAsked): RoofSheet {
  const sheet = new RoofSheet(roofing, asked);
  const surface = wash(sheet);
  edges(sheet);
  if (roofing.isReed) straw(sheet);
  else if (roofing.isTurf) sward(sheet);
  else {
    courses(sheet);
    mossed(sheet);
  }
  if (!roofing.isReed) stains(sheet, surface);
  if (asked.green > 0.05) leaves(sheet, surface);
  return sheet;
}
