import { TAU, type Vec3, dot, smooth } from "@gaia/numbers";
import { type Line, pointOn, wayOn } from "./lines.ts";
import { SUN } from "./paint/light.ts";
import type { Rings } from "./paint/solids.ts";
import { normalized } from "./paint/turns.ts";
import { skinned } from "./rings.ts";
import { Surface } from "./surface.ts";
import { Vector3 } from "./three.ts";

/** The way to the sun over the ground. */
const SUN_SIDE = normalized([SUN[0], 0, SUN[2]]);

/** Light thrown back by the grass, so the shaded side of wood is a cool green gray and never black. `side` is the way to the sun over the ground. */
export const bounce = (n: Vec3, side = SUN_SIDE): number =>
  0.11 * smooth(0.25, -0.75, dot(n, side)) + 0.03 * smooth(0.2, -0.9, n[1]);

export interface Skin {
  /** Places round it. */
  readonly sides?: number;
  /** Where a finished point goes instead, to spread roots or break an end. */
  readonly settle?: (p: Vec3, t: number, turn: number) => Vec3;
  /** Darker or lighter there. It is asked about the point before it is settled. */
  readonly tone?: (t: number, turn: number, p: Vec3) => number;
  /** The line this limb grows from and its thickness there. The light turns smoothly from one to the other, so no seam shows. */
  readonly joins?: {
    readonly line: Line;
    readonly at: number;
    readonly radius: number;
  };
  /** Whether it stands against the sky or the grass, as a rope or a bare limb does. Far off it grows paler where a twig among leaves is left out. */
  readonly free?: boolean;
}

export interface Limb {
  readonly surface: Surface;
  readonly rings: Rings;
}

/** Bends the light on a limb toward that of the one it grows from. */
function turnedTo(
  { to, way, radius }: NonNullable<Rings["joins"]>,
  points: readonly Vec3[],
  surface: Surface,
): Surface {
  const normals = Float32Array.from(surface.normals);
  const [from, along] = [new Vector3(...to), new Vector3(...way)];
  for (const [i, point] of points.entries()) {
    const p = new Vector3(...point).sub(from);
    p.addScaledVector(along, -p.dot(along));
    const share = smooth(2.6, 0.9, p.length() / radius) * 0.85;
    if (share <= 0) continue;
    new Vector3(...surface.normal(i))
      .lerp(p.normalize(), share)
      .normalize()
      .toArray(normals, i * 3);
  }
  return new Surface(surface.positions, normals, surface.index, surface.tone);
}

/** Adds the light that the grass throws back. */
const bounced = (surface: Surface): Surface =>
  new Surface(
    surface.positions,
    surface.normals,
    surface.index,
    surface.tone?.map((tone, i) => tone + bounce(surface.normal(i))),
  );

/** A round limb along a line. `radius` is how thick it is a share `t` of the way along, at an angle round it. */
export function limbOf(
  line: Line,
  radius: (t: number, turn: number) => number,
  {
    sides = 8,
    settle = (p): Vec3 => p,
    tone = (): number => 0,
    joins,
    free = false,
  }: Skin = {},
): Limb {
  const own: number[] = [];
  const { points, index } = skinned(
    line,
    sides,
    [0.31, 0.12, 0.94],
    (t, { at, a, b }) =>
      (s): Vec3 => {
        const turn = (s / sides) * TAU;
        const k = radius(t, turn);
        const p = at
          .clone()
          .addScaledVector(a, Math.cos(turn) * k)
          .addScaledVector(b, Math.sin(turn) * k)
          .toArray();
        own.push(tone(t, turn, p));
        return settle(p, t, turn);
      },
  );
  const bare = Surface.of(points, index, own);
  const rings = { count: line.length, sides, bounce: true, free, line };
  if (joins === undefined) return { surface: bounced(bare), rings };
  const parent = {
    to: pointOn(joins.line, joins.at),
    way: wayOn(joins.line, joins.at),
    radius: joins.radius,
  };
  return {
    surface: bounced(turnedTo(parent, points, bare)),
    rings: { ...rings, joins: parent },
  };
}
