// Smooth noise from 0 to 1, always the same for the same place. To vary it by
// seed, add a random offset to the place.

function hash2(x: number, y: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Eases with no jump in its bend, so ground made of it has no creases. */
const eased = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

/** One octave: swells about one unit wide. */
export function noise(x: number, y: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = eased(x - i);
  const v = eased(y - j);
  const a = hash2(i, j);
  const b = hash2(i + 1, j);
  const c = hash2(i, j + 1);
  const d = hash2(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Several octaves. Its values gather between 0.25 and 0.75, so cut it near 0.5. */
export function fbm(x: number, y: number, octaves: number): number {
  let weight = 0.5;
  let sum = 0;
  let total = 0;
  let u = x;
  let v = y;
  for (let i = 0; i < octaves; i++) {
    sum += weight * noise(u, v);
    total += weight;
    weight *= 0.5;
    const turned = u * 1.6 - v * 1.2 + 17.3;
    v = u * 1.2 + v * 1.6 + 5.1;
    u = turned;
  }
  return sum / total;
}

/** For each point along a side of a sheet the two swells it lies between, and how far it is on its way to the second. */
interface Along {
  readonly first: Uint32Array;
  readonly second: Uint32Array;
  readonly share: Float64Array;
}

function alongSide(size: number, from: number, period: number): Along {
  const places = Array.from(
    { length: size },
    (_, i) => (i / size + from) * period,
  );
  return {
    first: Uint32Array.from(places, (x) => Math.floor(x) % period),
    second: Uint32Array.from(places, (x) => (Math.floor(x) + 1) % period),
    share: Float64Array.from(places, (x) => eased(x - Math.floor(x))),
  };
}

/** Adds one octave to a sheet, `period` swells each way. */
function addSwells(
  sheet: Float64Array,
  size: number,
  { from, period, weight }: { from: number; period: number; weight: number },
): void {
  const heights = Float64Array.from({ length: period * period }, (_, k) =>
    hash2(k % period, Math.floor(k / period)),
  );
  const across = alongSide(size, from, period);
  const up = alongSide(size, 0, period);
  for (let j = 0; j < size; j++) {
    const low = (up.first[j] as number) * period;
    const high = (up.second[j] as number) * period;
    const v = up.share[j] as number;
    for (let i = 0; i < size; i++) {
      const left = across.first[i] as number;
      const right = across.second[i] as number;
      const u = across.share[i] as number;
      const a = heights[low + left] as number;
      const b = heights[low + right] as number;
      const c = heights[high + left] as number;
      const d = heights[high + right] as number;
      const at = j * size + i;
      sheet[at] =
        (sheet[at] as number) +
        weight * (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v);
    }
  }
}

/** A square sheet of noise of several octaves, `size` points each way, that can be laid side by side without a seam. `swells` lie along each side of it, and `from` says how many sheets off it begins. */
export function tiledFbm(
  size: number,
  octaves: number,
  swells: number,
  from = 0,
): Float64Array {
  const sheet = new Float64Array(size * size);
  let weight = 0.5;
  let total = 0;
  for (let octave = 0; octave < octaves; octave++) {
    addSwells(sheet, size, { from, period: swells * 2 ** octave, weight });
    total += weight;
    weight *= 0.5;
  }
  return sheet.map((sum) => sum / total);
}

/** Noise through a solid, for things seen from every side: no direction is stretched. */
const noise3 = (x: number, y: number, z: number): number =>
  (noise(x + 0.31 * z, y + 0.57 * z) +
    noise(y * 0.93 + 41.7, z + 0.43 * x) +
    noise(z * 0.97 + 17.1, x * 1.03 - 0.37 * y + 73.9)) /
  3;

/** Several octaves of noise through a solid. */
export function fbm3(x: number, y: number, z: number, octaves: number): number {
  let weight = 0.5;
  let sum = 0;
  let total = 0;
  let [u, v, w] = [x, y, z];
  for (let i = 0; i < octaves; i++) {
    sum += weight * noise3(u, v, w);
    total += weight;
    weight *= 0.5;
    u = u * 2.03 + 11.3;
    v = v * 2.01 + 5.9;
    w = w * 1.98 + 23.1;
  }
  return sum / total;
}

/** A fixed random number, 0 to 1, for the whole-number place that holds a point. */
export const speckle = (x: number, y: number): number =>
  hash2(Math.floor(x), Math.floor(y));
