// Dead wood. A limb with no leaves is still a limb. It bends sharply two or three
// times, swells where a branch left it, is cracked along its grain and half
// peeled, and ends where it broke. Never a clean pipe, and never a fan of wires.

import {
  TAU,
  type Vec3,
  add,
  along,
  clamp,
  lerp,
  mix,
  scale,
  smooth,
  sub,
} from "@gaia/numbers";
import type { Draw } from "../beds/chance.ts";
import { type Skin, limbOf } from "../limb.ts";
import { type Line, longOf, pointOn, wayOn } from "../lines.ts";
import { R } from "../paint/light.ts";
import { normalized } from "../paint/turns.ts";
import { type Growth, timber } from "./growth.ts";
import type { Thick } from "./grow.ts";
import { mossy } from "./moss.ts";
import { thread } from "./twigs.ts";
import { aside, cracks, splinter, weathered } from "./weather.ts";

/** Where a limb bends: a share of its length, and how far the line is thrown aside there. */
interface Knee {
  readonly at: number;
  readonly off: Vec3;
}

export function kneesOf(draw: Draw, line: Line, much = 1): readonly Knee[] {
  const long = longOf(line);
  const n = 2 + Math.trunc(draw() * 2);
  const first = draw() * TAU;
  return Array.from({ length: n }, (_, i) => {
    const at = (i + 0.7 + 0.6 * draw()) / (n + 0.6);
    const way = aside(wayOn(line, at), first + i * 2.6 + draw());
    return { at, off: scale(way, long * (0.035 + 0.045 * draw()) * much) };
  });
}

/** A limb that broke off short goes on the way it set out. The arch it once grew into would make a horn of the stump. */
export function straightened(line: Line, cut: number): Vec3[] {
  const from = line[0] as Vec3;
  const way = normalized(sub(pointOn(line, 0.55 * cut), from));
  const long = longOf(line);
  return line.map((p, i) => {
    const t = i / (line.length - 1);
    return mix(p, along(from, way, t * long), 0.75 * smooth(0, 0.7 * cut, t));
  });
}

/** Throws a smooth line into sharp bends. It still leaves its parent where it did. */
export function crook(line: Line, knees: readonly Knee[], steps = 30): Vec3[] {
  const out = Array.from({ length: steps }, (_, i) => {
    const t = i / (steps - 1);
    return knees.reduce(
      (p, { at, off }) => {
        const share = t < at ? t / at : lerp(1, 0.25, (t - at) / (1 - at));
        return along(p, off, share);
      },
      pointOn(line, t),
    );
  });
  for (let i = 1; i < steps - 1; i++) {
    const before = along(scale(out[i] as Vec3, 0.5), out[i - 1] as Vec3, 0.25);
    out[i] = along(before, out[i + 1] as Vec3, 0.25);
  }
  return out;
}

interface Twiglet {
  readonly from: Vec3;
  readonly way: Vec3;
  readonly long: number;
  readonly half: number;
  readonly row: number;
  readonly tone: number;
}

/** What is left of the small wood on a dead limb: a short bent twig that tapers and forks twice. */
function twiglet(
  { planter }: Growth,
  draw: Draw,
  { from, way, long, half, row, tone }: Twiglet,
): void {
  const { solids } = planter.paint.bags;
  const side = aside(way, draw() * TAU);
  const at = (on: number, off: number): Vec3 =>
    along(along(from, way, on * long), side, off * long);
  const line = [from, at(0.36, 0.13), at(0.7, 0.02), at(1, 0.12)];
  thread(solids, line, {
    half: (t) => half * (1 - 0.7 * t),
    row,
    tone,
    seed: draw(),
  });
  for (const [t, k] of [
    [0.36, 1],
    [0.7, -1],
  ] as const) {
    const root = pointOn(line, t);
    const d = normalized(along(way, side, 0.85 * k));
    const l = long * (0.5 - 0.25 * t) * (0.7 + 0.6 * draw());
    thread(solids, [root, along(root, d, l)], {
      half: () => half * 0.42,
      row,
      tone,
      seed: draw(),
      parts: 1,
    });
  }
}

/** A branch as its last twigs need it: its line, the way it left its limb, how long it was and how thick its foot is. */
interface Branch {
  readonly line: Line;
  readonly way: Vec3;
  readonly long: number;
  readonly thick: number;
  readonly row: number;
  readonly tone: number;
}

/** The finest twigs are strokes: a few short ones, never a brush. */
function twiglets(
  of: Growth,
  draw: Draw,
  { line, way, long, thick, row, tone }: Branch,
): void {
  for (let k = 0; k < 2; k++) {
    const from = pointOn(line, 0.25 + 0.3 * k + 0.1 * draw());
    const turned = aside(way, draw() * TAU);
    twiglet(of, draw, {
      from,
      way: normalized(along(scale(way, 0.7), turned, 0.8)),
      long: Math.min(0.42, long * (0.22 + 0.24 * draw())),
      half: clamp(thick * 0.3, 0.003, 0.009),
      row,
      tone: tone - 0.05,
    });
  }
}

export interface Dead {
  /** The line it grew along, already bent, and how thick it was. */
  readonly line: Line;
  readonly thick: Thick;
  readonly row: number;
  readonly tone: number;
  /** How high the tree is, which sets how fine a twig may be. */
  readonly H: number;
  /** Strokes for this limb. Each of its branches gets a small share of as many more. */
  readonly marks: number;
  readonly seed: number;
  readonly joins?: Skin["joins"];
  /** The share of the line that is left. */
  readonly cut?: number;
  /** The branches it keeps, and how many times they divide again. */
  readonly arms?: number;
  readonly depth?: number;
  readonly rags?: number;
  readonly isMossy?: boolean;
  /** Where wood of its own leaves it, so that it swells there too. */
  readonly forks?: readonly number[];
}

/** A dead limb as it is left: its line, its thickness, and how thick its broken end is. */
interface Rest {
  readonly line: Line;
  readonly long: number;
  readonly root: number;
  readonly end: number;
  /** Any angle, which its lumps and its torn end start from. */
  readonly jag: number;
  readonly radius: (t: number, turn?: number) => number;
}

function restOf(
  { line: whole, thick, H, cut = 1, forks = [] }: Dead,
  jag: number,
  arms: readonly number[],
): Rest {
  const isCut = cut < 1;
  const steps = Math.max(8, Math.round(whole.length * cut));
  const line = isCut
    ? Array.from({ length: steps }, (_, i) =>
        pointOn(whole, (i / (steps - 1)) * cut),
      )
    : whole;
  const long = longOf(line);
  const root = thick(0);
  const knots = [...arms, ...forks.map((t) => t / cut)];
  const wide = 1.5 * root + 0.02;
  const radius = (t: number, turn = 0): number => {
    const swollen = knots.reduce(
      (sum, k) => sum + 0.2 * Math.exp(-((((t - k) * long) / wide) ** 2)),
      0,
    );
    const fine = root > 0.05 ? 0.05 * Math.cos(5 * turn - 11 * t) : 0;
    const lumps = 1 + swollen + 0.05 * Math.cos(3 * turn + 6 * t + jag) + fine;
    const own = thick(t * cut) * (isCut ? 1 - 0.26 * smooth(0.5, 1, t) : 1);
    return Math.max(0.0012 * H, own * lumps);
  };
  const end = thick(cut) * (isCut ? 0.74 : 1);
  return { line, long, root, end, jag, radius };
}

/** Lays the limb itself, torn at its end, with all that the weather did to it. */
function trunkOf(of: Growth, draw: Draw, asked: Dead, rest: Rest): void {
  const { row, tone, H, marks, seed, joins, rags = 0.4 } = asked;
  const { line, root, end, jag, radius } = rest;
  const { paint } = of.planter;
  const limb = limbOf(line, radius, {
    sides: clamp(Math.round(root * 62), 6, 22),
    free: true,
    ...(joins === undefined ? {} : { joins }),
    tone: (t, h) =>
      0.05 * Math.cos(h * 2 + t * 5 + jag) * Math.min(1, root * 8),
    settle: (p, t, h) => {
      if (t <= 0.94) return p;
      const torn =
        0.9 * Math.max(0, Math.cos(h - jag)) ** 3 +
        0.35 * Math.sin(h * 5 + jag) -
        0.2;
      return along(p, wayOn(line, 1), end * torn * smooth(0.94, 1, t));
    },
  });
  timber(of, limb, row, tone);
  if (marks > 20) {
    weathered(paint, limb, {
      line,
      n: marks,
      seed,
      row,
      tone,
      size: clamp(Math.sqrt(H / 9) * (0.55 + 1.6 * root), 0.45, 1.3),
      rags,
      swell: joins === undefined ? 0 : 0.75 * joins.radius,
    });
  }
  if (marks > 20 && root > 0.03) {
    cracks(paint, limb, draw, {
      n: clamp(Math.round(root * 26), 2, 6),
      row,
      tone,
      size: clamp(0.5 + 2.4 * root, 0.55, 1.4),
    });
  }
  if (asked.isMossy === true && root > 0.05) {
    mossy(of, limb, {
      n: marks * 0.6,
      seed: seed + 5,
      size: Math.sqrt(H / 9),
      girth: 0.55 * root,
      deep: 0.75,
      isLying: true,
    });
  }
}

/** One dead limb along a line that is already bent, and the branches it keeps. */
export function dead(of: Growth, draw: Draw, asked: Dead): void {
  const { row, tone, H, marks, seed, arms = 0, depth = 0 } = asked;
  const jag = draw() * TAU;
  const kids = Array.from({ length: arms }, (_, i) =>
    clamp(0.3 + (0.6 * (i + 0.7 * draw())) / arms, 0.2, 0.93),
  );
  const rest = restOf(asked, jag, kids);
  const { line, long, end, radius } = rest;
  trunkOf(of, draw, asked, rest);
  splinter(of, draw, line, end, row !== R.bone);
  const first = draw() * TAU;
  const isLast = depth <= 0;
  for (const [i, t] of kids.entries()) {
    const way = wayOn(line, t);
    const from = pointOn(line, Math.max(0, t - (0.6 * radius(t)) / long));
    const l =
      long * (0.5 - 0.26 * t) * (0.5 + 0.8 * draw()) * (isLast ? 0.8 : 1);
    const on = scale(way, 0.55 + 0.4 * draw());
    const off = along(on, aside(way, first + i * 2.7 + 0.8 * draw()), 1);
    const d = normalized(add(off, [0, 0.25, 0]));
    const w = Math.max(0.0022 * H, radius(t) * (0.42 + 0.2 * draw()));
    const straight = Array.from({ length: 8 }, (_, j) =>
      along(from, d, (l * j) / 7),
    );
    const kid = crook(
      straight,
      kneesOf(draw, straight, 1.25),
      isLast ? 10 : 16,
    );
    dead(of, draw, {
      line: kid,
      thick: (u) => w * lerp(1, 0.42, u) * (1 + 0.4 * Math.exp(-u * 12)),
      row,
      tone: tone - 0.015,
      H,
      marks: isLast ? 0 : marks * 0.16,
      seed: seed + 7 + i,
      joins: { line, at: t, radius: radius(t) },
      cut: 0.6 + 0.4 * draw(),
      arms: isLast ? 0 : 1 + Math.trunc(draw() * 2),
      depth: depth - 1,
    });
    if (isLast || draw() < 0.6) {
      twiglets(of, draw, { line: kid, way: d, long: l, thick: w, row, tone });
    }
  }
}
