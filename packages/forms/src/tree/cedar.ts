// A cedar: a great trunk with level shelves and air between them. One side is
// always the longer. Young it is a cone. Old it is a table, flat or broken at the
// top, wider above than below.

import { TAU, type Vec3, add, clamp, lerp, oneOf } from "@gaia/numbers";
import type { Draw } from "../beds/chance.ts";
import { type Line, curve } from "../lines.ts";
import { polar } from "../shrub/growing.ts";
import type { Plan, Size } from "./dome.ts";
import type { Mass } from "./grow.ts";
import { atHeight } from "./growth.ts";

const FORMS = ["cone", "table", "swept", "twin", "low"] as const;
type Form = (typeof FORMS)[number];

/** How far up the crown ends, and half the width of its top. */
const TABLE = { crown: 0.9, wide: 0.36 } as const;
const CONE = { crown: 0.95, wide: 0.2 } as const;

function widthOf(form: Form, weight: number): number {
  if (form === "low") return 1.16;
  return form === "cone" && weight < 3 ? 0.86 : 1;
}

/** Whether its top is a table already. */
const isTable = (form: Form, weight: number): boolean =>
  weight > 2 || (form === "table" && weight > 0);

/** What is settled about one cedar before its shelves are laid. */
interface Tiers {
  readonly weight: number;
  readonly H: number;
  readonly W: number;
  readonly isOld: boolean;
  /** How far a shelf reaches at an angle, against the usual. */
  readonly reach: (a: number) => number;
}

/** Half the width of a tier by its height. */
const widthAt = (f: number, isOld: boolean): number =>
  isOld
    ? 0.6 + 0.42 * Math.sin(Math.PI * clamp(0.1 + 0.68 * f))
    : 0.55 + 0.5 * Math.sin(Math.PI * clamp(0.22 + 0.62 * f)) - 0.42 * f ** 2;

/** The shelves of one tier, a share `f` of the way up. */
function tier(
  draw: Draw,
  { weight, H, W, isOld, reach }: Tiers,
  f: number,
  a: number,
  into: Mass[],
): void {
  const y =
    H *
    (lerp(isOld ? 0.27 : 0.2, isOld ? 0.9 : 0.95, f ** 0.92) +
      (draw() - 0.5) * 0.035);
  const wide = W * widthAt(f, isOld);
  const turn = a + (draw() - 0.5) * 0.6;
  const k = wide * lerp(0.46, 0.6, f);
  const shelf = (b: number, part: number, up: number, big: number): void => {
    // A bough is a full, uneven thing: it rises from the bole, bows, and lets its outer sprays hang.
    const w = wide * reach(b) * (0.82 + 0.36 * draw());
    const s = k * big * (0.85 + 0.35 * draw());
    const o = (w - s * 0.8) * part;
    into.push({
      c: polar(b, Math.max(0, o), y + up * H),
      r: [s, s * (0.3 + 0.12 * draw())],
      full: 1,
    });
    if (weight <= 1 || part <= 0.5) return;
    const e = b + (draw() - 0.5) * 0.9;
    const q = s * (0.5 + 0.2 * draw());
    const low = y + up * H - s * (0.2 + 0.16 * draw());
    into.push({
      c: polar(e, Math.max(0, o + s * 0.62), low),
      r: [q, q * 0.44],
      full: 1,
    });
  };
  shelf(turn, 1, 0, 1);
  if (f < 0.86 || isOld) {
    const b = turn + Math.PI * (0.8 + 0.4 * draw());
    const part = 0.6 + 0.4 * draw();
    shelf(b, part, 0.03 * (draw() - 0.2), 0.82);
  }
  if ((f < 0.6 || isOld) && weight > 1) shelf(turn + 1.5, 1.15, -0.012, 0.6);
}

/** All its tiers, and the flat or pointed top over them. */
function shelvesOf(
  draw: Draw,
  all: Tiers,
  first: number,
  long: number,
): readonly Mass[] {
  const { weight, H, W, isOld } = all;
  const masses: Mass[] = [];
  const tiers = [3, 6, 8, 10, 12][weight] as number;
  for (let i = 0; i < tiers; i++) {
    tier(draw, all, i / (tiers - 1), first + i * 2.4, masses);
  }
  const { crown, wide } = isOld ? TABLE : CONE;
  masses.push({
    c: polar(long, isOld ? W * 0.16 : 0.1, H * (crown + 0.045)),
    r: [W * wide, W * 0.07],
    full: 1,
  });
  return masses;
}

export function cedar(draw: Draw, size: Size): Plan {
  const { weight } = size;
  const form = oneOf(FORMS, draw);
  const H = size.H * (form === "low" ? 0.8 : 1);
  const W = size.W * widthOf(form, weight);
  const isOld = isTable(form, weight);
  const isBroken = form !== "cone" && draw() < 0.5;
  const first = draw() * TAU;
  const long = draw() * TAU;
  const uneven = form === "swept" ? 0.62 : 0.15 + 0.2 * draw();
  const reach = (a: number): number => 1 + uneven * Math.cos(a - long);
  const all = { weight, H, W, isOld, reach };
  const masses = shelvesOf(draw, all, first, long);
  const isTwin = form === "twin";
  const { crown } = isOld ? TABLE : CONE;
  // A storm took the leader of some, and a bare point is left above the leaves.
  const top = isBroken && weight > 1 ? H * 1.02 : H * (crown + 0.02);
  return {
    stems: isTwin
      ? [half(H, W, long, 1, top), half(H, W, long, -0.7, H * 0.8)]
      : leaders(H, long, top, weight),
    masses: isTwin
      ? masses.map((mass, i) => split(mass, i, { H, W, long }))
      : masses,
    girth: 0.05 * H * ([0.5, 0.7, 0.9, 1.05, 1.2][weight] as number),
    roots: 1.6,
    habit: { from: 0.2, lift: 0.05, sway: 0.04, stem: 0.75, rise: 0.12 },
    lobes: [5, 5, 4, 3, 2][weight] as number,
    tight: 0.72,
    collar: 1.7,
  };
}

/** Parts the masses of a twin between its two stems. */
function split(
  mass: Mass,
  i: number,
  {
    H,
    W,
    long,
  }: { readonly H: number; readonly W: number; readonly long: number },
): Mass {
  const isLow = i % 2 === 0;
  const { c } = mass;
  const off = (isLow ? -0.7 : 1) * 0.34 * W * (c[1] / H);
  const out = add(c, polar(long + 1.3, off));
  return { ...mass, c: atHeight(out, c[1] * (isLow ? 0.86 : 1)) };
}

/** One stem of a twin. */
const half = (H: number, W: number, long: number, s: number, y: number): Line =>
  curve(
    [
      [0, 0, 0],
      [0, H * 0.16, 0],
      polar(long + 1.3, s * 0.12 * W, H * 0.42),
      polar(long + 1.3, s * 0.32 * W, y),
    ],
    34,
  );

function leaders(
  H: number,
  long: number,
  top: number,
  weight: number,
): readonly Line[] {
  const leader = (lean: number, y: number): Line => {
    const line: readonly Vec3[] = [
      [0, 0, 0],
      [0.01 * H, H * 0.3, 0],
      [-0.01 * H, H * 0.66, 0.01 * H],
      [0, y, 0],
    ];
    const bent = line.map((p) =>
      add(p, polar(long + 2.6, lean * H * (p[1] / H) ** 2)),
    );
    return curve(bent, 34);
  };
  const main = leader(0, top);
  return weight > 3 ? [main, leader(0.16, H * 0.84)] : [main];
}
