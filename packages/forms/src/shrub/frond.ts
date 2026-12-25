// Ferns. A crown throws its fronds up and out, and each bends over under its own
// weight: dark where it leaves the heart, light where its back meets the sun.
// Leaflets stand close over one soft shape, longest a third of the way along and
// shorter to the tip, so a frond is a leaf with a cut edge.

import {
  type Vec3,
  add,
  along,
  cross,
  dot,
  lerp,
  oneOf,
  scale,
  smooth,
} from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import type { Line } from "../lines.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { TINT } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { Quaternion, Vector3 } from "../three.ts";
import {
  type Planter,
  type Stroke,
  lit,
  nearest,
  plan,
  sheet,
  yawed,
} from "./sow.ts";
import {
  ROUND,
  TRUE,
  anyWay,
  arch,
  leaf,
  placeOn,
  runOn,
  stalk,
} from "./strokes.ts";

const STEPS = 9;

/** The spine of a frond a meter long that leaves the origin along x. `rise` and `fall` are how steeply it starts and ends, in radians. */
function spineOf(draw: Draw, rise: number, fall: number): Line {
  const curl = wobble(draw, 0.7);
  let at: Vec3 = [0, 0, 0];
  const line = [at];
  for (let i = 0; i < STEPS; i++) {
    const t = (i + 0.5) / STEPS;
    const e = lerp(rise, fall, t ** 1.6);
    const b = curl * t * t;
    const way: Vec3 = [
      Math.cos(b) * Math.cos(e),
      Math.sin(e),
      Math.sin(b) * Math.cos(e),
    ];
    at = add(at, scale(way, 1 / STEPS));
    line.push(at);
  }
  return line.map(([x, y, z]) => [x, y < 0.015 ? 0.015 : y, z]);
}

/** How wide a frond is at `t`, as a share of its widest. */
const cut = (t: number): number =>
  smooth(0.02, 0.36, t) ** 0.8 * (1 - smooth(0.3, 1.04, t) ** 1.25) + 0.04;

/** Pairs of leaflets, because small and far ferns are painted with fewer. */
const PAIRS = [9, 14, 20] as const;
/** Places between the outer ring of a crown and its heart. */
const RINGS = [0.1, 0.45, 0.8] as const;
/** The ways a frond may be turned to the sun. */
const TURNS = 6;
/** How far an old frond has browned. */
const BROWNED = 0.8;

const riseOf = (ring: number): number => lerp(1.0, 1.42, ring);

/** A frond a meter long that leaves the origin along x, for one number of leaflets, ring and quarter. */
function frondPlan(
  draw: Draw,
  variant: number,
  isOld: boolean,
): readonly Stroke[] {
  const pairs = PAIRS[variant % 3] as number;
  const ring = RINGS[Math.floor(variant / 3) % 3] as number;
  const quarter = Math.floor(variant / 9) % TURNS;
  const old = isOld ? BROWNED : 0;
  const back = new Quaternion(...yawed(quarter * (ROUND / TURNS))).invert();
  const sun = new Vector3(...SUNUP).applyQuaternion(back).toArray();
  const rise = riseOf(ring) + wobble(draw, 0.12) - 0.35 * old;
  const fall = lerp(-0.62, -0.05, ring) + wobble(draw, 0.25) - 0.5 * old;
  const spine = spineOf(draw, rise, fall);
  const { leaves } = sheet();
  const broad = lerp(0.215, 0.18, ring) * lerp(0.9, 1.12, draw());
  const rowAt = (t: number, k: number): number => {
    const isBrown = isOld && draw() < old * (0.45 + 0.9 * t);
    if (isBrown) return draw() < 0.07 ? R.rust : TINT;
    if (k <= 0.4) return R.deep;
    return isOld ? R.leaf : TINT;
  };
  // Dark in the heart, light on the back of the arch, a little cooler again where the tip hangs.
  const value = (t: number, face: number): number =>
    -0.06 * old +
    lerp(-0.25, 0.035, smooth(0.04, 0.55, t)) +
    0.15 * (face - 0.5) -
    0.03 * smooth(0.75, 1, t);
  stalk(leaves, spine, {
    wide: 0.005,
    row: isOld ? R.bark : R.moss,
    tone: -0.16,
    flex: 0.02,
    n: UP,
  });
  // The shape under the leaflets, so nothing shows through but its cut edge.
  for (let i = 0; i < 7; i++) {
    const t = lerp(0.2, 0.9, i / 6);
    const way = runOn(spine, t);
    leaves.add({
      p: add(placeOn(spine, t), [0, -broad * 0.12, 0]),
      n: normalized(cross(cross(way, UP), way)),
      dir: way,
      w: 0.1,
      h: broad * cut(t) * 0.74,
      mark: i > 4 ? MARK.dab : MARK.ragged,
      row: isOld || t > 0.3 ? TINT : R.deep,
      tone: value(t, 0.5) - 0.06,
      face: 0.25,
      flex: 0.02 * t,
      seed: 0.5,
    });
  }
  const leaflet = (t: number, s: -1 | 1): void => {
    if (isOld && draw() < 0.35) return;
    const q = placeOn(spine, t);
    const way = runOn(spine, t);
    const side = normalized(cross(way, UP));
    const up = normalized(cross(side, way));
    const long = broad * cut(t);
    const wide = lerp(1.1, 0.75, t) / pairs;
    const away = scale(side, s);
    const out = normalized(along(along(away, way, 0.42), up, 0.16));
    const tip = normalized(
      add(along(away, way, 0.85), [0, -0.42 - 0.8 * old, 0]),
    );
    const n = normalized(along(up, side, s * 0.3));
    const face = smooth(-0.5, 0.95, dot(n, sun));
    const tone = value(t, face) + wobble(draw, 0.035);
    const shade =
      smooth(0.05, 0.35, t) * 0.45 + 0.45 * face + wobble(draw, 0.16);
    const row = rowAt(t, shade);
    const both = { row, n, face: 0.42, flex: 0.02 * t, keep: TRUE };
    // Two touches, so each leaflet bends over at its end. They move together in the wind.
    leaf(leaves, {
      ...both,
      p: q,
      dir: out,
      long: long * 0.68,
      wide,
      tone,
      mark: MARK.dab,
    });
    leaf(leaves, {
      ...both,
      p: along(q, out, long * 0.46),
      dir: tip,
      long: long * 0.62,
      wide: wide * 0.8,
      tone: tone + 0.03,
      lift: 0.003,
    });
  };
  for (let i = 0; i < pairs; i++) {
    const t = lerp(0.1, 0.985, (i + 0.3) / pairs);
    leaflet(t, -1);
    leaflet(t, 1);
  }
  return leaves.all;
}

export interface Frond {
  /** Its root, the angle it leaves it at, and how long it is. */
  readonly p: Vec3;
  readonly a: number;
  readonly long: number;
  /** About how many strokes it may have. */
  readonly n: number;
  /** Where it stands: 0 outside in its crown, 1 in the heart. */
  readonly ring?: number;
  /** How far it is raised above its place there, in radians. */
  readonly tilt?: number;
  /** Lifts or lowers the value of the whole. */
  readonly light?: number;
  readonly row?: number;
  /** How far it is a young frond, in a mossier green. */
  readonly warm?: number;
  /** Whether it has browned. */
  readonly isOld?: boolean;
}

export function frond(
  planter: Planter,
  draw: Draw,
  {
    p,
    a,
    long,
    n,
    ring = 0.4,
    tilt = 0,
    light = 0,
    row = R.leaf,
    warm = 0,
    isOld = false,
  }: Frond,
): void {
  const key = isOld ? "frond-old" : "frond";
  const pairs = nearest(PAIRS, (n - 14) / 4.2);
  const place = nearest(RINGS, ring);
  const quarter = Math.round((a / ROUND) * TURNS + 4 * TURNS) % TURNS;
  const few = [0, 1].map(
    (i) => pairs + 3 * place + 9 * quarter + 9 * TURNS * i,
  );
  const variant = planter.unlike(key, p, few, draw, long * 0.5);
  const strokes = plan(key, variant, (own) => frondPlan(own, variant, isOld));
  planter.sow(key, variant, strokes, {
    bag: "leaves",
    p,
    turn: yawed(a, -tilt),
    size: long,
    row: isOld ? oneOf([R.bark, R.moss, R.bark], draw) : row,
    into: R.moss,
    share: isOld ? 0 : warm,
    tone: light,
    ...lit(0.45),
  });
}

const heartPlan = (draw: Draw): readonly Stroke[] =>
  Array.from({ length: 6 }, () => ({
    p: [wobble(draw, 0.24), 0.06 * draw(), wobble(draw, 0.24)],
    n: UP,
    dir: anyWay(draw),
    w: 0.11,
    h: 0.085,
    mark: oneOf([MARK.ragged, MARK.leaves], draw),
    row: R.deep,
    tone: -0.21 + wobble(draw, 0.03),
    face: 0.4,
    flex: 0.004,
    seed: 0.5,
  }));

/** A frond that is still curled, a meter high. */
function curlPlan(draw: Draw): readonly Stroke[] {
  const { leaves } = sheet();
  const how = { sag: 0.1, steps: 4 };
  const line = arch([0, 0, 0], [0.18, 1, 0], 1, draw, how);
  stalk(leaves, line, { wide: 0.013, row: R.moss, tone: -0.06, n: UP });
  leaves.add({
    p: line.at(-1) as Vec3,
    n: SUNUP,
    dir: anyWay(draw),
    w: 0.055,
    h: 0.05,
    mark: MARK.clump,
    row: R.moss,
    tone: 0.02,
    face: 0.8,
    seed: 0.5,
    flex: 0.0075,
  });
  return leaves.all;
}

/** How many different hearts and curled fronds there are. */
const HEARTS = 16;

export interface Fern {
  readonly p: Vec3;
  /** How long its longest frond is, in meters. */
  readonly size: number;
  /** About how many strokes it may have, and its fronds. */
  readonly n?: number;
  readonly fronds?: number;
  /** The share of its fronds that have browned. */
  readonly dry?: number;
  /** How far it has fallen open. */
  readonly lean?: number;
  readonly light?: number;
  readonly row?: number;
}

const FERN = {
  n: 800,
  fronds: 10,
  dry: 0,
  lean: 0,
  light: 0,
  row: R.leaf,
} as const;

/** A whole fern. The old fronds lie low round the outside, and the young stand in the middle. */
export function fern(planter: Planter, draw: Draw, asked: Fern): void {
  const { p, size, n, fronds, dry, lean, light, row } = { ...FERN, ...asked };
  const first = draw() * ROUND;
  const each = n / (fronds + 1);
  const heart = Math.trunc(draw() * HEARTS);
  planter.sow("fern-heart", heart, plan("fern-heart", heart, heartPlan), {
    bag: "leaves",
    p,
    turn: yawed(first),
    size,
    tone: light,
    ...lit(0.3),
  });
  for (let i = 0; i < fronds; i++) {
    const u = i / fronds;
    const a = first + i * 2.4 + wobble(draw, 0.35);
    const isOld = draw() < dry * lerp(1.15, 0.5, u);
    const sun = smooth(-0.9, 0.9, dot([Math.cos(a), 0.2, Math.sin(a)], SUNUP));
    const ring = nearest(RINGS, u);
    const raised = 0.6 * (riseOf(u) - riseOf(RINGS[ring] as number));
    frond(planter, draw, {
      p: add(p, [Math.cos(a) * 0.035, -0.01, Math.sin(a) * 0.035]),
      a,
      long:
        size * lerp(1, 0.72, u) * lerp(0.84, 1.12, draw()) * (isOld ? 0.82 : 1),
      n: each,
      row,
      warm: draw() < 0.34 + 0.3 * u ? 0.4 : 0,
      ring: u,
      tilt: raised + wobble(draw, 0.12) - lean * lerp(0.1, 0.35, draw()),
      light:
        light +
        lerp(-0.055, 0.035, u) +
        0.06 * (sun - 0.5) +
        wobble(draw, 0.05),
      isOld,
    });
  }
  if (dry >= 0.4) return;
  // Two that are still curled.
  for (let i = 0; i < 2; i++) {
    const curl = Math.trunc(draw() * HEARTS);
    planter.sow("fern-curl", curl, plan("fern-curl", curl, curlPlan), {
      bag: "leaves",
      p,
      turn: yawed(draw() * ROUND),
      size: size * lerp(0.3, 0.45, draw()),
      tone: light,
      ...lit(0.5),
    });
  }
}
