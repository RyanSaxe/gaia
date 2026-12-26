/** Six colors from shade to light, each as 0xrrggbb. */
export type Colors = readonly number[];

export const partsOf = (
  color: number,
): readonly [r: number, g: number, b: number] => [
  (color >> 16) & 255,
  (color >> 8) & 255,
  color & 255,
];

/** One color of three parts, each held between 0 and 255. */
export const joined = (parts: readonly number[]): number =>
  parts.reduce(
    (color, v) => (color << 8) | Math.max(0, Math.min(255, Math.round(v))),
    0,
  );

/** How bright three parts of a color look. */
export const brightness = ([r, g, b]: readonly number[]): number =>
  (r as number) * 0.3 + (g as number) * 0.59 + (b as number) * 0.11;

export const mixed = (from: number, to: number, share: number): number => {
  const other = partsOf(to);
  return joined(
    partsOf(from).map((v, k) => v + ((other[k] as number) - v) * share),
  );
};

/** How a ramp is carried into another country's light. */
export interface Leaning {
  /** What darks and lights turn toward, and how far. */
  readonly shade: number;
  readonly lit: number;
  readonly by: number;
  /** Scales what color is left. */
  readonly rich?: number;
}

/** Carries a ramp into another light and keeps how bright each step is, because every painter chose its tones against the garden's. */
export function leaned(
  colors: Colors,
  { shade, lit, by, rich = 1 }: Leaning,
): Colors {
  return colors.map((color, i) => {
    const own = partsOf(color);
    const light = brightness(own);
    const to = partsOf(mixed(shade, lit, i / (colors.length - 1)));
    const k = light / brightness(to);
    const turned = own
      .map((v, j) => v + ((to[j] as number) * k - v) * by)
      .map((v) => light + (v - light) * rich);
    const fix = light / brightness(turned);
    return joined(turned.map((v) => v * fix));
  });
}
