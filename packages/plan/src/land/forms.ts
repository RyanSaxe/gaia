// Landforms: what each region's land does on top of its broad height.
//
// Land is for walking and for looking out over, so nearly all of it is easier
// than one in six, and height is spent in few places. Where it is steep it is a
// cliff, a clean face with a turf lip above and open ground below, and never a
// long tiring slope.

import { clamp, fbm, lerp, noise, smooth } from "@gaia/numbers";
import type { Landform } from "../character.ts";

/** Meters up or down. */
export interface Rise {
  /** Ground a home, a tree or a path can stand on. */
  readonly gentle: number;
  /** A cliff. */
  readonly crag: number;
}

export interface Spot {
  /** Already shifted by the world's seed. */
  readonly x: number;
  readonly z: number;
  /** The broad height, and how steeply it climbs here. */
  readonly base: number;
  readonly slope: number;
  /** How deep in the region this is: 0.5 at its border, 1 well inside. */
  readonly share: number;
  /** The scale of heights in this world. */
  readonly tall: number;
  /** How near this is to a home, a way or a tree, 0 to 1. No cliff stands there. */
  readonly quiet: number;
}
type Form = (at: Spot) => Rise;

const FLAT: Rise = { gentle: 0, crag: 0 };

/** Steps along the lines of equal height: flat treads `rise` apart, each with a riser `wide` meters across. Zero on average. */
function steps(h: number, rise: number, wide: number, slope: number): number {
  const steep = Math.min(0.95, Math.max(0.05, (wide * slope) / rise));
  const t = h / rise;
  const f = t - Math.floor(t);
  return rise * (smooth(0.5 - steep / 2, 0.5 + steep / 2, f) - f);
}

/** Round hilltops with creases between them: the shape grass gives to chalk. */
const round = (t: number): number =>
  Math.sin(Math.min(1, Math.max(0, (t - 0.2) / 0.62)) * Math.PI * 0.5) ** 1.3;

const raised = (gentle: number, by: Rise): Rise => ({
  gentle: gentle + by.gentle,
  crag: by.crag,
});

/** Meters before and behind a scarp's line over which its rise is spent where no cliff may stand. Over fewer, the slope that takes a tall cliff's place would itself be tiring, and a yard cut into it would need a wall. */
const APPROACH = 23;

interface Scarp {
  /** Meters from one bend of its line to the next. */
  readonly wave: number;
  readonly high: number;
  readonly off: number;
  /** How seldom there is one, 0 to 1. */
  readonly rare: number;
}

/** Local hill swells grow more slowly than broad elevation on huge worlds so walking grades stay gentle. */
const localTall = (tall: number): number =>
  tall <= 1 ? tall : 1 + 0.45 * (tall - 1);

/**
 * The land climbs in one face along a wandering line and sinks back behind it
 * over a long easy fall. The line is where a slow noise crosses its middle. The
 * face is measured in true meters from it, so it is as clean at every bend, and
 * the fall behind follows the noise itself, so the hill has a broad back and is
 * never a fin. Along the line it rises and runs out over many strides. In a small
 * world, whose hills are lower, it is lower in the same measure.
 */
function scarp(
  { x, z, tall, quiet }: Spot,
  { wave, high, off, rare }: Scarp,
): Rise {
  const u = x / wave + off;
  const v = z / wave - off;
  const e = 0.02;
  const n = noise(u, v);
  const g = Math.max(
    0.004,
    Math.hypot(noise(u + e, v) - n, noise(u, v + e) - n) / e / wave,
  );
  const d = (n - 0.5) / g + 1.1 * (noise(x / 7 + off, z / 7) - 0.5);
  const lift = clamp(tall / 0.85, 0, 1.3);
  const approach = APPROACH * Math.max(1, lift);
  if (d < -approach) return FLAT;
  const all =
    high *
    lift *
    smooth(rare - 0.08, rare + 0.26, noise(x / 74 + off * 3, z / 74 + 7));
  if (all < 0.02) return FLAT;
  // Near people the face sinks to a low bank, and the slope takes over the rest of the rise, so nothing stands in a pit or on a mound.
  const own = all * (1 - quiet);
  const h = own * (1 + 0.45 * smooth(3.4, 5.5, own));
  // A face too low to be a cliff lies back as a turf bank one can walk up. A turfed ledge breaks a tall one, at a height that changes along the way.
  const wall = smooth(4.6, 5.8, h);
  const wide = lerp(3 + 3.4 * h, 1.4 + 0.34 * h, wall);
  const t = clamp((d + 0.4) / wide);
  const shelf = 0.35 + 0.3 * noise(x / 12 + off, z / 12 + 31);
  const ledged =
    t < 0.5
      ? shelf * smooth(0, 0.34, t)
      : shelf + (1 - shelf) * smooth(0.62, 1, t);
  const behind = 1 - 0.65 * smooth(0.52, 0.86, n);
  const slope = smooth(-approach, approach - 3, d) * behind;
  return {
    gentle: all * slope,
    crag: h * (lerp(smooth(0, 1, t), ledged, wall) * behind - slope),
  };
}

export const FORMS: Readonly<Record<Landform, Form>> = {
  // Low and wide, with old dry channels and long swells no higher than a knee.
  "river-flats": ({ x, z }) => {
    const old = Math.abs(noise(x / 58, z / 58) - 0.5);
    return {
      gentle:
        0.7 * (fbm(x / 44, z / 60, 2) - 0.5) - 0.4 * smooth(0.09, 0.02, old),
      crag: 0,
    };
  },
  // Broad round hills, one behind another, with dry combes between them. Here and there chalk shows in a low face.
  "rolling-downs": (at) => {
    const { x, z, share, tall } = at;
    const u = x * 0.8 + z * 0.6;
    const v = z * 0.8 - x * 0.6;
    const hills = 4.4 * (round(noise(u / 84, v / 60)) - 0.62);
    const swells = 0.7 * (noise(u / 31 + 5, v / 27) - 0.5);
    return raised(
      localTall(tall) * share * (hills + swells),
      scarp(at, { wave: 120, high: 2.4, off: 3.1, rare: 0.62 }),
    );
  },
  // A deep hollow: its floor falls away, and mossy ledges stand round its sides.
  "sunk-dell": (at) => {
    const { x, z, share, tall } = at;
    const side = smooth(0.15, 0.5, share) * smooth(1, 0.7, share);
    return raised(
      -2.6 * localTall(tall) * smooth(0.4, 1, share) +
        side * 1.3 * (noise(x / 29, z / 29) - 0.45) +
        0.4 * (fbm(x / 17, z / 17, 2) - 0.5),
      scarp(at, { wave: 80, high: 4.4, off: 5.7, rare: 0.42 }),
    );
  },
  // A hillside in broad steps, each a good many strides wide, with slumped turf risers between them.
  "stepped-terraces": ({ x, z, base, slope }) => ({
    gentle:
      0.85 * steps(base + 0.9 * (noise(x / 48, z / 48) - 0.5), 1.5, 9, slope),
    crag: 0,
  }),
  // High moor: a long back of land with peat hollows, and here and there an edge of gritstone.
  "long-ridge": (at) => {
    const { x, z, share, tall } = at;
    const back = 1 - Math.abs(2 * noise(x / 130, z / 130 + 7) - 1);
    return raised(
      localTall(tall) * share * 3 * (back * back - 0.4) +
        0.9 * (fbm(x / 36, z / 36, 2) - 0.5),
      scarp(at, { wave: 140, high: 8, off: 9.2, rare: 0.32 }),
    );
  },
  // Broken summits: tall faces, one above another, that rise out of the turf where the land is highest.
  "stone-tor": (at) => {
    const { x, z, share, tall } = at;
    const high = smooth(0.35, 0.85, share);
    const a = scarp(at, { wave: 140, high: 10.5, off: 1.7, rare: 0.2 });
    const b = scarp(at, { wave: 110, high: 2.6, off: 12.4, rare: 0.52 });
    const swells =
      2.4 * (noise(x / 52, z / 52 + 11) - 0.45) +
      0.7 * (fbm(x / 27, z / 27, 2) - 0.5);
    return {
      gentle: high * (a.gentle + b.gentle) + localTall(tall) * high * swells,
      crag: high * (a.crag + b.crag),
    };
  },
};
