// When the marks of a crown join their parents. That is at three pixels up to 100
// meters, at four from 140 and at five from 300, for far off a crown is one tone and
// near by its edge is open. So further off a crown counts as further away than it is.

type Steps = readonly [near: number, middle: number, far: number];

/** Meters, and as how many each of them counts. */
const REAL: Steps = [100, 140, 300];
const COUNTED: Steps = [100, (140 * 4) / 3, 500];

const between = (
  v: number,
  [a, b]: readonly [number, number],
  [to, end]: readonly [number, number],
): number => to + ((v - a) * (end - to)) / (b - a);

function along(v: number, from: Steps, to: Steps): number {
  if (v <= from[0]) return v;
  if (v <= from[1]) {
    return between(v, [from[0], from[1]], [to[0], to[1]]);
  }
  if (v <= from[2]) {
    return between(v, [from[1], from[2]], [to[1], to[2]]);
  }
  return (v * to[2]) / from[2];
}

/** As how many meters a distance counts for a crown, and the other way round. */
export const counted = (meters: number): number => along(meters, REAL, COUNTED);
export const uncounted = (meters: number): number =>
  along(meters, COUNTED, REAL);

const step = (i: 1 | 2): string => {
  const [from, end] = [REAL[i === 1 ? 0 : 1], REAL[i]];
  const to = `${COUNTED[i === 1 ? 0 : 1].toFixed(3)}, ${COUNTED[i].toFixed(3)}`;
  return `if (d <= ${end.toFixed(1)}) return mix(${to}, (d - ${from.toFixed(1)})/${(end - from).toFixed(1)});`;
};

/** The same for a shader. */
export const COUNTED_TEXT = /* glsl */ `
float counted(float d) {
  if (d <= ${REAL[0].toFixed(1)}) return d;
  ${step(1)}
  ${step(2)}
  return d*${(COUNTED[2] / REAL[2]).toFixed(5)};
}
`;
