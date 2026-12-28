// The corners of surfaces that share one list. Every coarser shape adds some and
// uses fewer.

import { fromHalf } from "../codes.ts";
import type { Skin } from "../skins.ts";

type Bytes = Uint8Array<ArrayBuffer>;
type Floats = Float32Array<ArrayBuffer>;

/** Triangles as three corners each, by the skin they come from. */
export type Triangles = Map<number, number[]>;
/** Which connected piece each of those triangles belongs to. */
export type Pieces = ReadonlyMap<number, readonly number[]>;

const grown = <T extends Bytes | Floats | Float64Array<ArrayBuffer>>(
  old: T,
  into: T,
): T => {
  into.set(old);
  return into;
};
const of = (list: ArrayLike<number>, k: number): number => list[k] as number;

export class Corners {
  count = 0;
  places: Float64Array<ArrayBuffer>;
  normals: Floats;
  rows: Bytes;
  tone: Floats;
  open: Bytes;
  /** The share of its second ramp. */
  mix: Bytes;
  /** The shares of four ramps, where any corner has them. */
  share: Bytes | undefined;
  /** The two palettes a corner stands between and the share of the second, where any does. */
  palettes: Floats | undefined;
  /** Per-corner cloth wind weight (0..255), where any corner has one. */
  flex: Bytes | undefined;
  /** For a corner on the back of a pressed sheet the one before it. They share no point, but the two sides are one piece. */
  readonly sewn = new Map<number, number>();

  constructor(
    room: number,
    hasShare: boolean,
    hasPalettes: boolean,
    hasFlex = false,
  ) {
    this.places = new Float64Array(room * 3);
    this.normals = new Float32Array(room * 3);
    this.rows = new Uint8Array(room);
    this.tone = new Float32Array(room);
    this.open = new Uint8Array(room);
    this.mix = new Uint8Array(room);
    this.share = hasShare ? new Uint8Array(room * 4) : undefined;
    this.palettes = hasPalettes ? new Float32Array(room * 3) : undefined;
    this.flex = hasFlex ? new Uint8Array(room) : undefined;
  }

  /** Makes room for so many corners, and for some more, so that it is seldom asked. */
  hold(room: number): void {
    if (room <= this.rows.length) return;
    const size = Math.ceil(room * 1.2);
    const { share, palettes, flex } = this;
    this.places = grown(this.places, new Float64Array(size * 3));
    this.normals = grown(this.normals, new Float32Array(size * 3));
    this.rows = grown(this.rows, new Uint8Array(size));
    this.tone = grown(this.tone, new Float32Array(size));
    this.open = grown(this.open, new Uint8Array(size));
    this.mix = grown(this.mix, new Uint8Array(size));
    this.share = share && grown(share, new Uint8Array(size * 4));
    this.palettes = palettes && grown(palettes, new Float32Array(size * 3));
    this.flex = flex && grown(flex, new Uint8Array(size));
  }

  /** Adds the middle of an edge. Between two corners a surface can move although both stay. */
  middle(a: number, b: number): number {
    this.hold(this.count + 1);
    const i = this.count++;
    const { places, normals, share, palettes } = this;
    const [i3, a3, b3] = [i * 3, a * 3, b * 3];
    for (let k = 0; k < 3; k++) {
      places[i3 + k] = (of(places, a3 + k) + of(places, b3 + k)) / 2;
      normals[i3 + k] = of(normals, a3 + k) + of(normals, b3 + k);
    }
    if (palettes !== undefined) {
      palettes[i3] = of(palettes, a3);
      palettes[i3 + 1] = of(palettes, a3 + 1);
      palettes[i3 + 2] = (of(palettes, a3 + 2) + of(palettes, b3 + 2)) / 2;
    }
    const long =
      Math.hypot(of(normals, i3), of(normals, i3 + 1), of(normals, i3 + 2)) ||
      1;
    for (let k = 0; k < 3; k++) normals[i3 + k] = of(normals, i3 + k) / long;
    this.rows[i] = of(this.rows, a);
    this.tone[i] = (of(this.tone, a) + of(this.tone, b)) / 2;
    this.open[i] = (of(this.open, a) + of(this.open, b)) / 2;
    this.mix[i] = (of(this.mix, a) + of(this.mix, b)) / 2;
    if (this.flex !== undefined) {
      this.flex[i] = Math.round((of(this.flex, a) + of(this.flex, b)) / 2);
    }
    for (let k = 0; k < 4; k++) {
      if (share === undefined) break;
      share[i * 4 + k] = (of(share, a * 4 + k) + of(share, b * 4 + k)) / 2;
    }
    return i;
  }
}

/** A corner read from a skin. */
interface Read {
  readonly key: string;
  readonly at: number;
  readonly tone: number;
  readonly palettes: ArrayLike<number> | undefined;
  readonly flex: number;
}

/** Reads the corners of skins into one list, alike ones once, and their triangles. */
export function gathered(
  skins: readonly Skin[],
  hasPalettes: boolean,
): { readonly corners: Corners; readonly triangles: Triangles } {
  const room = skins.reduce((n, { count }) => n + count, 0);
  const hasShare = skins.some(({ stride }) => stride === 24);
  const hasFlex = skins.some(({ flex }) => flex !== undefined);
  const corners = new Corners(room, hasShare, hasPalettes, hasFlex);
  const known = new Map<string, number>();
  const triangles: Triangles = new Map();
  for (const [group, skin] of skins.entries()) {
    const view = new DataView(skin.corners.buffer);
    const numbers = new Int32Array(skin.count);
    for (let i = 0; i < skin.count; i++) {
      const read = readCorner(skin, view, i, hasPalettes);
      let id = known.get(read.key);
      if (id === undefined) {
        id = corners.count++;
        known.set(read.key, id);
        write(corners, id, view, read);
      }
      numbers[i] = id;
    }
    const list = trianglesOf(skin, numbers);
    if (list.length > 0) triangles.set(group, list);
  }
  lendNormals(corners, triangles);
  return { corners, triangles };
}

function readCorner(
  { stride, style, mixes, palette, flex }: Skin,
  view: DataView,
  i: number,
  hasPalettes: boolean,
): Read {
  const at = i * stride;
  const x = view.getFloat32(at, true);
  const y = view.getFloat32(at + 4, true);
  const z = view.getFloat32(at + 8, true);
  const tone = fromHalf(view.getUint16(at + 16, true)) + style.shift;
  const usual = hasPalettes ? (palette ?? [0, 0, 0]) : undefined;
  const palettes = mixes?.subarray(i * 3, i * 3 + 3) ?? usual;
  const bend = flex?.[i] ?? 0;
  const place = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
  const look = `${view.getUint32(at + 12, true)},${Math.round(tone * 400)},${view.getUint16(at + 18, true)}`;
  const share = stride === 24 ? view.getUint32(at + 20, true) : "";
  const between =
    palettes === undefined
      ? ""
      : `${palettes[0]},${palettes[1]},${Math.round(palettes[2] * 255)}`;
  return {
    key: `${place},${look},${share},${between},${bend}`,
    at,
    tone,
    palettes,
    flex: bend,
  };
}

function write(
  corners: Corners,
  id: number,
  view: DataView,
  { at, tone, palettes, flex }: Read,
): void {
  const facing = [0, 1, 2].map((k) => view.getInt8(at + 12 + k));
  const long = Math.hypot(...facing) || 1;
  for (let k = 0; k < 3; k++) {
    corners.places[id * 3 + k] = view.getFloat32(at + k * 4, true);
    corners.normals[id * 3 + k] = (facing[k] as number) / long;
  }
  corners.rows[id] = view.getUint8(at + 15);
  corners.tone[id] = tone;
  corners.open[id] = view.getUint8(at + 18);
  corners.mix[id] = view.getUint8(at + 19);
  for (let k = 0; corners.share !== undefined && k < 4; k++) {
    corners.share[id * 4 + k] = view.getUint8(at + 20 + k);
  }
  if (palettes !== undefined) corners.palettes?.set(palettes, id * 3);
  if (corners.flex !== undefined) corners.flex[id] = flex;
}

function trianglesOf({ index, count }: Skin, numbers: Int32Array): number[] {
  const list: number[] = [];
  const at = (i: number): number =>
    numbers[index === undefined ? i : (index[i] as number)] as number;
  for (let i = 0; i < (index?.length ?? count); i += 3) {
    const [a, b, c] = [at(i), at(i + 1), at(i + 2)];
    if (a !== b && b !== c && c !== a) list.push(a, b, c);
  }
  return list;
}

/** A corner may come without a normal, which three bytes cannot say. It takes that of the corners it shares triangles with. */
function lendNormals({ normals, count }: Corners, triangles: Triangles): void {
  const sums = new Map<number, number[]>();
  for (let i = 0; i < count; i++) {
    const own = normals.subarray(i * 3, i * 3 + 3);
    if (own.every((v) => v === 0)) sums.set(i, [0, 0, 0]);
  }
  if (sums.size === 0) return;
  const lend = (three: readonly number[]): void => {
    for (const i of three) {
      const sum = sums.get(i);
      if (sum === undefined) continue;
      for (const j of three.filter((other) => !sums.has(other))) {
        for (const k of [0, 1, 2]) {
          sum[k] = of(sum, k) + of(normals, j * 3 + k);
        }
      }
    }
  };
  for (const list of triangles.values()) {
    for (let t = 0; t < list.length; t += 3) lend(list.slice(t, t + 3));
  }
  for (const [i, sum] of sums) {
    const long = Math.hypot(...sum) || 1;
    for (const [k, v] of sum.entries()) normals[i * 3 + k] = v / long;
  }
}
