import { type Vec3, clamp } from "@gaia/numbers";
import { Box } from "../box.ts";
import { folded, toByte } from "../codes.ts";
import type { Skin } from "../skins.ts";
import type { Corners } from "./corners.ts";

/** Where corners may lie: from `low` in steps of one length over the ground and one upward, in meters. */
export interface Lattice {
  readonly low: Vec3;
  readonly step: number;
  readonly up: number;
}

/** A list of corners as the graphics chip reads it. */
export interface Pool extends Lattice {
  readonly corners: Uint8Array;
  readonly stride: number;
  readonly tone: { readonly low: number; readonly span: number };
  readonly hasShare: boolean;
  readonly hasPalettes: boolean;
  readonly hasFlex?: boolean;
}

const MOST = 65_535;

/** The box that all corners of a thing are rounded in. There is one for all of it: faces that lie exactly on each other must still do so afterward. */
export function latticeOf(skins: readonly Skin[], isStill: boolean): Lattice {
  const box = new Box();
  for (const { corners, count, stride } of skins) {
    const view = new DataView(corners.buffer);
    for (let o = 0; o < count * stride; o += stride) {
      box.hold(
        view.getFloat32(o, true),
        view.getFloat32(o + 4, true),
        view.getFloat32(o + 8, true),
      );
    }
  }
  const step = Math.max(...box.size(1e-3)) / (MOST - 1);
  if (!isStill) {
    return { low: box.low.map(Math.fround) as unknown as Vec3, step, up: step };
  }
  return stillLattice(box, step);
}

const floor = (v: number, step: number): number => Math.floor(v / step) * step;

/** What stands still has its places on one lattice of the world, so neighboring squares still meet exactly. Ground lies almost flat on what is under it, so its height gets a finer step of its own. */
function stillLattice({ low, high }: Box, least: number): Lattice {
  let step = 2 ** Math.ceil(Math.log2(least));
  const reach = Math.max(
    high[0] - floor(low[0], step),
    high[2] - floor(low[2], step),
  );
  if (reach / step > MOST) step *= 2;
  const up = 2 ** Math.ceil(Math.log2(Math.max(high[1] - low[1], 1) / 65_000));
  return {
    low: [floor(low[0], step), floor(low[1], up), floor(low[2], step)],
    step,
    up,
  };
}

/** Two bytes for a direction: of the four nearest codes the one that comes back closest. */
function facingCode(
  x: number,
  y: number,
  z: number,
): readonly [number, number] {
  const sum = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  const [u, v] = folded(x / sum, z / sum, y);
  const [fu, fv] = [Math.floor(u * 127), Math.floor(v * 127)];
  let best: readonly [number, number] = [0, 0];
  let most = -9;
  for (let i = 0; i < 4; i++) {
    const a = clamp(fu + (i & 1), -127, 127);
    const b = clamp(fv + (i >> 1), -127, 127);
    let [p, q] = [a / 127, b / 127];
    const h = 1 - Math.abs(p) - Math.abs(q);
    const k = Math.max(-h, 0);
    p -= p >= 0 ? k : -k;
    q -= q >= 0 ? k : -k;
    const near = (p * x + h * y + q * z) / Math.hypot(p, h, q);
    if (near <= most) continue;
    most = near;
    best = [a, b];
  }
  return best;
}

/** Offsets and stride of optional tail attributes in a pool corner. */
function tailLayout({ share, palettes, flex }: Corners): {
  readonly shareAt: number;
  readonly palettesAt: number;
  readonly flexAt: number;
  readonly stride: number;
} {
  const shareAt = 12;
  const palettesAt = share === undefined ? 12 : 16;
  const flexAt = palettes === undefined ? palettesAt : palettesAt + 4;
  const stride = flex === undefined ? flexAt : flexAt + 4;
  return { shareAt, palettesAt, flexAt, stride };
}

function writeTail(
  bytes: Uint8Array,
  o: number,
  c: number,
  { share, palettes, flex }: Corners,
  { shareAt, palettesAt, flexAt }: ReturnType<typeof tailLayout>,
): void {
  if (share !== undefined) {
    bytes.set(share.subarray(c * 4, c * 4 + 4), o + shareAt);
  }
  if (palettes !== undefined) {
    bytes.set(palettes.subarray(c * 3, c * 3 + 2), o + palettesAt);
    bytes[o + palettesAt + 2] = toByte((palettes[c * 3 + 2] as number) * 255);
  }
  if (flex !== undefined) bytes[o + flexAt] = flex[c] as number;
}

/** Writes the corners of a list. */
export function poolOf(
  corners: Corners,
  list: readonly number[],
  isStill: boolean,
  lattice: Lattice,
): Pool {
  const { places: P, normals: N, tone, share, palettes, flex } = corners;
  const { low, step, up } = lattice;
  let [dark, light] = [1e9, -1e9];
  for (const c of list) {
    dark = Math.min(dark, tone[c] as number);
    light = Math.max(light, tone[c] as number);
  }
  const span = Math.max(1e-4, light - dark);
  const layout = tailLayout(corners);
  const { stride } = layout;
  const bytes = new Uint8Array(list.length * stride);
  const view = new DataView(bytes.buffer);
  const put = (o: number, v: number): void =>
    view.setUint16(o, clamp(v, 0, MOST), true);
  for (const [i, c] of list.entries()) {
    const o = i * stride;
    const [px, py, pz] = P.subarray(c * 3, c * 3 + 3) as unknown as Vec3;
    const [nx, ny, nz] = N.subarray(c * 3, c * 3 + 3) as unknown as Vec3;
    const x = Math.round((px - low[0]) / step);
    const z = Math.round((pz - low[2]) / step);
    // Rounded sideways, a corner of the ground slides along its own surface, or two layers that nearly touch would change places.
    const slides =
      nx * (low[0] + x * step - px) + nz * (low[2] + z * step - pz);
    const y = isStill && ny > 0.5 ? py - slides / ny : py;
    put(o, x);
    put(o + 2, Math.round((y - low[1]) / up));
    put(o + 4, z);
    const [a, b] = facingCode(nx, ny, nz);
    view.setInt8(o + 6, a);
    view.setInt8(o + 7, b);
    bytes[o + 8] = corners.rows[c] as number;
    bytes[o + 9] = toByte((((tone[c] as number) - dark) / span) * 255);
    bytes[o + 10] = corners.open[c] as number;
    bytes[o + 11] = corners.mix[c] as number;
    writeTail(bytes, o, c, corners, layout);
  }
  return {
    ...lattice,
    corners: bytes,
    stride,
    tone: { low: dark, span },
    hasShare: share !== undefined,
    hasPalettes: palettes !== undefined,
    ...(flex === undefined ? {} : { hasFlex: true }),
  };
}
