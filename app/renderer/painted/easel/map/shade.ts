// The floor of the woods on the map. The world casts shadows only round the one who
// walks in it, and the map is seen from hundreds of meters up. There the grass would
// shine bright between the crowns, and since those are flat and run into one another
// sideways, a wood would read as rows of trees. So the map lays the shade itself.

import { clamp, smooth } from "@gaia/numbers";
import { type Eye, type HeightAt, projection } from "./eye.ts";
import {
  type Coarse,
  type Kept,
  type Pixels,
  between,
  lightnessAt,
} from "./pixels.ts";

/** Meters between the spots of ground that are asked for their height. */
const HEIGHTS = 2;
/** How dark full shade is on red, green and blue: cooler, never black. */
const DARK = [0.56, 0.68, 0.72] as const;

/** A tree: the radius of its crown and its height in meters. */
export interface Crown {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly tall: number;
}

/** Values over the ground, with points at even distances from a corner. */
interface Ground {
  readonly x: number;
  readonly z: number;
  readonly columns: number;
  readonly rows: number;
  readonly step: number;
  readonly values: Float32Array;
}

/** How dark the ground lies in the shade of crowns, 0 to 1. The shade falls a little to the side that is away from the sun, and still touches the tree, or it would be a dark spot in the meadow. */
function shadeOnGround(
  trees: readonly Crown[],
  sun: readonly [number, number, number],
  step: number,
): Ground {
  const cast = trees.map(({ x, z, radius, tall }) => ({
    x: x - sun[0] * 0.3 * tall,
    z: z - sun[2] * 0.3 * tall,
    radius,
  }));
  const x = Math.min(...cast.map((t) => t.x - t.radius)) - step;
  const z = Math.min(...cast.map((t) => t.z - t.radius)) - step;
  const right = Math.max(...cast.map((t) => t.x + t.radius));
  const far = Math.max(...cast.map((t) => t.z + t.radius));
  const columns = Math.ceil((right - x) / step) + 2;
  const rows = Math.ceil((far - z) / step) + 2;
  const light = new Float32Array(columns * rows).fill(1);
  for (const tree of cast) {
    const first = Math.max(0, Math.floor((tree.x - tree.radius - x) / step));
    const top = Math.max(0, Math.floor((tree.z - tree.radius - z) / step));
    for (let j = top; j < rows && z + j * step < tree.z + tree.radius; j++) {
      for (let i = first; x + i * step < tree.x + tree.radius; i++) {
        const off = Math.hypot(x + i * step - tree.x, z + j * step - tree.z);
        const at = j * columns + i;
        light[at] =
          (light[at] as number) *
          (1 - 0.9 * smooth(1, 0.45, off / tree.radius));
      }
    }
  }
  const values = light.map((v) => 1 - v);
  return { x, z, columns, rows, step, values };
}

/** Asks for heights at every so many points of a ground, and gives them between those. */
function heightsOver(
  { x, z, columns, rows, step }: Ground,
  height: HeightAt,
): (i: number, j: number) => number {
  const per = Math.round(HEIGHTS / step);
  const wide = Math.ceil(columns / per) + 1;
  const high = Math.ceil(rows / per) + 1;
  const known = Float32Array.from({ length: wide * high }, (_, k) =>
    height(x + (k % wide) * HEIGHTS, z + Math.floor(k / wide) * HEIGHTS),
  );
  return (i, j) => {
    const [a, b] = [Math.floor(i / per), Math.floor(j / per)];
    return between(known, wide, i / per - a, j / per - b, b * wide + a);
  };
}

/** Each spot takes its neighbors in, so none is left out between two. */
function meanAround(
  sum: Float32Array,
  weight: Float32Array,
  width: number,
  height: number,
): Float32Array {
  const out = new Float32Array(width * height);
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      let [total, share] = [0, 0];
      for (let k = 0; k < 9; k++) {
        const [x, y] = [i + (k % 3) - 1, j + Math.floor(k / 3) - 1];
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        total += sum[y * width + x] as number;
        share += weight[y * width + x] as number;
      }
      if (share > 0) out[j * width + i] = total / share;
    }
  }
  return out;
}

/** How deep each spot of the picture lies in the shade of trees, 0 to 1. `sun` is the way toward it. */
export function floorShade(
  trees: readonly Crown[],
  height: HeightAt,
  sun: readonly [number, number, number],
  {
    eye,
    form,
    columns,
    rows,
  }: {
    readonly eye: Eye;
    readonly form: number;
    /** How many spots the picture is divided into. */
    readonly columns: number;
    readonly rows: number;
  },
): Coarse {
  const sum = new Float32Array(columns * rows);
  const shade = { width: columns, height: rows };
  if (trees.length === 0) return { ...shade, values: sum };
  const see = projection(eye, form);
  const nearest = Math.max(
    ...trees.map(({ x, z }) => {
      const { deep, meter } = see(x, height(x, z), z);
      return deep > 1 ? meter * rows : 0;
    }),
  );
  // The points on the ground lie closer than the picture's own even where it is nearest.
  const step = HEIGHTS / Math.max(1, Math.ceil((HEIGHTS * nearest) / 0.7));
  const ground = shadeOnGround(trees, sun, step);
  const heightAt = heightsOver(ground, height);
  const weight = new Float32Array(columns * rows);
  const lay = (x: number, y: number, dark: number, share: number): void => {
    if (x < 0 || y < 0 || x >= columns || y >= rows) return;
    const at = y * columns + x;
    sum[at] = (sum[at] as number) + dark * share;
    weight[at] = (weight[at] as number) + share;
  };
  for (let j = 0; j < ground.rows; j++) {
    for (let i = 0; i < ground.columns; i++) {
      const { u, v, deep } = see(
        ground.x + i * step,
        heightAt(i, j),
        ground.z + j * step,
      );
      if (deep < 1) continue;
      const dark = ground.values[j * ground.columns + i] as number;
      const [x, y] = [u * columns - 0.5, v * rows - 0.5];
      const [left, top] = [Math.floor(x), Math.floor(y)];
      const [right, down] = [x - left, y - top];
      lay(left, top, dark, (1 - right) * (1 - down));
      lay(left + 1, top, dark, right * (1 - down));
      lay(left, top + 1, dark, (1 - right) * down);
      lay(left + 1, top + 1, dark, right * down);
    }
  }
  return { ...shade, values: meanAround(sum, weight, columns, rows) };
}

/** How far two pictures differ at a pixel, 0 to 255. */
const apart = (
  one: Uint8ClampedArray,
  other: Uint8ClampedArray,
  at: number,
): number =>
  Math.max(
    Math.abs((one[at] as number) - (other[at] as number)),
    Math.abs((one[at + 1] as number) - (other[at + 1] as number)),
    Math.abs((one[at + 2] as number) - (other[at + 2] as number)),
  );

/** Darkens the open ground of a picture where it lies in shade. `bare` is the same view without leaves: where both are alike, one looks past the crowns. */
export function layShade(
  { data, width, height }: Pixels,
  bare: Pixels,
  shade: Coarse,
  kept: Kept = () => 0,
): void {
  const [perX, perY] = [width / shade.width, height / shade.height].map(
    Math.ceil,
  ) as [number, number];
  for (let j = 0; j < height; j++) {
    const y = clamp((j + 0.5) / perY - 0.5, 0, shade.height - 1.001);
    const top = Math.floor(y);
    for (let i = 0; i < width; i++) {
      const x = clamp((i + 0.5) / perX - 0.5, 0, shade.width - 1.001);
      const left = Math.floor(x);
      const first = top * shade.width + left;
      const deep = between(shade.values, shade.width, x - left, y - top, first);
      if (deep < 0.01) continue;
      const at = (j * width + i) * 4;
      const leaves = apart(data, bare.data, at);
      const dark = deep * smooth(12, 2, leaves) * (1 - kept(i, j));
      for (let c = 0; c < 3; c++) {
        const most = 1 - (DARK[c] as number);
        data[at + c] = (data[at + c] as number) * (1 - dark * most);
      }
    }
  }
}

/** Blurs numbers over a picture with three passes of a running mean, which is close to a bell. */
export function blurred(
  from: Float32Array,
  width: number,
  height: number,
  sigma: number,
): Float32Array {
  const reach = Math.max(1, Math.round(sigma));
  let now = Float32Array.from(from);
  let next = new Float32Array(width * height);
  /** One pass over lines of `length` numbers, `along` from one to the next. */
  const pass = (
    lines: number,
    length: number,
    across: number,
    along: number,
  ): void => {
    for (let line = 0; line < lines; line++) {
      const at = (i: number): number =>
        now[line * across + clamp(i, 0, length - 1) * along] as number;
      let sum = 0;
      for (let i = -reach; i <= reach; i++) sum += at(i);
      for (let i = 0; i < length; i++) {
        next[line * across + i * along] = sum / (2 * reach + 1);
        sum += at(i + reach + 1) - at(i - reach);
      }
    }
    [now, next] = [next, now];
  };
  for (let i = 0; i < 3; i++) {
    pass(height, width, width, 1);
    pass(width, height, 1, width);
  }
  return now;
}

/**
 * Holds a wood together as one mass, as a painter would. From the air each crown has a light top and a dark foot, and
 * hundreds of them side by side make stripes. So light and dark at the scale of a crown grow calmer where it is wooded.
 * Single leaves and the wood as a whole stay as they are, and so does all that stands out strongly, such as a tree in
 * flower. `crown` is the radius of a usual one in pixels.
 */
export function calmWoods(
  { data, width, height }: Pixels,
  shade: Coarse,
  crown: number,
  kept: Kept = () => 0,
): void {
  const per = Math.ceil(width / shade.width);
  const wooded = blurred(shade.values, shade.width, shade.height, crown / per);
  const light = new Float32Array(width * height);
  for (let i = 0; i < light.length; i++) light[i] = lightnessAt(data, i * 4);
  const fine = blurred(light, width, height, 0.2 * crown);
  const broad = blurred(light, width, height, 1.1 * crown);
  for (let j = 0; j < height; j++) {
    const row = Math.min(shade.height - 1, Math.floor(j / per)) * shade.width;
    for (let i = 0; i < width; i++) {
      const column = Math.min(shade.width - 1, Math.floor(i / per));
      const wood = smooth(0.35, 0.65, wooded[row + column] as number);
      const much = wood * (1 - kept(i, j));
      if (much === 0) continue;
      const at = j * width + i;
      const off = (fine[at] as number) - (broad[at] as number);
      const calmer = (0.85 * off) / (1 + (off / 22) ** 4);
      const own = Math.max(1, light[at] as number);
      const share = Math.max(0, own - much * calmer) / own;
      for (let c = 0; c < 3; c++) {
        data[at * 4 + c] = (data[at * 4 + c] as number) * share;
      }
    }
  }
}
