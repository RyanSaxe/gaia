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
