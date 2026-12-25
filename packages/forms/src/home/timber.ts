// The timbers of a home: the grain of planed ones, and old oak beams, dark, a
// little bowed and thinner toward one end.

import { type Draw, UP, gapOf, wobble } from "../beds/chance.ts";
import {
  type Vec3,
  add,
  along,
  cross,
  dot,
  drawsFrom,
  fbm,
  lerp,
  mix,
  noise,
  oneOf,
  scale,
  smooth,
  sub,
} from "@gaia/numbers";
import { coneOf, discOf } from "../bodies.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import type { Grain } from "../paint/solids.ts";
import { normalized } from "../paint/turns.ts";
import { tubeOf } from "../tube.ts";
import { GRAINS, GRAIN_LONG, HEWN } from "./fabric.ts";
import type { Joiner } from "./joiner.ts";
import { OUT } from "./laying.ts";
import type { Site } from "./site.ts";
import { outOf, placeIn, steps, turnFrom, wayIn } from "./space.ts";
import { oriented } from "./turns.ts";

/** Whether a plank is of planed wood, and large enough to show its grain. */
export const showsGrain = (row: number, wide: number, long: number): boolean =>
  (row === R.timber || row === R.white) && wide >= 0.075 && long >= 0.5;

/** Lays the grain a planed timber shows on the side that is looked at, in lengths along it. */
export const planed =
  ({ uses }: Site, draw: Draw): Grain =>
  ({ p, way, long, wide, row, tone, pose }) => {
    if (!showsGrain(row, wide, long)) return;
    const t = wayIn(pose, ...way);
    const out = outOf(pose);
    // A brace leans out of the frame it is built in.
    const n = normalized(along(out, t, -dot(out, t)));
    const middle = placeIn(pose, ...p);
    const count = Math.max(1, Math.round((long - 0.06) / 0.64));
    const size = long / (count * 0.64 + 0.06);
    const off = (width: number): number =>
      Math.abs(width - (wide * 100) / size);
    const own = GRAINS.reduce<(typeof GRAINS)[number]>(
      (a, b) => (off(b) < off(a) ? b : a),
      GRAINS[0],
    );
    const turns = [oriented(t, n), oriented(scale(t, -1), n)] as const;
    const spread = count > 1 ? count / (count - 1) : 0;
    for (let i = 0; i < count; i++) {
      const at = ((i + 0.5) / count - 0.5) * (long - GRAIN_LONG * size);
      uses.add(`grain ${own}`, draw, {
        p: along(middle, t, at * spread),
        turn: turns[draw() < 0.5 ? 0 : 1],
        size,
        mark: Math.min(1, size),
        row,
        tone:
          tone +
          (row === R.white ? -0.05 : 0) +
          (noise(p[0] * 3 + i * 1.4, p[1]) - 0.5) * 0.12,
      });
    }
  };

interface Beam {
  /** Whether its far end has snapped. */
  readonly isSplit?: boolean;
  /** How much moss grows along its top. */
  readonly moss?: number;
  /** How far it is bent, and how thin its far end is against the near one. */
  readonly bow?: number;
  readonly taper?: number;
  readonly tone?: number;
  readonly seed?: number;
  /** The points it runs through, where it isn't straight from one end to the other. */
  readonly path?: readonly Vec3[];
}

/** An oak beam about to be laid: its line, how thick it is, and the ways along, beside and above it. */
interface Laid {
  readonly joiner: Joiner;
  readonly draw: Draw;
  readonly long: number;
  readonly w: number;
  readonly at: (k: number) => Vec3;
  readonly radius: (k: number) => number;
  readonly way: Vec3;
  readonly side: Vec3;
  readonly top: Vec3;
  readonly tone: number;
  /** How thick its middle is against its near end. */
  readonly middle: number;
}

const BEAM = { isSplit: false, bow: 0.05, taper: 0.72, tone: -0.17, seed: 1 };

/** Runs along a path, by the share of the points that lie behind. */
const alongPath =
  (path: readonly Vec3[]) =>
  (k: number): Vec3 => {
    const at = k * (path.length - 1);
    const i = Math.min(path.length - 2, Math.max(0, Math.floor(at)));
    return mix(path[i] as Vec3, path[i + 1] as Vec3, at - i);
  };

/** Lays an old oak timber `w` thick from a to b in the joiner's frame. */
export function oak(
  site: Site,
  joiner: Joiner,
  a: Vec3,
  b: Vec3,
  w: number,
  asked: Beam = {},
): void {
  const long = gapOf(a, b);
  if (long < 0.3) return;
  const { isSplit, moss, bow, taper, tone, seed } = {
    ...BEAM,
    moss: 0.3 + 0.5 * site.care.wild,
    ...asked,
  };
  const { path } = asked;
  const draw = drawsFrom(
    Math.trunc(site.seed + seed * 7.3 + a[0] * 131 + a[2] * 57 + b[1] * 91),
  );
  const way = normalized(sub(b, a));
  const side = normalized(cross(way, Math.abs(way[1]) > 0.95 ? [1, 0, 0] : UP));
  const top = normalized(cross(side, way));
  const down = (draw() - 0.35) * bow * long * 0.6;
  const out = wobble(draw, bow) * long * 0.6;
  const bent = (k: number): Vec3 => {
    const sunk = along(mix(a, b, k), top, -down * Math.sin(Math.PI * k));
    return along(sunk, side, out * Math.sin(Math.PI * k));
  };
  const at = path === undefined ? bent : alongPath(path);
  const snapped = (k: number): number =>
    isSplit ? 1 - 0.45 * smooth(0.88, 1, k) : 1;
  const radius = (k: number): number =>
    (w / 2) * 1.16 * lerp(1, taper, k) * snapped(k);
  const n = Math.max(4, path ? path.length - 1 : Math.round(long / 0.45));
  // Hewn square, so each face takes its own light.
  const trunk = tubeOf(steps(n, at), (k) => radius(k) * 1.2, {
    sides: 4,
    uneven: 0.1,
    seed: Math.trunc(draw() * 1e4),
  });
  joiner.add(trunk.apart().relit(), R.timber, tone);
  const beam: Laid = {
    joiner,
    draw,
    long,
    w,
    at,
    radius,
    way,
    side,
    top,
    tone,
    middle: lerp(1, taper, 0.5),
  };
  endOf(beam, 0);
  if (isSplit) splinters(beam);
  else endOf(beam, 1);
  hew(site, beam);
  mossOn(site, beam, moss, a);
}

/** The cut face of an end. */
function endOf({ joiner, at, radius, way, tone }: Laid, k: 0 | 1): void {
  const s = k === 0 ? -1 : 1;
  const face = discOf(radius(k) * 1.05, 4)
    .under(turnFrom(OUT, scale(way, s)))
    .shifted(...along(at(k), way, s * 0.004));
  joiner.add(face, R.timber, tone + 0.07);
}

/** A snapped end is a brush of long splinters. */
function splinters({ joiner, draw, w, at, way, side, top }: Laid): void {
  for (let i = 0; i < 5; i++) {
    const off = along(
      scale(side, wobble(draw, w) * 0.7),
      top,
      wobble(draw, w) * 0.7,
    );
    const long = w * (0.8 + 2 * draw());
    const splinter = coneOf(w * 0.17, long, 4)
      .shifted(0, long / 2 - w * 0.4, 0)
      .under(turnFrom(UP, normalized(along(way, side, wobble(draw, 0.3)))))
      .shifted(...add(at(0.99), off));
    joiner.add(splinter, R.timber, -0.16 + 0.14 * draw());
  }
}

/** The strokes of the adze. */
function hew({ uses }: Site, beam: Laid): void {
  const { joiner, draw, long, w, at, radius, top, tone, middle } = beam;
  const run = HEWN.long * w * middle * 0.85;
  const m = Math.max(1, Math.round((long * HEWN.wide) / run));
  for (let i = 0; i < m; i++) {
    const k = (i + 0.5) / m;
    const ahead = at(Math.min(1, k + 0.02));
    let x = normalized(sub(ahead, at(Math.max(0, k - 0.02))));
    let z = normalized(cross(x, top));
    if (draw() < 0.5) [x, z] = [scale(x, -1), scale(z, -1)];
    const size = radius(k) / 0.0754;
    uses.add("hewn", draw, {
      p: joiner.at(...at(k)),
      turn: oriented(joiner.way(...x), joiner.way(...z)),
      size,
      mark: Math.max(0.6, size),
      row: R.timber,
      tone,
    });
  }
}

function mossOn(
  { paint, seed }: Site,
  beam: Laid,
  moss: number,
  a: Vec3,
): void {
  const { joiner, draw, long, at, radius, way, side, top } = beam;
  for (let i = 0; i < long * 26 * moss; i++) {
    const k = draw();
    const here = fbm(k * long * 1.4 + a[0] * 3, a[2] * 2 + seed, 2);
    if (here < 0.52 - 0.12 * moss) continue;
    const out = normalized(along(top, side, wobble(draw, 1.3)));
    paint.bags.leaves.add({
      p: joiner.at(...along(at(k), out, radius(k) * 1.05)),
      n: joiner.way(...out),
      dir: joiner.way(...way),
      w: 0.035 + 0.04 * draw(),
      h: 0.025 + 0.02 * draw(),
      mark: oneOf([MARK.ragged, MARK.clump, MARK.dab], draw),
      row: draw() < 0.6 ? R.moss : R.ivy,
      tone: -0.12 + 0.12 * draw(),
      face: 0.25,
      lift: 0.01,
      seed: draw(),
    });
  }
}
