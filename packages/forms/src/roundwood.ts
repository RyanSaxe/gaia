// Round wood that somebody cut: poles, rails, rods and laths.

import type { Vec3 } from "@gaia/numbers";
import type { Line } from "./lines.ts";
import type { Solids } from "./paint/solids.ts";
import { Surface } from "./surface.ts";
import { type Tube, tubeOf } from "./tube.ts";

/** How much lighter wood is where it is cut. */
const CUT = 0.07;

interface Roundwood extends Tube {
  readonly line: Line;
  /** Half its thickness a share of the way along. */
  readonly radius: (t: number) => number;
  readonly row: number;
  readonly tone: number;
  /** What a place on its skin adds to the tone, by the way it faces and by its number. */
  readonly lit?: (n: Vec3, i: number) => number;
}

/** The cut faces at both ends of a tube with so many sides. */
function endsOf(body: Surface, sides: number): Surface {
  const fan = (first: number, isTurned: boolean): Vec3[] =>
    Array.from({ length: sides - 2 }, (_, i) => {
      const [a, b, c] = [0, i + 1, i + 2].map((k) => body.place(first + k)) as [
        Vec3,
        Vec3,
        Vec3,
      ];
      return isTurned ? [a, c, b] : [a, b, c];
    }).flat();
  const corners = [...fan(0, true), ...fan(body.count - sides, false)];
  return Surface.of(
    corners,
    corners.map((_, i) => i),
  );
}

/** Lays round wood with both its ends closed. A tube by itself is open, as fits what grows: its ends lie in the ground or among leaves. */
export function layRoundwood(wood: Solids, asked: Roundwood): void {
  const { line, radius, row, tone, lit, sides = 8, ...how } = asked;
  const body = tubeOf(line, radius, { sides, ...how });
  const shifts =
    lit && Array.from({ length: body.count }, (_, i) => lit(body.normal(i), i));
  const { positions, normals, index } = body;
  const skin = new Surface(
    positions,
    normals,
    index,
    shifts && Float32Array.from(shifts),
  );
  wood.add(skin, row, tone);
  wood.add(endsOf(body, sides), row, tone + CUT);
}
