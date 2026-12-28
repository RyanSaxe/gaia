// What each sort of tree is: how it carries itself, and the leaves and bark it
// wears. Birches and firs are drawn along their stems instead, in files of their own.

import {
  TAU,
  type Vec3,
  add,
  clamp,
  lerp,
  oneOf,
  scale,
  smooth,
} from "@gaia/numbers";
import type { Draw } from "../beds/chance.ts";
import { curve } from "../lines.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { polar } from "../shrub/growing.ts";
import type { Bark } from "./bark.ts";
import { cedar } from "./cedar.ts";
import { COUNT, type Plan, type Size, dome } from "./dome.ts";
import { atHeight, reachOf } from "./growth.ts";
import type { Mass } from "./grow.ts";
import { BROADLEAF, type Leafing, type Tint } from "./leafing.ts";
import { poplar } from "./poplar.ts";
import { Vector3 } from "../three.ts";

export type Species =
  | "oak"
  | "lime"
  | "beech"
  | "maple"
  | "blossom"
  | "birch"
  | "fir"
  | "cedar"
  | "pine"
  | "poplar"
  | "willow"
  | "thorn"
  | "elder";
/** How it grew: alone with room to stretch, drawn up among others, bent by years of wind, or in several stems from one root. */
export type Stance = "spreading" | "reaching" | "leaning" | "parted";

export interface Nature {
  /** Its height and reach against other trees of its weight. */
  readonly tall: number;
  readonly wide: number;
  readonly bark: Bark;
  readonly leaf: Leafing;
  readonly plan: (draw: Draw, size: Size, stance?: Stance) => Plan;
}

const { sin, sqrt, max, PI } = Math;

/** Half the width of an egg by its height. */
const egg = (f: number): number => sin(PI * clamp(0.2 + 0.72 * f)) ** 0.8;

/** The same of an egg that stands on a higher foot. */
const tallEgg = (f: number): number => egg(clamp(0.12 + 0.88 * f));

/** Half the width of a dome by its height, which falls off toward its top the more slowly the larger `by` is. */
const domed =
  (by: number) =>
  (f: number): number =>
    sqrt(max(0, 1 - (0.98 * f) ** by));

const NEEDLES = {
  ...BROADLEAF,
  row: R.blue,
  under: R.blue,
  marks: [MARK.ragged, MARK.streak, MARK.ragged, MARK.leaves],
  needle: true,
} as const;

/** Broad and low, wider than it is tall, with crooked limbs that leave the bole early. */
const oak = (draw: Draw, size: Size): Plan =>
  dome(draw, size, {
    base: 0.27,
    leader: 0.72,
    profile: (f) => domed(3)(f) * (0.8 + 0.2 * Math.min(1, f * 4)),
    flat: 0.62,
    girth: 0.055,
    roots: 1.7,
    crook: 0.05,
    habit: { from: 0.34, lift: 0.17, sway: 0.1, stem: 1.12, rise: 0.38 },
  });

/** One lime is a tight egg down to the grass, the next a broad one, a third often parts low into two stems, and a fourth holds a high head. */
const LIMES = {
  egg: { wide: 0.86, base: 0.14, crest: 0.66, girth: 1.05, isWhole: true },
  broad: { wide: 1.22, base: 0.2, crest: 0.8, girth: 1.25, isWhole: true },
  parted: { wide: 1.16, base: 0.25, crest: 0.8, girth: 1.05, isWhole: false },
  high: { wide: 1, base: 0.27, crest: 0.8, girth: 1.05, isWhole: false },
} as const;

function lime(draw: Draw, size: Size): Plan {
  const form = oneOf(["egg", "broad", "parted", "high"] as const, draw);
  const { wide, base, crest, girth, isWhole } = LIMES[form];
  return dome(
    draw,
    { ...size, W: size.W * wide },
    {
      base,
      leader: isWhole ? 0.9 : 0.7,
      profile: form === "high" ? tallEgg : egg,
      isWhole,
      many: 1.5,
      big: isWhole ? 1.42 : 1.25,
      crest,
      flat: 0.9,
      girth: 0.031 * girth,
      roots: 1.4,
      crook: isWhole ? 0.014 : 0.035,
      habit: {
        from: 0.2,
        lift: 0.07,
        sway: 0.05,
        stem: isWhole ? 0.85 : 1,
        rise: 0.85,
      },
    },
  );
}

/** A great billowing dome on a smooth gray stem that forks low. Its outer sprays droop, which is all that is left of its tiers. */
function beech(draw: Draw, size: Size): Plan {
  const { H } = size;
  const plan = dome(draw, size, {
    base: 0.13,
    leader: 0.46,
    profile: (f) => sin(PI * clamp(0.27 + 0.62 * f)) ** 0.75,
    many: 1.15,
    flat: 0.78,
    big: 1.22,
    crest: 0.82,
    girth: 0.043,
    roots: 1.8,
    crook: 0.03,
    habit: { from: 0.3, lift: 0.02, sway: 0.05, stem: 0.95, rise: 1.25 },
    lobes: 6,
  });
  const rim = max(...plan.masses.map(({ c }) => reachOf(c)));
  const masses = plan.masses.map((mass): Mass => {
    const { c, r } = mass;
    if (reachOf(c) / rim <= 0.72 || c[1] >= 0.55 * H) return mass;
    return {
      ...mass,
      c: add(c, [0, -0.03 * H, 0]),
      r: [r[0] * 1.08, r[1] * 0.7],
    };
  });
  return { ...plan, masses };
}

/** A vase: stems part low and rise, and one side has turned. */
function maple(draw: Draw, size: Size): Plan {
  const plan = dome(draw, size, {
    base: 0.26,
    leader: 0.5,
    profile: (f) => 0.62 + 0.4 * sin(PI * clamp(0.1 + 0.8 * f)) - 0.3 * f ** 3,
    flat: 0.8,
    girth: 0.036,
    roots: 1.2,
    crook: 0.03,
    habit: { from: 0.42, lift: 0.02, sway: 0.06, stem: 0.95, rise: 1 },
  });
  const warm = draw() * TAU;
  const to = { row: R.gold, under: R.rust, tone: -0.11 };
  const masses = plan.masses.map((mass) => {
    const [x, y, z] = mass.c;
    const w = Math.cos(Math.atan2(z, x) - warm) * 0.5 + y / size.H;
    return { ...mass, turn: { to, share: 0.62 * smooth(0.55, 1.25, w) } };
  });
  return { ...plan, masses };
}

/** A low wide cloud on dark crooked limbs. */
const blossom = (draw: Draw, size: Size): Plan =>
  dome(draw, size, {
    base: 0.32,
    leader: 0.46,
    profile: domed(2.6),
    many: 1.25,
    big: 1.1,
    flat: 0.62,
    girth: 0.052,
    roots: 1.1,
    crook: 0.07,
    habit: { from: 0.45, lift: 0.12, sway: 0.13, stem: 1.05, rise: 0.5 },
  });

/** A bent red trunk, bare for most of its height, under a few flat clouds. */
function pine(draw: Draw, { weight, H, W }: Size): Plan {
  const many = [2, 4, 7, 10, 14][weight] as number;
  const first = draw() * TAU;
  const lean = (0.1 + 0.13 * draw()) * H;
  const middle = polar(first, lean);
  const top = polar(first + 0.6, lean * 0.6);
  const clouds = Array.from({ length: many }, (_, i): Mass => {
    const f = i / max(1, many - 1);
    const k =
      W * lerp(0.5, 0.42, f) * (0.8 + 0.4 * draw()) * (many > 8 ? 0.85 : 1);
    const o = W * (0.95 - 0.8 * f ** 1.5) * (0.7 + 0.5 * draw()) - k * 0.3;
    const y = H * lerp(0.4 + 0.14 * draw(), 0.95, f);
    const c = polar(first + 0.8 + i * 2.4, max(0, o), y);
    const off = scale(top, lerp(1.3, 1, f));
    return { c: add(c, off), r: [k, k * 0.36], full: 1 };
  });
  const stem = curve(
    [
      [0, 0, 0],
      atHeight(scale(middle, 0.3), H * 0.14),
      atHeight(scale(middle, 1.1), H * 0.4),
      atHeight(scale(middle, 0.45), H * 0.66),
      atHeight(top, H * 0.93),
    ],
    34,
  );
  const arm = polar(first + PI * (0.8 + 0.4 * draw()), W * 0.5);
  // The greatest divide low down and hold up two crowns, one below the other.
  const isTwin = weight > 3 || (weight > 2 && draw() < 0.5);
  const second = stem.map((p, i) =>
    add(scale(p, 0.8), scale(arm, (i / 34) ** 1.2)),
  );
  const lowered = (mass: Mass): Mass => {
    const [x, , z] = add(mass.c, scale(arm, 0.8));
    return { ...mass, c: [x, mass.c[1] * 0.84, z] };
  };
  return {
    stems: isTwin ? [stem, second] : [stem],
    masses: clouds.map((mass, i) =>
      isTwin && i % 3 === 1 ? lowered(mass) : mass,
    ),
    girth: 0.033 * H * ([0.55, 0.75, 0.9, 1.05, 1.2][weight] as number),
    roots: 0.9,
    habit: { from: 0.45, lift: 0.1, sway: 0.13, stem: 0.95, rise: 0.25 },
    lobes: 5,
    tight: 0.7,
  };
}

/** A round head of arching limbs. The withes that hang from it are laid by the tree itself. */
const willow = (draw: Draw, size: Size): Plan =>
  dome(draw, size, {
    base: 0.5,
    leader: 0.6,
    profile: (f) => domed(2.4)(f) * 0.9,
    flat: 0.6,
    girth: 0.05,
    roots: 1.3,
    crook: 0.05,
    habit: { from: 0.4, lift: 0.2, sway: 0.07, stem: 1.05, rise: 0.6 },
  });

/** A low crown swept out along the wind from a stem that leans away from it. */
function thorn(draw: Draw, { weight, H, W }: Size): Plan {
  const many = max(4, Math.round(COUNT[weight] * 0.95));
  const a = 0.5 * (draw() - 0.5);
  const wide = [1.25, 1.1, 1, 0.86, 0.76][weight] as number;
  // The wind has sheared the crown into a wedge: thin and low where it strikes, thick and high where it lets go.
  const wedge = Array.from({ length: many }, (_, i): Mass => {
    const f = (i + 0.3 * draw()) / max(1, many - 1);
    const k = W * lerp(0.32, 0.46, f) * (0.85 + 0.3 * draw()) * wide;
    const x = W * lerp(-0.42, 1.12, f);
    const y = H * (lerp(0.52, 0.84, f ** 0.7) - 0.26 * draw());
    const side =
      ((i % 3) - 1) * W * 0.46 * (0.7 + 0.5 * draw()) * (1 - 0.3 * f);
    return { c: [x, y - 0.12 * k, side], r: [k, k * 0.6], full: 1 };
  });
  wedge.push({
    c: [H * 0.76, H * 0.66, 0],
    r: [W * 0.32, W * 0.19],
    full: 1,
  });
  const stem = curve(
    [
      [0, 0, 0],
      [H * 0.07, H * 0.14, 0.03 * H],
      [H * 0.12, H * 0.32, -0.03 * H],
      [H * 0.3, H * 0.46, 0.02 * H],
      [H * 0.54, H * 0.58, 0],
    ],
    34,
  );
  const up = new Vector3(0, 1, 0);
  const turned = (p: Vec3): Vec3 =>
    new Vector3(...p).applyAxisAngle(up, a).toArray();
  return {
    stems: [stem.map(turned)],
    masses: wedge.map((mass) => ({ ...mass, c: turned(mass.c) })),
    girth: 0.052 * H * ([0.6, 0.8, 1, 1.15, 1.35][weight] as number),
    roots: 1.9,
    apart: 0.2,
    habit: { from: 0.35, lift: 0.04, sway: 0.13, stem: 1, rise: 0.15 },
    lobes: 5,
  };
}

/** A vast squat bole that has lost its top and grown a second, smaller crown in islands. */
function elder(draw: Draw, size: Size): Plan {
  const plan = dome(draw, size, {
    base: 0.36,
    leader: 0.52,
    profile: domed(2),
    many: 0.8,
    big: 0.95,
    flat: 0.62,
    girth: 0.104,
    roots: 1.25,
    crook: 0.05,
    isWhole: true,
    habit: { from: 0.5, lift: 0.12, sway: 0.2, stem: 1.2, rise: 0.3 },
  });
  const masses = plan.masses.map((mass, i): Mass => {
    if (i % 6 !== 4 || size.weight === 0) return mass;
    return { ...mass, c: add(mass.c, [0, 0.09 * size.H, 0]), full: 0 };
  });
  return { ...plan, gnarl: 0.42, stout: 0.72, masses };
}

/** Lime and thorn wear `crown`, which is in flower in the orchard country. The ramps of the others are green everywhere, but for those of a blossom. */
export const NATURES: Readonly<
  Record<Exclude<Species, "fir" | "birch">, Nature>
> = {
  oak: {
    tall: 0.95,
    wide: 1.22,
    bark: "furrowed",
    leaf: BROADLEAF,
    plan: oak,
  },
  lime: {
    tall: 1.18,
    wide: 0.88,
    bark: "furrowed",
    leaf: {
      ...BROADLEAF,
      row: R.crown,
      under: R.crown,
      tone: 0.06,
      form: 1.15,
      air: 0.17,
    },
    plan: lime,
  },
  beech: {
    tall: 1.12,
    wide: 1.1,
    bark: "smooth",
    leaf: {
      ...BROADLEAF,
      row: R.leaf,
      under: R.deep,
      tone: 0.01,
      air: 0.13,
      droop: 0.6,
      size: 0.054,
      spray: 0.36,
      low: -0.8,
    },
    plan: beech,
  },
  maple: {
    tall: 0.98,
    wide: 0.92,
    bark: "furrowed",
    leaf: {
      ...BROADLEAF,
      row: R.birch,
      under: R.leaf,
      tone: 0.03,
      marks: [MARK.lobed, MARK.birch, MARK.ragged, MARK.birch],
      size: 0.062,
    },
    plan: maple,
  },
  blossom: {
    tall: 0.74,
    wide: 1.05,
    bark: "ringed",
    leaf: {
      ...BROADLEAF,
      row: R.blossom,
      under: R.blossom,
      tone: 0.05,
      marks: [MARK.birch, MARK.dots, MARK.birch, MARK.petal],
      size: 0.052,
      air: 0.17,
      droop: 0.25,
    },
    plan: blossom,
  },
  cedar: {
    tall: 1.22,
    wide: 1.1,
    bark: "furrowed",
    leaf: {
      ...NEEDLES,
      tone: -0.02,
      size: 0.05,
      spray: 0.36,
      per: 54,
      long: 1.25,
      air: 0.08,
      droop: 0.75,
      low: -0.6,
      loose: 0.02,
      body: 0.14,
    },
    plan: cedar,
  },
  pine: {
    tall: 1.16,
    wide: 0.86,
    bark: "plated",
    leaf: {
      ...NEEDLES,
      tone: 0.03,
      size: 0.06,
      spray: 0.33,
      long: 1.35,
      air: 0.1,
      droop: 0.06,
      low: -0.4,
      loose: 0.03,
    },
    plan: pine,
  },
  poplar: {
    tall: 1.45,
    wide: 0.42,
    bark: "furrowed",
    leaf: {
      ...BROADLEAF,
      under: R.leaf,
      tone: 0.02,
      air: 0.08,
      size: 0.054,
      spray: 0.3,
      droop: -0.35,
    },
    plan: (draw, size, stance) => poplar(draw, size, stance === "parted"),
  },
  willow: {
    tall: 0.94,
    wide: 1.02,
    bark: "furrowed",
    leaf: {
      ...BROADLEAF,
      under: R.leaf,
      tone: 0.06,
      marks: [MARK.leaves, MARK.birch, MARK.leaves],
      size: 0.05,
      long: 1.35,
      air: 0.18,
      droop: 0.7,
      low: -0.4,
    },
    plan: willow,
  },
  thorn: {
    tall: 0.68,
    wide: 0.86,
    bark: "furrowed",
    leaf: {
      ...BROADLEAF,
      row: R.crown,
      under: R.crown,
      tone: -0.02,
      marks: [MARK.birch, MARK.birch, MARK.dots],
      size: 0.044,
      spray: 0.27,
      air: 0.18,
      droop: -0.05,
    },
    plan: thorn,
  },
  elder: {
    tall: 0.8,
    wide: 1.06,
    bark: "furrowed",
    leaf: { ...BROADLEAF, tone: -0.01 },
    plan: elder,
  },
};

/** Blossom is pink on some trees and white on others. */
export const WHITE: Tint = { row: R.blossom, under: R.blossom, tone: 0.16 };
