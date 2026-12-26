import { type Vec3, drawsFrom } from "@gaia/numbers";
import { skinned } from "./rings.ts";
import { Surface } from "./surface.ts";

export interface Tube {
  readonly sides?: number;
  /** Each ring is up to half of this share thicker or thinner than it was asked. */
  readonly uneven?: number;
  readonly seed?: number;
}

/** A round thing along a line, open at both ends, as thick as `radius` says a share of the way along. */
export function tubeOf(
  line: readonly Vec3[],
  radius: (t: number) => number,
  { sides = 8, uneven = 0.1, seed = 1 }: Tube = {},
): Surface {
  const draw = drawsFrom(seed);
  const { points, index } = skinned(
    line,
    sides,
    [0.9, 0.1, 0.3],
    (t, { at, a, b }) => {
      const k = radius(t) * (1 + (draw() - 0.5) * uneven);
      return (s): Vec3 => {
        const h = (s / sides) * 6.28318;
        return a
          .clone()
          .multiplyScalar(Math.cos(h) * k)
          .addScaledVector(b, Math.sin(h) * k)
          .add(at)
          .toArray();
      };
    },
  );
  return Surface.of(points, index);
}
