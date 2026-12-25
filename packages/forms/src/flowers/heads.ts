// Flowers on thin stems, one head to a stem: poppies and daisies.

import { type Vec3, add, along, cross, dot, lerp, scale } from "@gaia/numbers";
import { type Draw, UP, calm, wobble } from "../beds/chance.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { normalized } from "../paint/turns.ts";
import { seedHead } from "../shrub/blossom.ts";
import { type Stroke, lit, placedAt, plan, sheet } from "../shrub/sow.ts";
import { ROUND, anyWay, leaf } from "../shrub/strokes.ts";
import {
  type Flower,
  type Flowering,
  type Plan,
  Heights,
  dab,
  deadRow,
  isGone,
  petal,
  ring,
  standAt,
  stem,
} from "./stems.ts";
import { touch } from "./young.ts";

const THIN = new Heights([0.17, 0.25, 0.35, 0.48, 0.64], 25);

/** A flower on its stem, with two soft touches of its color beside it, which come last. */
interface Headed extends Plan {
  readonly tip: Vec3;
}

interface Kind {
  readonly key: string;
  readonly make: (draw: Draw, high: number) => Headed;
  /** How far it leans, and the value of its stem. */
  readonly k: number;
  readonly tone: number;
}

/** A flower on a stem of its own, or a stem whose flower is not there any more. Gives back where the stem ends. */
function single(
  of: Flowering,
  { x, z, high, row }: Flower,
  { key, make, k, tone }: Kind,
  head: "open" | "none" | "dead",
  large = 1,
): Vec3 {
  const { planter, draw, care, haze = 0 } = of;
  const standing = standAt(of, x, z, k);
  const { few, size } = THIN.near(high);
  const at = { ...standing, size };
  const variant = planter.unlike(key, at.p, few, draw, 0.8);
  const { leaves, bloom, tip } = plan(key, variant, (own) =>
    make(own, THIN.of(variant)),
  );
  const isDead = head === "dead";
  planter.sow(`${key}-stem`, variant, leaves, {
    ...at,
    bag: "leaves",
    row: isDead ? deadRow(draw) : R.leaf,
    tone: isDead ? -0.14 : tone,
    ...lit(0.5),
  });
  if (head === "open") {
    const petals = bloom.length - 2;
    const isHazy = haze > 0 && draw() < care.bloom * 1.15;
    const shown = petals + (isHazy ? haze : 0);
    planter.sow(key, variant, bloom, {
      ...at,
      bag: "bloom",
      mark: size * large,
      full: Math.min(1, shown / (petals + 2) + 0.02),
      row,
      tone: wobble(draw, 0.1),
      ...lit(0.5),
    });
  }
  return placedAt(tip, at);
}

const beside = (draw: Draw, high: number): readonly Stroke[] => {
  const y = high * lerp(0.7, 1.05, draw());
  return [0, 1].map(() => touch(draw, y + wobble(draw, 0.08), 0.062, true));
};

/** The way a flower looks that turns to the sun. */
const sunward = (draw: Draw, stray: number, to: number): Vec3 =>
  normalized([
    wobble(draw, stray) + SUNUP[0] * to,
    1,
    wobble(draw, stray) + SUNUP[2] * to,
  ]);

/** A bowl of crumpled petals: shaded inside, with lit petals nearer the sun. */
function poppyPlan(draw: Draw, high: number): Headed {
  const { leaves, bloom } = sheet();
  const line = stem(leaves, draw, high, { wide: 0.0078, k: 0.3, steps: 4 });
  const tip = line.at(-1) as Vec3;
  const d = sunward(draw, 0.8, 0.4);
  const s = 0.06 * lerp(0.75, 1.2, draw());
  const u = normalized(cross(d, [0.3, 0.2, 1]));
  const w = cross(u, d);
  const look = { n: d, face: 0.45 };
  petal(bloom, {
    ...look,
    p: along(tip, d, s * 0.2),
    dir: u,
    w: s * 1.02,
    h: s * 0.8,
    mark: MARK.clump,
    tone: -0.24,
  });
  for (let i = 0; i < 4; i++) {
    const a = i * 1.571 + draw() * 0.6;
    const e = along(scale(u, Math.cos(a)), w, Math.sin(a));
    petal(bloom, {
      ...look,
      p: along(along(tip, e, s * 0.55), d, s * 0.35),
      dir: cross(d, e),
      w: s * 0.66,
      h: s * 0.46,
      tone: -0.03 + 0.17 * dot(e, SUNUP) + wobble(draw, 0.04),
      lift: 0.004,
    });
  }
  petal(bloom, {
    ...look,
    p: along(tip, d, s * 0.4),
    dir: u,
    w: s * 0.22,
    h: s * 0.18,
    row: R.dark,
    tone: 0.02,
    lift: 0.014,
  });
  return {
    leaves: leaves.all,
    bloom: [...bloom.all, ...beside(draw, high)],
    tip,
  };
}

const POPPY = { key: "poppy", make: poppyPlan, k: 0.3, tone: 0 } as const;

export function poppy(of: Flowering, flower: Flower): void {
  const { planter, draw } = of;
  const isDead = isGone(of);
  const age = draw();
  if (isDead || age < 0.12) {
    // A pod.
    dab(of, {
      p: single(of, flower, POPPY, isDead ? "dead" : "none"),
      n: calm(SUNUP),
      dir: UP,
      w: 0.022,
      h: 0.018,
      row: isDead ? R.straw : R.blue,
      tone: -0.02,
      face: 0.8,
    });
    return;
  }
  if (age >= 0.25) {
    single(of, flower, POPPY, "open");
    return;
  }
  // A bud, hanging its head.
  const top = single(of, flower, POPPY, "none");
  const out = ring(draw() * ROUND);
  leaf(planter.paint.bags.leaves, {
    p: top,
    dir: [out[0], 0.3, out[2]],
    long: 0.04,
    wide: 0.006,
    row: R.leaf,
    tone: -0.06,
    mark: MARK.flat,
  });
  dab(of, {
    p: along(top, out, 0.045),
    n: calm(SUNUP),
    dir: UP,
    w: 0.024,
    h: 0.014,
    row: R.moss,
    tone: -0.08,
  });
}

/** One flat head that looks at the sun, its shaded petals showing between the lit ones. */
function daisyPlan(draw: Draw, high: number, eye: number): Headed {
  const { leaves, bloom } = sheet();
  const line = stem(leaves, draw, high, { wide: 0.0068, k: 0.22, steps: 2 });
  const tip = line.at(-1) as Vec3;
  const d = sunward(draw, 0.7, 0.5);
  const t = USUAL * lerp(0.75, 1.2, draw());
  const look = { n: d, face: 0.4 };
  const flower = { ...look, w: t * 1.05, h: t * 0.92, mark: MARK.petal };
  petal(bloom, {
    ...flower,
    p: tip,
    dir: anyWay(draw),
    tone: -0.06,
    lift: 0.006,
  });
  petal(bloom, {
    ...flower,
    p: add(tip, [0, -t * 0.18, 0]),
    dir: anyWay(draw),
    tone: -0.28,
  });
  petal(bloom, {
    ...look,
    p: tip,
    dir: anyWay(draw),
    w: t * 0.36,
    h: t * 0.31,
    row: eye,
    tone: -0.04,
    lift: 0.014,
  });
  return {
    leaves: leaves.all,
    bloom: [...bloom.all, ...beside(draw, high)],
    tip,
  };
}

/** Half the width of a daisy. */
const USUAL = 0.036;

export interface Daisy extends Flower {
  /** Half the width of its head. */
  readonly size?: number;
  readonly eye?: number;
}

/** An ox-eye daisy, a cornflower or a cosmos. */
export function daisy(
  of: Flowering,
  { size = USUAL, eye = R.gold, ...flower }: Daisy,
): void {
  const isDead = isGone(of);
  const kind = {
    key: `daisy:${eye}`,
    make: (draw: Draw, high: number): Headed => daisyPlan(draw, high, eye),
    k: 0.22,
    tone: -0.01,
  };
  const head = isDead ? "dead" : "open";
  const top = single(of, flower, kind, head, size / USUAL);
  if (isDead) seedHead(of.planter.paint.bags.bloom, of.draw, top, 0.03);
}
