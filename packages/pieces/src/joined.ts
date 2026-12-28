// Surfaces with fewer corners, and many surfaces as one.

import { Box } from "./box.ts";
import { fromHalf, toHalf } from "./codes.ts";
import { type Skin, ballOf, indexOf } from "./skins.ts";

/** Fewer triangles than this are left as they are, and so is what would keep more than this share of them. */
const LEAST = 20;
const WORTH = 0.72;

const viewOf = ({ corners }: Skin): DataView =>
  new DataView(corners.buffer, corners.byteOffset, corners.byteLength);

const trianglesOf = ({ index, count }: Skin): number =>
  Math.trunc((index?.length ?? count) / 3);

function keptFlexOf(
  flex: Uint8Array | undefined,
  kept: readonly number[],
): Uint8Array | undefined {
  if (flex === undefined) return undefined;
  return Uint8Array.from(kept, (from) => flex[from] as number);
}

/** The same surface with all its corners in one cell of a grid put together, or nothing where that saves little. It stays closed, for corners of any facing are joined. */
export function coarsened(skin: Skin, cell: number): Skin | undefined {
  const triangles = trianglesOf(skin);
  if (triangles < LEAST) return undefined;
  const { corners, stride, count, index, mixes: _, flex, ...rest } = skin;
  const view = viewOf(skin);
  const fine = 1 / cell;
  const known = new Map<string, number>();
  const kept: number[] = [];
  const became = Int32Array.from({ length: count }, (_none, i) => {
    const o = i * stride;
    const at = (axis: number): number =>
      Math.round(view.getFloat32(o + axis * 4, true) * fine);
    const key = `${at(0)},${at(1)},${at(2)}|${corners[o + 15]}|${flex?.[i] ?? 0}`;
    const had = known.get(key);
    if (had !== undefined) return had;
    known.set(key, kept.length);
    return kept.push(i) - 1;
  });
  const left: number[] = [];
  const of = (k: number): number =>
    became[index === undefined ? k : (index[k] as number)] as number;
  for (let t = 0; t < triangles * 3; t += 3) {
    const [a, b, c] = [of(t), of(t + 1), of(t + 2)];
    if (a !== b && b !== c && c !== a) left.push(a, b, c);
  }
  if (left.length < 30 || left.length >= triangles * 3 * WORTH) {
    return undefined;
  }
  const own = new Uint8Array(kept.length * stride);
  for (const [i, from] of kept.entries()) {
    const o = from * stride;
    own.set(corners.subarray(o, o + stride), i * stride);
  }
  const ownFlex = keptFlexOf(flex, kept);
  return {
    ...rest,
    stride,
    corners: own,
    count: kept.length,
    index: indexOf(left, kept.length),
    ...(ownFlex === undefined ? {} : { flex: ownFlex }),
  };
}

/** How a surface looks that was put together from many. */
const PLAIN = {
  patch: 1,
  rough: 0.18,
  shift: 0,
  second: 0,
  cast: true,
  order: 1,
  apart: false,
} as const;

/** Whether a surface mixes ramps or bends in wind, which one that is put together cannot. */
function isMixed({ corners, stride, count, style, flex }: Skin): boolean {
  if (stride !== 20 || flex !== undefined) return true;
  if (style.second === 0) return false;
  for (let i = 0; i < count; i++) {
    if ((corners[i * stride + 19] as number) > 1) return true;
  }
  return false;
}

function asOne(skins: readonly Skin[]): Skin {
  const count = skins.reduce((sum, own) => sum + own.count, 0);
  const corners = new Uint8Array(count * 20);
  const view = new DataView(corners.buffer);
  const index: number[] = [];
  const hasMixes = skins.some(({ mixes }) => mixes !== undefined);
  const mixes = hasMixes ? new Float32Array(count * 3) : undefined;
  const box = new Box();
  let first = 0;
  for (const skin of skins) {
    const { style, low, high } = skin;
    corners.set(skin.corners, first * 20);
    if (skin.mixes !== undefined) mixes?.set(skin.mixes, first * 3);
    box.hold(...low);
    box.hold(...high);
    for (let i = 0; i < skin.count && style.shift !== 0; i++) {
      const o = (first + i) * 20 + 16;
      const tone = fromHalf(view.getUint16(o, true)) + style.shift;
      view.setUint16(o, toHalf(tone), true);
    }
    const own = skin.index ?? Array(skin.count).keys();
    for (const corner of own) index.push(corner + first);
    first += skin.count;
  }
  return {
    style: PLAIN,
    stride: 20,
    corners,
    count,
    index: indexOf(index, count),
    ball: ballOf(box, 1),
    low: box.low,
    high: box.high,
    ...(mixes && { mixes }),
  };
}

/** Puts all surfaces with one ramp a corner together to one. The rest stay as they are, after it. */
export function together(skins: readonly Skin[]): readonly Skin[] {
  const plain = skins.filter((skin) => !isMixed(skin));
  const mixed = skins.filter(isMixed);
  if (plain.length < 2) return [...plain, ...mixed];
  return [asOne(plain), ...mixed];
}
