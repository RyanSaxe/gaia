// Which way a living tree is drawn: as a whip while it is young, along its stems
// if it is a birch or a fir, and from a plan of masses otherwise.

import type { Age } from "../form.ts";
import { R } from "../paint/light.ts";
import type { Ask, Trunk } from "./bole.ts";
import { birches } from "./birches.ts";
import type { Plan } from "./dome.ts";
import { firs } from "./firs.ts";
import type { Mass } from "./grow.ts";
import { reachOf } from "./growth.ts";
import { BROADLEAF, type Turning } from "./leafing.ts";
import { type Grown, living } from "./living.ts";
import {
  NATURES,
  type Nature,
  type Species,
  type Stance,
  WHITE,
} from "./natures.ts";
import { grownAs } from "./stance.ts";
import { weep } from "./weep.ts";
import type { Fate } from "./wither.ts";
import { SLIM, young } from "./young.ts";

/** What each age does to a crown. A ruined tree has none. */
const FATES: Readonly<Record<Exclude<Age, 4>, Fate>> = {
  0: { lost: 0, full: 1, torn: 0, turning: 0 },
  1: { lost: 0, full: 0.88, torn: 0, turning: 0.08 },
  2: { lost: 0.36, full: 0.52, torn: 1, turning: 0.58 },
  3: { lost: 0.74, full: 0.32, torn: 2, turning: 0.76 },
};
/** The other ways in which a tree fails on its feet: one whole side has gone, or its heart has. */
const HALF: Fate = {
  lost: 0.62,
  full: 0.44,
  torn: 2,
  turning: 0.68,
  lopsided: 1,
};
const HOLLOW: Fate = {
  lost: 0.58,
  full: 0.42,
  torn: 2,
  turning: 0.64,
  lopsided: 0.5,
};

/** A birch stands and wears its leaves in ways of its own, but while it is young it is a whip like the others. */
export const BIRCH: Omit<Nature, "plan"> = {
  tall: 1.2,
  wide: 0.6,
  bark: "birch",
  leaf: { ...BROADLEAF, tone: 0.06 },
};
export const FIR: Omit<Nature, "plan"> = {
  tall: 1.42,
  wide: 0.6,
  bark: "furrowed",
  leaf: { ...BROADLEAF, row: R.blue, under: R.blue },
};

interface Chosen {
  readonly species: Species;
  readonly stance: Stance;
  readonly age: Exclude<Age, 4>;
}

export interface Stood {
  readonly trunks: readonly Trunk[];
  readonly radius: number;
  readonly height: number;
  /** How far its roots spread. */
  readonly roots: number;
  /** Its limbs, if it has any that could carry a swing. */
  readonly limbs?: Pick<Grown, "boughs" | "thickness">;
}

/** What has become of a tree, and whether its trunk is hollow for it. */
function fateOf(
  { draw, weight }: Ask,
  age: Chosen["age"],
): { readonly fate: Fate; readonly isHollowed: boolean } {
  const way = draw("way")();
  const isSick = age === 3 && weight > 0;
  const isHollowed = isSick && way < 0.35 && weight > 1;
  if (isHollowed) return { fate: HOLLOW, isHollowed };
  return { fate: isSick && way < 0.7 ? HALF : FATES[age], isHollowed };
}

/** The leaves a tree wears at this age. */
function wornAt(species: Species, { leaf }: Nature, age: Age): Nature["leaf"] {
  // A thriving crown holds a little more light than one that is merely well.
  if (age === 0) return { ...leaf, tone: leaf.tone + 0.025 };
  // A tree that is no longer in blossom is in plain leaf.
  return species === "blossom" && age > 1 ? NATURES.thorn.leaf : leaf;
}

/** A hill thorn or a lime that does well is in flower among its leaves. */
const FLOWERS: Partial<Record<Species, Turning>> = {
  thorn: { to: { row: R.daisy, under: R.daisy, tone: -0.12 }, share: 0.24 },
  lime: { to: { row: R.wild, under: R.wild, tone: 0.05 }, share: 0.15 },
};

function planned(
  { draw, weight, H, W }: Ask,
  { species, stance, age }: Chosen,
  { plan }: Nature,
): Plan {
  const drawn = plan(draw("plan"), { weight, H, W }, stance);
  // A poplar has its other stems already.
  const isRow = species === "poplar" && stance === "parted";
  const as = isRow ? "spreading" : stance;
  const grown = grownAs(as, drawn, draw("stance"), H);
  if (species === "blossom" && age < 2 && draw("fruit")() < 0.45) {
    const masses = grown.masses.map((mass) => ({ ...mass, tint: WHITE }));
    return { ...grown, masses };
  }
  const bloom = age === 0 && weight > 1 ? FLOWERS[species] : undefined;
  if (bloom === undefined) return grown;
  const masses = grown.masses.map((mass, i): Mass => {
    const share = bloom.share * (0.55 + 0.9 * ((i * 0.618) % 1));
    return { ...mass, turn: { ...bloom, share } };
  });
  return { ...grown, masses };
}

export function standing(ask: Ask, chosen: Chosen): Stood {
  const { species, stance, age } = chosen;
  const { weight, H } = ask;
  const { fate, isHollowed } = fateOf(ask, age);
  if (species === "fir") {
    return { ...firs(ask, stance, fate), height: H, roots: 0.9 };
  }
  if (weight === 0 || (weight === 1 && SLIM.has(species))) {
    const { bark, leaf } = species === "birch" ? BIRCH : NATURES[species];
    const risen = young(ask, { species, stance, leaf, bark, fate });
    return { ...risen, roots: weight > 0 ? 0.7 : 0.3 };
  }
  if (species === "birch") {
    return { ...birches(ask, stance, fate), height: H * 1.04, roots: 0.7 };
  }
  return crowned(ask, { ...chosen, species }, fate, isHollowed);
}

/** A tree whose crown is planned as masses of leaves. */
function crowned(
  ask: Ask,
  chosen: Chosen & { readonly species: keyof typeof NATURES },
  fate: Fate,
  isHollowed: boolean,
): Stood {
  const { species, stance, age } = chosen;
  const own = NATURES[species];
  const leaf = wornAt(species, own, age);
  const plan = planned(ask, chosen, own);
  const isWillow = species === "willow";
  const isOld = species === "elder" && ask.weight > 1;
  const isHollow = isOld || (isHollowed && own.bark === "furrowed");
  // Most leaves of a willow hang from its crown.
  const crown = isWillow ? { ...ask, leaves: ask.leaves * 0.3 } : ask;
  const { trunks, lobes, nodes, ...limbs } = living(crown, {
    plan,
    nature: { bark: own.bark, leaf },
    fate,
    isHollow: isHollow && stance !== "parted",
    isTorn: age === 3,
  });
  if (isWillow) weep(ask, lobes, nodes, own.leaf, fate.full);
  const { masses, roots } = plan;
  return {
    trunks,
    limbs,
    roots,
    radius: Math.max(...masses.map(({ c, r }) => reachOf(c) + r[0])),
    height: Math.max(...masses.map(({ c, r }) => c[1] + r[1])),
  };
}
