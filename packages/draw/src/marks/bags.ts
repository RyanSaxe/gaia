// How the marks of each bag take the light, and between which sizes they are drawn.
// Sizes are half the longer side of a mark in pixels of the film.

import { BAGS, type Bag } from "@gaia/forms";
import type { Values } from "../gl/program.ts";

interface BagLook {
  /** A wash that is blended over what lies under it. */
  readonly isSoft: boolean;
  /** A blade, which takes exactly the value of the ground it stands on. */
  readonly isBlade: boolean;
  /** Whether it throws a shadow. Those that lie flat on something don't. */
  readonly isCast: boolean;
  /** Smaller marks are thinned, and those that are left grow for them. */
  readonly least: number;
  readonly most: number;
  /** How far their tones lie apart by chance. */
  readonly jitter: number;
  /** Meters a mark is lifted toward the sun before it asks for its shade, so that a mass doesn't speckle itself. */
  readonly bias: number;
  /** How far it shades itself by its tone instead of taking the cast shade. */
  readonly own: number;
  /** How much sun comes through a leaf. */
  readonly thru: number;
  /** Holes in the shadow of a crown. */
  readonly gap: number;
  /** Nearer than so many meters marks fade away, so that no loose leaf hangs before the eye. */
  readonly near: number;
  readonly uneven: number;
  readonly grad: number;
  readonly alpha: number;
  /** How raggedly a plain wash dries at its rim. */
  readonly dry: number;
}

/** What a bag has unless it says otherwise. */
const USUAL: BagLook = {
  isSoft: false,
  isBlade: false,
  isCast: false,
  least: 1.9,
  most: 400,
  jitter: 0.05,
  bias: 0,
  own: 0,
  thru: 0,
  gap: 0,
  near: 0,
  uneven: 0.05,
  grad: 0.06,
  alpha: 0.42,
  dry: 0.7,
};

const LOOKS: Readonly<Record<Bag, Partial<BagLook>>> = {
  stains: {
    isSoft: true,
    least: 0,
    most: 900,
    jitter: 0.03,
    alpha: 0.42,
    dry: 0.7,
    bias: 0.05,
  },
  // Light in the air, which thins out as one walks up to it.
  beams: {
    isSoft: true,
    least: 0,
    most: 620,
    jitter: 0,
    alpha: 0.17,
    dry: 0.95,
    bias: 4,
    near: 16,
  },
  canopy: {
    isCast: true,
    least: 2.2,
    most: 34,
    near: 3.6,
    thru: 0.3,
    bias: 0.9,
    gap: 0.42,
    own: 0.86,
  },
  grass: { isBlade: true, least: 1.6, jitter: 0.02, grad: 0.085, uneven: 0 },
  solids: { isCast: true, least: 1.6, bias: 0.05, grad: 0.05 },
  leaves: {
    isCast: true,
    least: 2.3,
    most: 70,
    near: 1.3,
    jitter: 0.07,
    thru: 0.5,
    bias: 0.28,
    uneven: 0.06,
  },
  bloom: { isCast: true, least: 1.1, near: 1.3, bias: 0.12, thru: 0.15 },
  // Woods.
  far: {
    isCast: true,
    least: 2.5,
    most: 46,
    near: 5,
    own: 0.62,
    jitter: 0.07,
    thru: 0.25,
    bias: 0.8,
    uneven: 0.06,
  },
};

/** How far values lean toward the steps of a brush that holds one color. Blades would show those steps as rings on the ground. */
const GOUACHE = 0.45;

/** A bag as everybody who draws marks knows it. */
export interface Look {
  readonly number: number;
  readonly bag: Bag;
  readonly isSoft: boolean;
  readonly isBlade: boolean;
  readonly isCast: boolean;
  readonly least: number;
  readonly near: number;
  /** What its programs are told. */
  readonly values: Values;
  /** The wash of a plain mark dries otherwise than that of a part. */
  readonly rim: {
    readonly plain: readonly [low: number, high: number];
    readonly part: readonly [low: number, high: number];
  };
}

const RIM = 0.27;

function lookOf(bag: Bag, number: number): Look {
  const look = { ...USUAL, ...LOOKS[bag] };
  const { isSoft, isBlade, isCast, least, near, dry } = look;
  return {
    number,
    bag,
    isSoft,
    isBlade,
    isCast,
    least,
    near,
    values: {
      uBias: look.bias,
      uGouache: isBlade ? 0 : GOUACHE,
      uMax: look.most,
      uJit: look.jitter,
      uOwn: look.own,
      uThru: look.thru,
      uGap: look.gap,
      uNear: near,
      uUneven: look.uneven,
      uGrad: look.grad,
      uAlpha: look.alpha,
    },
    rim: { plain: [RIM - dry / 2, RIM + dry / 2], part: [0.15, 0.55] },
  };
}

/** Every bag, in the order in which soft ones lie on each other. */
export const LOOK_OF = Object.fromEntries(
  BAGS.map((bag, i) => [bag, lookOf(bag, i)]),
) as Readonly<Record<Bag, Look>>;
