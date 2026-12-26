// Things where they stand in the world. The page's shaders do the same with what
// is drawn there.

import { PER_MARK } from "@gaia/forms";
import { type Vec3, smooth } from "@gaia/numbers";
import { Box } from "./box.ts";
import { fromHalf, toHalf, toSigned } from "./codes.ts";
import type { Blend } from "./countries.ts";
import type { Strokes } from "./marks.ts";
import type { Use } from "./placements.ts";
import { type Skin, ballOf } from "./skins.ts";

/** A place that a thing stands at. */
export interface Stand {
  readonly at: Vec3;
  readonly yaw: number;
  readonly scale: number;
  /** The slope of the ground toward x and toward z. */
  readonly lean: readonly [x: number, z: number];
  /** The height up to which it leans with that slope, if it doesn't do so as a whole. */
  readonly drape?: number;
  readonly colors?: Blend;
}

type Quaternion = readonly [x: number, y: number, z: number, w: number];

const ofLength1 = (q: Quaternion): Quaternion => {
  const long = Math.hypot(...q) || 1;
  return q.map((v) => v / long) as unknown as Quaternion;
};

/** A turn after the thing itself was turned by `yaw`. */
function turned(turn: Use["turn"], yaw: number): Quaternion {
  const [x, y, z, w] =
    typeof turn === "number"
      ? ([0, Math.sin(turn * 0.5), 0, Math.cos(turn * 0.5)] as const)
      : ofLength1(turn);
  const [s, c] = [Math.sin(yaw * 0.5), Math.cos(yaw * 0.5)];
  return ofLength1([
    c * x + s * z,
    c * y + s * w,
    c * z - s * x,
    c * w - s * y,
  ]);
}

/** Moves places and ways of a thing to where it stands. */
export class Move {
  readonly #stand: Stand;
  readonly #cos: number;
  readonly #sin: number;

  constructor(stand: Stand) {
    this.#stand = stand;
    this.#cos = Math.cos(stand.yaw);
    this.#sin = Math.sin(stand.yaw);
  }

  way([x, y, z]: Vec3): Vec3 {
    const [c, s] = [this.#cos, this.#sin];
    return [x * c + z * s, y, -x * s + z * c];
  }

  place([lx, ly, lz]: Vec3): Vec3 {
    const { at, scale, lean, drape } = this.#stand;
    const [c, s] = [this.#cos, this.#sin];
    const x = (lx * c + lz * s) * scale;
    const z = (-lx * s + lz * c) * scale;
    let y = ly * scale;
    if (lean[0] !== 0 || lean[1] !== 0) {
      const left = drape === undefined ? 1 : 1 - smooth(0, drape * scale, y);
      y += (lean[0] * x + lean[1] * z) * left;
    }
    return [x + at[0], y + at[1], z + at[2]];
  }

  /** Marks as painted, as they are where the thing stands. */
  strokes({ count, numbers: from }: Strokes): Strokes {
    const numbers = from.slice();
    const three = (o: number): Vec3 => [
      from[o] as number,
      from[o + 1] as number,
      from[o + 2] as number,
    ];
    for (let o = 0; o < count * PER_MARK; o += PER_MARK) {
      numbers.set(this.place(three(o)), o);
      numbers.set(this.way(three(o + 4)), o + 4);
      numbers.set(this.way(three(o + 8)), o + 8);
      for (const size of [3, 7, 17]) {
        numbers[o + size] = (from[o + size] as number) * this.#stand.scale;
      }
    }
    return { count, numbers };
  }

  /** A surface as it is where the thing stands, in the thing's colors. */
  skin(skin: Skin): Skin {
    const { count, stride, style } = skin;
    const corners = skin.corners.slice();
    const view = new DataView(corners.buffer);
    const box = new Box();
    for (let o = 0; o < corners.length; o += stride) {
      const float = (k: number): number => view.getFloat32(o + k * 4, true);
      const place = this.place([float(0), float(1), float(2)]);
      const byte = (k: number): number => view.getInt8(o + 12 + k) / 127;
      const way = this.way([byte(0), byte(1), byte(2)]);
      for (const a of [0, 1, 2] as const) {
        view.setFloat32(o + a * 4, place[a], true);
        view.setInt8(o + 12 + a, toSigned(way[a]));
      }
      box.hold(...place);
      if (style.shift === 0) continue;
      const tone = fromHalf(view.getUint16(o + 16, true)) + style.shift;
      view.setUint16(o + 16, toHalf(tone), true);
    }
    const { colors } = this.#stand;
    return {
      ...skin,
      style: { ...style, shift: 0 },
      corners,
      ball: ballOf(box, 1),
      low: box.low,
      high: box.high,
      ...(colors && {
        mixes: Float32Array.from({ length: count * 3 }, (_, i) =>
          Number(colors[i % 3]),
        ),
      }),
    };
  }

  /** A use of a part, as it is where the thing stands. It takes the thing's colors. */
  use(use: Use): Use {
    const { scale, yaw, colors } = this.#stand;
    const { p, turn, size, mark = size, light, sag = 0, stem = 0 } = use;
    return {
      ...use,
      p: this.place(p),
      turn: turned(turn, yaw),
      size: size * scale,
      mark: mark * scale,
      ...(light && { light: this.way(light) }),
      sag: sag / Math.max(1e-4, scale),
      stem: stem * scale,
      ...(colors && { colors }),
    };
  }
}
