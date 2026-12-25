import { type Colors, type Leaning, leaned } from "./colors.ts";
import { GARDEN } from "./garden.ts";

/** The name of a ramp. Every palette has all of them, so a thing can stand in any country, and a border is a mix. */
export type Ramp = keyof typeof GARDEN;
export type Ramps = Readonly<Record<Ramp, Colors>>;

type Family = "leaf" | "earth" | "made" | "bloom";

const FAMILIES: Readonly<Record<Family, readonly Ramp[]>> = {
  leaf: [
    "leaf",
    "deep",
    "blue",
    "ivy",
    "moss",
    "crown",
    "oak",
    "birch",
    "woods",
    "mist",
    "lawn",
    "wild",
    "canna",
  ],
  earth: ["soil", "earth", "stone", "bark", "straw", "rust", "lichen", "bone"],
  made: [
    "ochre",
    "cream",
    "rosy",
    "clay",
    "slate",
    "timber",
    "white",
    "glass",
    "dark",
    "lead",
    "thatch",
  ],
  bloom: [
    "rose",
    "coral",
    "poppy",
    "sun",
    "gold",
    "lily",
    "daisy",
    "violet",
    "sky",
    "blossom",
  ],
};
const familyOf = new Map(
  (Object.entries(FAMILIES) as [Family, readonly Ramp[]][]).flatMap(
    ([family, names]) => names.map((name) => [name, family] as const),
  ),
);

/** Ramps that are another one by day, or wherever a country does not set them apart. */
const SAME: Partial<Record<Ramp, Ramp>> = {
  oak: "crown",
  room: "bark",
  glassHigh: "mist",
  glassLow: "blue",
};

/** A country as the garden leaned as a whole, by family or by ramp where one needs its own, with the ramps that make the country its own on top. */
export function countryOf({
  all,
  families = {},
  ramps,
}: {
  readonly all: Leaning;
  readonly families?: Partial<Record<Family | Ramp, Partial<Leaning>>>;
  readonly ramps: Partial<Ramps>;
}): Ramps {
  const colorsOf = (name: Ramp): Colors => {
    const same = SAME[name];
    const own = ramps[name];
    if (own !== undefined) return own;
    if (same !== undefined) return colorsOf(same);
    if (name === "lamp") return GARDEN.lamp;
    const family = familyOf.get(name);
    return leaned(GARDEN[name], {
      ...all,
      ...(family && families[family]),
      ...families[name],
    });
  };
  return Object.fromEntries(
    RAMPS.map((name) => [name, colorsOf(name)]),
  ) as Ramps;
}

/** Every ramp in the order in which it is counted. A mark keeps its ramp by that number. */
export const RAMPS = Object.keys(GARDEN) as readonly Ramp[];
