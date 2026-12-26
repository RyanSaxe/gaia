// Makes a tree. It has more marks than anything else and stands in many places, so
// it comes in parts: those as painted, which are only wanted close to it, the few
// that stand for them, and clumps for wherever it is seen from farther off.

import { type Look, type Skin, coarsened, together } from "@gaia/pieces";
import { closeRecord } from "../close.ts";
import { laid } from "../laid.ts";
import { CLOSE } from "../records.ts";
import { ownClumps } from "./afar.ts";
import type { Grown, Painted } from "./form.ts";
import { lookOf } from "./looks.ts";
import type { Site } from "./site.ts";

/** Meters in which the corners of its wood are put together for afar, and how many corners it has to have. */
const WOOD = { cell: 0.14, least: 600 } as const;

/** Its wood from afar, and what is drawn of it at all distances. */
function woodOf(skins: readonly Skin[]): {
  readonly afar: readonly Skin[];
  readonly drawn: readonly Skin[];
} {
  const coarse = skins.map((skin) =>
    skin.count > WOOD.least ? coarsened(skin, WOOD.cell) : undefined,
  );
  const afar = skins.map((skin, i) => coarse[i] ?? skin);
  // Where nothing got coarser one and the same is drawn at every distance.
  if (coarse.every((skin) => skin === undefined)) return { afar, drawn: afar };
  const drawn = [
    ...skins.map((skin): Skin => ({ ...skin, range: "near" })),
    ...afar.map((skin): Skin => ({ ...skin, range: "afar" })),
  ];
  return { afar, drawn };
}

type Bags = Look["bags"];
type Bag = keyof Bags;

/** Parts its marks into those as painted and those that stand for them. */
function parted(bags: Bags): { readonly near: Bags; readonly rest: Bags } {
  const near: Bags = {};
  const rest: Bags = {};
  for (const [bag, levels] of Object.entries(bags)) {
    const { near: own, ...others } = levels;
    if (own !== undefined) {
      near[bag as Bag] = { radius: levels.radius, near: own };
    }
    if (others.far !== undefined) rest[bag as Bag] = others;
  }
  return { near, rest };
}

export function makeTree(painted: Painted, site: Site): Grown {
  const { name, uses } = painted;
  let afar: readonly Skin[] = [];
  const { look, strokes } = lookOf(painted.paints, {
    packing: { ...painted.packing, body: "tree" },
    shaping: {},
    dress: (skins) => {
      const wood = woodOf(skins);
      ({ afar } = wood);
      return wood.drawn;
    },
  });
  const { near, rest } = parted(look.bags);
  const isSoft = near.stains !== undefined || near.beams !== undefined;
  const { records, close, own } = ownClumps(name, uses, site, "crown");
  const hasNear = Object.keys(near).length > 0;
  return {
    made: {
      records: [
        laid(painted.record({ ...look, bags: rest }, isSoft)),
        ...records,
      ],
      afar: { ...painted.afar(strokes), ...own, wood: together(afar) },
      parts: site.justUsed(),
    },
    close: [
      ...(hasNear
        ? [
            closeRecord(CLOSE.near(name), {
              type: "near",
              build: name,
              bags: near,
            }),
          ]
        : []),
      ...close,
    ],
  };
}
