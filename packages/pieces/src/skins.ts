// Washed surfaces as corners of 20 bytes, all that look alike in one run.
//
//   0   place 3 x 32
//   12  the way it faces 3 x 8, its ramp 8
//   16  tone 16, openness 8, share of the second ramp 8
//   20  the shares of four ramps 4 x 8, where a wash has them

import type { Motion, Paint, Solids, Wash } from "@gaia/forms";
import type { Vec3 } from "@gaia/numbers";
import { Box } from "./box.ts";
import { toByte, toHalf, toSigned } from "./codes.ts";
import { listIn } from "./lists.ts";

/** Stable cache/grouping key for an optional GPU rigid motion. */
export function motionKey(motion: Motion | undefined): string {
  if (motion === undefined) return "";
  const phase = motion.phase ?? 0;
  if (motion.kind === "spin") {
    return JSON.stringify([
      "spin",
      motion.pivot,
      motion.axis,
      motion.speed,
      phase,
    ]);
  }
  if (motion.kind === "bob") {
    return JSON.stringify([
      "bob",
      motion.pivot,
      motion.amp,
      motion.roll ?? 0.045,
      motion.speed ?? 1.35,
      phase,
    ]);
  }
  return JSON.stringify([
    "sway",
    motion.pivot,
    motion.axis,
    motion.amp,
    motion.speed ?? 1.2,
    phase,
  ]);
}

/** All that a run of corners has in common. */
export interface Style {
  readonly patch: number;
  readonly rough: number;
  readonly shift: number;
  /** The second ramp, 0 where no corner has any of it. */
  readonly second: number;
  /** Four ramps to mix by the corners' shares. */
  readonly rows?: readonly number[];
  readonly cast: boolean;
  readonly order: number;
  readonly apart: boolean;
}

export type Index = Uint16Array | Uint32Array;
export type Ball = readonly [x: number, y: number, z: number, radius: number];

export interface Skin {
  readonly style: Style;
  readonly stride: 20 | 24;
  readonly corners: Uint8Array;
  readonly count: number;
  /** Left out, the corners are triangles as they come. */
  readonly index?: Index;
  /** What it lies in, with a meter to spare. */
  readonly ball: Ball;
  readonly low: Box["low"];
  readonly high: Box["high"];
  /** Where the land blends: two palettes and the share of the second for each corner, or one such mix for all. */
  readonly mixes?: Float32Array;
  readonly palette?: readonly [first: number, second: number, share: number];
  /** Per-corner cloth wind weight (0..255), present only on cloth surfaces. */
  readonly flex?: Uint8Array;
  /** Optional local-space GPU rigid motion shared by every corner in this skin. */
  readonly motion?: Motion;
  /** Whether it is only drawn close to, or only from farther off, where another stands for it. */
  readonly range?: "near" | "afar";
}

/** One surface before it is packed. */
interface Sheet {
  readonly style: Style;
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly rows: Float32Array;
  readonly tone: Float32Array;
  readonly open: Float32Array;
  readonly mix: Float32Array;
  readonly share?: Float32Array;
  readonly flex?: Float32Array;
  readonly motion?: Motion;
  readonly index?: ArrayLike<number>;
}

export const WOOD = { patch: 1.6, rough: 0.12 } as const;
export const BUILT = { patch: 1.1, rough: 0.16 } as const;
const PLAIN = { shift: 0, second: 0, cast: true, order: 1, apart: false };

/** Counting past this many corners takes four bytes. */
export const indexOf = (index: ArrayLike<number>, corners: number): Index =>
  corners <= 65_535 ? Uint16Array.from(index) : Uint32Array.from(index);

const filled = (
  of: ArrayLike<number> | undefined,
  n: number,
  usual: number,
): Float32Array =>
  of === undefined ? new Float32Array(n).fill(usual) : Float32Array.from(of);

/** Four ramps, the first in the place of any that is missing. */
const four = (rows: readonly number[]): number[] =>
  [0, 1, 2, 3].map((i) => rows[i] ?? rows[0] ?? 0);

/** How a wash looks, whose corners have so much of its second ramp. */
function styleOf(wash: Wash, mix: Float32Array): Style {
  const { patch, rough, shift = 0, second, rows } = wash;
  const { cast = true, order = 1, apart = false } = wash;
  const isMixed = mix.some((share) => share > 1e-4);
  return {
    patch,
    rough,
    shift,
    second: isMixed && second !== undefined ? second.row : 0,
    cast,
    order,
    apart,
    ...(rows === undefined ? {} : { rows: four(rows) }),
  };
}

/** The ramp of each corner. */
function rowsOf({ row = 0 }: Wash, n: number): Float32Array {
  if (typeof row !== "number") return Float32Array.from(row);
  return new Float32Array(n).fill(row);
}

function hasAnyFlex(flex: ArrayLike<number> | undefined): boolean {
  if (flex === undefined) return false;
  for (let i = 0; i < flex.length; i++) {
    if ((flex[i] as number) > 1e-4) return true;
  }
  return false;
}

function meshToneOf(mesh: Wash["mesh"]): ArrayLike<number> | undefined {
  return "tone" in mesh
    ? (mesh as { readonly tone?: ArrayLike<number> | undefined }).tone
    : undefined;
}

function sheetOf(wash: Wash, motion?: Motion): Sheet {
  const { mesh, rows, second } = wash;
  const n = mesh.positions.length / 3;
  const mix = filled(second?.mix, n, 0);
  const flex = hasAnyFlex(mesh.flex)
    ? Float32Array.from(mesh.flex as ArrayLike<number>)
    : undefined;
  return {
    style: styleOf(wash, mix),
    positions: Float32Array.from(mesh.positions),
    normals: Float32Array.from(mesh.normals),
    rows: rowsOf(wash, n),
    tone: filled(wash.tone ?? meshToneOf(mesh), n, 0),
    open: filled(wash.ao, n, 1),
    mix,
    index: mesh.index,
    ...(rows === undefined ? {} : { share: filled(wash.share, n * 4, 0) }),
    ...(flex === undefined ? {} : { flex }),
    ...(motion === undefined ? {} : { motion }),
  };
}

/** Loose triangles, three corners each. */
type Loose = Pick<Solids, "positions" | "normals" | "rows" | "tone" | "flex">;

/** Cuts limbs into loose triangles and adds them to those there are. */
function loosened(solids: Solids): Loose {
  const [positions, normals] = [[...solids.positions], [...solids.normals]];
  const [rows, tone] = [[...solids.rows], [...solids.tone]];
  const flex = solids.flex === undefined ? undefined : [...solids.flex];
  for (const limb of solids.sweeps) {
    const { sides, row } = limb;
    const add = (corner: number): void => {
      for (let k = corner * 3; k < corner * 3 + 3; k++) {
        positions.push(limb.positions[k] as number);
        normals.push(limb.normals[k] as number);
      }
      rows.push(row);
      tone.push(limb.tone[corner] as number);
      flex?.push(0);
    };
    for (let i = 0; i < limb.tone.length - sides; i++) {
      const next = i % sides === sides - 1 ? i + 1 - sides : i + 1;
      const [up, across] = [i + sides, next + sides];
      for (const corner of [i, next, up, next, across, up]) add(corner);
    }
  }
  return { positions, normals, rows, tone, flex };
}

const near = (of: readonly number[], i: number, fine: number): number =>
  Math.round((of[i] as number) * fine);

/** Joins the corners of loose triangles that are alike to three millimeters, where that saves enough. */
function welded(
  solids: Loose,
): Pick<Sheet, "positions" | "normals" | "rows" | "tone" | "flex" | "index"> {
  const { positions, normals, rows, tone, flex } = solids;
  const loose = {
    positions: Float32Array.from(positions),
    normals: Float32Array.from(normals),
    rows: Float32Array.from(rows),
    tone: Float32Array.from(tone),
    ...(flex === undefined ? {} : { flex: Float32Array.from(flex) }),
  };
  if (rows.length <= 1500) return loose;
  const known = new Map<string, number>();
  const kept: number[] = [];
  const index = rows.map((row, i) => {
    const at = i * 3;
    const place = `${near(positions, at, 333)},${near(positions, at + 1, 333)},${near(positions, at + 2, 333)}`;
    const facing = `${near(normals, at, 16)},${near(normals, at + 1, 16)},${near(normals, at + 2, 16)}`;
    const bend = flex === undefined ? "" : `|${near(flex, i, 255)}`;
    const key = `${place}|${facing}|${row}${bend}`;
    const had = known.get(key);
    if (had !== undefined) return had;
    known.set(key, kept.length);
    return kept.push(i) - 1;
  });
  if (kept.length >= rows.length * 0.85) return loose;
  const pick = (of: readonly number[], wide: number): Float32Array =>
    Float32Array.from(kept.flatMap((i) => of.slice(i * wide, (i + 1) * wide)));
  return {
    positions: pick(positions, 3),
    normals: pick(normals, 3),
    rows: pick(rows, 1),
    tone: pick(tone, 1),
    ...(flex === undefined ? {} : { flex: pick(flex, 1) }),
    index,
  };
}

/** Splits mixed loose triangles into rigid and flexing buckets so rigid surfaces pay zero flex bytes. */
function splitFlex(solids: Loose): readonly Loose[] {
  const { positions, normals, rows, tone, flex } = solids;
  if (!hasAnyFlex(flex)) {
    return [{ positions, normals, rows, tone, flex: undefined }];
  }
  const rigid: Loose = {
    positions: [],
    normals: [],
    rows: [],
    tone: [],
    flex: undefined,
  };
  const cloth: Loose = {
    positions: [],
    normals: [],
    rows: [],
    tone: [],
    flex: [],
  };
  const copy = (into: Loose, t: number): void => {
    for (let k = t; k < t + 3; k++) {
      for (let a = 0; a < 3; a++) {
        into.positions.push(positions[k * 3 + a] as number);
        into.normals.push(normals[k * 3 + a] as number);
      }
      into.rows.push(rows[k] as number);
      into.tone.push(tone[k] as number);
      into.flex?.push((flex as number[])[k] as number);
    }
  };
  for (let t = 0; t + 2 < rows.length; t += 3) {
    const f = flex as number[];
    const bends =
      (f[t] as number) > 1e-4 ||
      (f[t + 1] as number) > 1e-4 ||
      (f[t + 2] as number) > 1e-4;
    copy(bends ? cloth : rigid, t);
  }
  return [rigid, cloth].filter((part) => part.rows.length > 0);
}

function solidSheet(
  solids: Loose,
  look: { readonly patch: number; readonly rough: number },
  motion?: Motion,
): Sheet[] {
  if (solids.rows.length === 0) return [];
  return splitFlex(solids).map((part) => {
    const made = welded(part);
    const n = made.rows.length;
    return {
      style: { ...PLAIN, ...look },
      ...made,
      open: new Float32Array(n).fill(1),
      mix: new Float32Array(n),
      ...(motion === undefined ? {} : { motion }),
    };
  });
}

const keyOf = ({ style, index, flex, motion }: Sheet): string =>
  JSON.stringify([
    style.patch,
    style.rough,
    style.shift,
    style.second,
    style.cast,
    style.rows,
    style.order,
    style.apart,
    index !== undefined,
    flex !== undefined,
    motionKey(motion),
  ]);

const at = (of: Float32Array, i: number): number => of[i] as number;

/** Writes the corners of one sheet from corner `first` on. */
function writeCorners(
  into: { readonly bytes: Uint8Array; readonly stride: number },
  sheet: Sheet,
  first: number,
  box: Box,
): void {
  const { stride } = into;
  const { buffer } = into.bytes;
  const view = new DataView(buffer);
  const { positions, normals, rows, tone, open, mix, share } = sheet;
  box.holdAll(positions);
  for (let i = 0; i < rows.length; i++) {
    const o = (first + i) * stride;
    for (let a = 0; a < 3; a++) {
      view.setFloat32(o + a * 4, at(positions, i * 3 + a), true);
      view.setInt8(o + 12 + a, toSigned(at(normals, i * 3 + a)));
    }
    view.setUint8(o + 15, toByte(at(rows, i)));
    view.setUint16(o + 16, toHalf(at(tone, i)), true);
    view.setUint8(o + 18, toByte(at(open, i) * 255));
    view.setUint8(o + 19, toByte(at(mix, i) * 255));
    if (share === undefined) continue;
    for (let k = 0; k < 4; k++) {
      view.setUint8(o + 20 + k, toByte(at(share, i * 4 + k) * 255));
    }
  }
}

/** A ball round a box, so many meters larger. */
export function ballOf(
  { low, high }: { readonly low: Vec3; readonly high: Vec3 },
  spare: number,
): Ball {
  const middle = (a: 0 | 1 | 2): number => (low[a] + high[a]) * 0.5;
  const [x, y, z]: Vec3 = [middle(0), middle(1), middle(2)];
  const radius = Math.hypot(high[0] - x, high[1] - y, high[2] - z);
  return [x, y, z, radius + spare];
}

/** Packs per-corner cloth wind bytes across all sheets, or undefined for rigid skins. */
function flexBytesOf(
  sheets: readonly Sheet[],
  count: number,
): Uint8Array | undefined {
  if (sheets[0]?.flex === undefined) return undefined;
  const flex = new Uint8Array(count);
  let first = 0;
  for (const sheet of sheets) {
    const own = sheet.flex;
    if (own !== undefined) {
      for (let i = 0; i < sheet.rows.length; i++) {
        flex[first + i] = toByte(at(own, i) * 255);
      }
    }
    first += sheet.rows.length;
  }
  return flex;
}

/** One run of corners from sheets that look alike. */
function skinOf(sheets: readonly Sheet[]): Skin {
  const { style, index, motion } = sheets[0] as Sheet;
  const stride = style.rows === undefined ? 20 : 24;
  const count = sheets.reduce((n, { rows }) => n + rows.length, 0);
  const corners = new Uint8Array(count * stride);
  const flex = flexBytesOf(sheets, count);
  const box = new Box();
  const joined: number[] = [];
  let first = 0;
  for (const sheet of sheets) {
    writeCorners({ bytes: corners, stride }, sheet, first, box);
    const own = sheet.index ?? [];
    for (let i = 0; i < own.length; i++) {
      joined.push((own[i] as number) + first);
    }
    first += sheet.rows.length;
  }
  return {
    style,
    stride,
    corners,
    count,
    ball: ballOf(box, 1),
    low: box.low,
    high: box.high,
    ...(flex === undefined ? {} : { flex }),
    ...(motion === undefined ? {} : { motion }),
    ...(index === undefined ? {} : { index: indexOf(joined, count) }),
  };
}

/** Which tile of the land a sheet lies in, by the mean of about sixteen of its corners. One that is far out is far too large for any. */
const OUT = 1200;
function tileOf({ positions }: Sheet, size: number): string {
  const count = positions.length / 3;
  const step = Math.max(1, Math.floor(count / 16));
  let [x, z, n] = [0, 0, 0];
  for (let i = 0; i < count; i += step) {
    x += positions[i * 3] as number;
    z += positions[i * 3 + 2] as number;
    n++;
  }
  x /= n;
  z /= n;
  if (Math.abs(x) >= OUT || Math.abs(z) >= OUT) return "";
  return `${Math.floor(x / size)},${Math.floor(z / size)}`;
}

export interface Joining {
  /** Whether its limbs are cut into triangles. Otherwise they are left out. */
  readonly hasLimbs?: boolean;
  /** Joins only what lies in the same tile of so many meters, so that the page can leave out what is behind it. */
  readonly tile?: number | undefined;
}

function bucketSheets(
  {
    washes,
    wood,
    built,
  }: {
    readonly washes: readonly Wash[];
    readonly wood: Solids;
    readonly built: Solids;
  },
  solid: (solids: Solids) => Loose,
  motion?: Motion,
): Sheet[] {
  return [
    ...washes
      .filter(({ mesh }) => mesh.index.length > 0)
      .map((wash) => sheetOf(wash, motion)),
    ...solidSheet(solid(wood), WOOD, motion),
    ...solidSheet(solid(built), BUILT, motion),
  ];
}

const movingSolid = (solids: Solids): Loose =>
  solids.sweeps.length > 0 ? loosened(solids) : solids;

/** All surfaces of a thing: its washes, its wood and what was built. Those that look alike are one run, in the order in which the first of each was painted. */
export function skinsOf(
  paints: readonly Paint[],
  { hasLimbs = false, tile }: Joining = {},
): Skin[] {
  const solid = hasLimbs ? loosened : (solids: Solids): Loose => solids;
  const alike = new Map<string, Sheet[]>();
  const sheets = paints.flatMap((paint) => [
    ...bucketSheets(paint, solid),
    ...paint.movingParts.flatMap((part) =>
      bucketSheets(part, movingSolid, part.motion),
    ),
  ]);
  for (const sheet of sheets) {
    const where = tile === undefined ? "" : tileOf(sheet, tile);
    listIn(alike, `${keyOf(sheet)}|${where}`).push(sheet);
  }
  return [...alike.values()].map(skinOf);
}
