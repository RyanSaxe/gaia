// What a painter's eye does with a small picture: blurs it, sees it as flat shapes, and
// finds which way its borders run.

export interface Grid {
  readonly width: number;
  readonly height: number;
}

/** How light every spot is. */
export function greyOf(colors: Float32Array): Float32Array {
  const grey = new Float32Array(colors.length / 3);
  for (let i = 0; i < grey.length; i++) {
    grey[i] =
      0.3 * (colors[i * 3] as number) +
      0.59 * (colors[i * 3 + 1] as number) +
      0.11 * (colors[i * 3 + 2] as number);
  }
  return grey;
}

/** One row or column of a raster: its first value, how far apart they lie, and how many there are. */
interface Run {
  readonly from: number;
  readonly step: number;
  readonly count: number;
}

/** The mean over `reach` values to both sides, in place. */
function meanAlong(
  values: Float32Array,
  { from, step, count }: Run,
  reach: number,
  line: Float32Array,
): void {
  const share = 1 / (2 * reach + 1);
  const last = count - 1;
  let sum = (values[from] as number) * (reach + 1);
  for (let i = 1; i <= reach; i++) {
    sum += values[from + Math.min(last, i) * step] as number;
  }
  for (let i = 0; i < count; i++) {
    line[i] = sum * share;
    sum +=
      (values[from + Math.min(last, i + reach + 1) * step] as number) -
      (values[from + Math.max(0, i - reach) * step] as number);
  }
  for (let i = 0; i < count; i++) values[from + i * step] = line[i] as number;
}

/** A soft blur in place. `depth` values lie side by side for every spot. */
export function blur(
  values: Float32Array,
  { width, height }: Grid,
  depth: number,
  sigma: number,
): Float32Array {
  const reach = Math.max(1, Math.round(sigma * 0.94));
  const line = new Float32Array(Math.max(width, height));
  const row = width * depth;
  // Three means one after the other come close to a bell curve.
  for (let pass = 0; pass < 3; pass++) {
    for (let c = 0; c < depth; c++) {
      for (let y = 0; y < height; y++) {
        const run = { from: y * row + c, step: depth, count: width };
        meanAlong(values, run, reach, line);
      }
      for (let x = 0; x < width; x++) {
        const run = { from: x * depth + c, step: row, count: height };
        meanAlong(values, run, reach, line);
      }
    }
  }
  return values;
}

/** A blurred copy. */
export const blurred = (
  values: ArrayLike<number>,
  grid: Grid,
  depth: number,
  sigma: number,
): Float32Array => blur(Float32Array.from(values), grid, depth, sigma);

/** The sums of red, green, blue and their squares over all spots above and to the left. */
function sumsOf(colors: Float32Array, { width, height }: Grid): Float64Array {
  const across = width + 1;
  const sums = new Float64Array(across * (height + 1) * 4);
  for (let y = 0; y < height; y++) {
    let red = 0;
    let green = 0;
    let blue = 0;
    let squares = 0;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 3;
      const r = colors[i] as number;
      const g = colors[i + 1] as number;
      const b = colors[i + 2] as number;
      red += r;
      green += g;
      blue += b;
      squares += r * r + g * g + b * b;
      const above = (y * across + x + 1) * 4;
      const here = above + across * 4;
      sums[here] = (sums[above] as number) + red;
      sums[here + 1] = (sums[above + 1] as number) + green;
      sums[here + 2] = (sums[above + 2] as number) + blue;
      sums[here + 3] = (sums[above + 3] as number) + squares;
    }
  }
  return sums;
}

/** Seen with half closed eyes: flat shapes with clear borders. Of the four quarters round a spot the quietest one wins, so a border stays where it is (Kuwahara). */
export function flat(
  colors: Float32Array,
  grid: Grid,
  reach: number,
): Float32Array {
  const { width, height } = grid;
  const across = width + 1;
  const sums = sumsOf(colors, grid);
  const seen = new Float32Array(colors.length);
  const mean = [0, 0, 0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 3;
      let quietest = 1e9;
      for (let quarter = 0; quarter < 4; quarter++) {
        const right = quarter & 1;
        const below = quarter >> 1;
        const x0 = Math.max(0, x - reach * (1 - right));
        const x1 = Math.min(width, x + reach * right + 1);
        const y0 = Math.max(0, y - reach * (1 - below));
        const y1 = Math.min(height, y + reach * below + 1);
        const share = 1 / ((x1 - x0) * (y1 - y0));
        const a = (y0 * across + x0) * 4;
        const b = (y0 * across + x1) * 4;
        const c = (y1 * across + x0) * 4;
        const d = (y1 * across + x1) * 4;
        for (let k = 0; k < 4; k++) {
          mean[k] =
            ((sums[d + k] as number) -
              (sums[b + k] as number) -
              (sums[c + k] as number) +
              (sums[a + k] as number)) *
            share;
        }
        const [red, green, blue, squares] = mean as [
          number,
          number,
          number,
          number,
        ];
        const unrest = squares - red * red - green * green - blue * blue;
        if (unrest >= quietest) continue;
        quietest = unrest;
        seen[at] = red;
        seen[at + 1] = green;
        seen[at + 2] = blue;
      }
    }
  }
  return seen;
}

export interface Flow {
  /** The direction of the border next to every spot, as an angle. */
  readonly along: Float32Array;
  /** How clear it is, 0 to 1. */
  readonly sure: Float32Array;
}

/** Which way the borders of a raster run, seen over `sigma` spots. */
export function flow(values: Float32Array, grid: Grid, sigma: number): Flow {
  const { width, height } = grid;
  const count = width * height;
  const slopes = new Float32Array(count * 3);
  const at = (i: number): number => values[i] as number;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const upLeft = at(i - width - 1);
      const upRight = at(i - width + 1);
      const downLeft = at(i + width - 1);
      const downRight = at(i + width + 1);
      const dx =
        upRight + 2 * at(i + 1) + downRight - upLeft - 2 * at(i - 1) - downLeft;
      const dy =
        downLeft +
        2 * at(i + width) +
        downRight -
        upLeft -
        2 * at(i - width) -
        upRight;
      slopes[i * 3] = dx * dx;
      slopes[i * 3 + 1] = dy * dy;
      slopes[i * 3 + 2] = dx * dy;
    }
  }
  blur(slopes, grid, 3, sigma);
  const along = new Float32Array(count);
  const sure = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const xx = slopes[i * 3] as number;
    const yy = slopes[i * 3 + 1] as number;
    const xy = slopes[i * 3 + 2] as number;
    along[i] = 0.5 * Math.atan2(2 * xy, xx - yy) + Math.PI / 2;
    sure[i] = Math.sqrt((xx - yy) ** 2 + 4 * xy * xy) / (xx + yy + 1e-5);
  }
  return { along, sure };
}

/** Between two directions of a line, which has no front and no back. */
export const turned = (from: number, to: number, share: number): number =>
  Math.atan2(
    Math.sin(2 * from) * (1 - share) + Math.sin(2 * to) * share,
    Math.cos(2 * from) * (1 - share) + Math.cos(2 * to) * share,
  ) / 2;
