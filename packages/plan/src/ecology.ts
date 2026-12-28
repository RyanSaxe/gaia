// Coherent district ecological kits: every region's landform, ground, woodland,
// water and palette select a compatible ensemble of structures, props and flora
// while banning clashing items (such as giant mushrooms in sunlit village hills).

import type { Near, Seat } from "./blocks.ts";
import type { RegionChosen } from "./character.ts";

/** High-level ecological archetype derived from a region's closed choices and palette. */
export type DistrictHabitat =
  | "sunlit-village"
  | "orchard-vale"
  | "deep-wood"
  | "windswept-upland"
  | "waterside-haven";

/** Hard ecological ban stronger than an explicit judge preference (~ln(1e-6) = -13.8). */
const BAN = -24;

const DEEP_WOOD_GROUNDS = new Set(["moss-floor"]);
const SUNNY_GROUNDS = new Set(["dry-grass", "tall-meadow"]);
const NO_MUSHROOM_GROUNDS = new Set([
  "tall-meadow",
  "dry-grass",
  "short-turf",
  "heath",
]);
const NO_MUSHROOM_WOODS = new Set(["open", "orchard", "lone-trees"]);
const WOODED_LANDS = new Set(["old-wood", "pine-stand", "copses"]);
const NO_SUNFLOWER_GROUNDS = new Set(["moss-floor", "sedge", "heath"]);
const NO_SUNFLOWER_WOODS = new Set(["old-wood", "pine-stand"]);
const UPLAND_PALETTES = new Set(["moor", "hill"]);
const UPLAND_LANDFORMS = new Set(["stone-tor", "long-ridge"]);

function isDeepWood(chosen: RegionChosen, palette: string): boolean {
  if (
    palette === "forest" ||
    DEEP_WOOD_GROUNDS.has(chosen.ground) ||
    chosen.woodland === "old-wood"
  ) {
    return true;
  }
  return (
    chosen.woodland === "pine-stand" &&
    !SUNNY_GROUNDS.has(chosen.ground) &&
    palette !== "orchard" &&
    palette !== "lake"
  );
}

function isWaterside(chosen: RegionChosen, palette: string): boolean {
  return (
    palette === "lake" ||
    chosen.ground === "sedge" ||
    chosen.water === "marsh" ||
    (chosen.settling === "waterside" && chosen.water !== "dry")
  );
}

function isUpland(chosen: RegionChosen, palette: string): boolean {
  return (
    UPLAND_PALETTES.has(palette) ||
    chosen.ground === "heath" ||
    UPLAND_LANDFORMS.has(chosen.landform)
  );
}

/** Classifies a region into its coherent ecological habitat. */
export function habitatOf(
  chosen: RegionChosen,
  palette: string,
): DistrictHabitat {
  if (isDeepWood(chosen, palette)) return "deep-wood";
  if (isWaterside(chosen, palette)) return "waterside-haven";
  if (isUpland(chosen, palette)) return "windswept-upland";
  if (palette === "orchard" || chosen.woodland === "orchard") {
    return "orchard-vale";
  }
  return "sunlit-village";
}

/** Whether a spot is genuinely deep shaded woodland floor where mushrooms belong. */
export function allowsMushrooms(
  chosen: RegionChosen,
  palette: string,
  near: readonly Near[],
): boolean {
  if (NO_MUSHROOM_GROUNDS.has(chosen.ground)) return false;
  if (NO_MUSHROOM_WOODS.has(chosen.woodland)) return false;
  if (chosen.ground === "moss-floor") return true;
  return (
    palette === "forest" &&
    (chosen.woodland === "old-wood" || near.includes("wood"))
  );
}

/** Whether a spot is sunlit cultivated or pastoral ground where sunflowers and scarecrows belong. */
export function allowsSunflowers(
  chosen: RegionChosen,
  palette: string,
): boolean {
  return (
    palette !== "forest" &&
    !NO_SUNFLOWER_GROUNDS.has(chosen.ground) &&
    !NO_SUNFLOWER_WOODS.has(chosen.woodland) &&
    chosen.water !== "marsh" &&
    chosen.landform !== "stone-tor"
  );
}

const WILDING_EXTRAS: Readonly<
  Record<DistrictHabitat, Readonly<Record<string, number>>>
> = {
  "deep-wood": { "cypress-row": -14, "chalk-outcrop": 0.4 },
  "windswept-upland": { "chalk-outcrop": 2.4, "cypress-row": 1.6 },
  "waterside-haven": { "cypress-row": 1.2, "chalk-outcrop": 0.5 },
  "sunlit-village": { "cypress-row": 1.7, "chalk-outcrop": 0.4 },
  "orchard-vale": { "cypress-row": 1.7, "chalk-outcrop": 0.4 },
};

function allowsHollowLog(chosen: RegionChosen): boolean {
  const wooded =
    WOODED_LANDS.has(chosen.woodland) || chosen.ground === "moss-floor";
  return (
    wooded && chosen.ground !== "tall-meadow" && chosen.ground !== "short-turf"
  );
}

function gated(allowed: boolean, high: boolean, a: number, b: number): number {
  if (!allowed) return BAN;
  return high ? a : b;
}

function wildingLean(
  habitat: DistrictHabitat,
  chosen: RegionChosen,
  palette: string,
  near: readonly Near[],
  waterDist: number,
): Record<string, number> {
  const wet = chosen.water !== "dry" || waterDist <= 8;
  const sunny = habitat === "sunlit-village" || habitat === "orchard-vale";
  const byWater = habitat === "waterside-haven" || waterDist <= 8;
  return {
    ...WILDING_EXTRAS[habitat],
    "mushroom-ring": allowsMushrooms(chosen, palette, near) ? 1.4 : BAN,
    "sunflower-scarecrow": gated(
      allowsSunflowers(chosen, palette),
      sunny,
      1.8,
      0.7,
    ),
    "bamboo-grove": gated(wet, byWater, 2.2, 0.8),
    "hollow-log": gated(
      allowsHollowLog(chosen),
      habitat === "deep-wood",
      2.4,
      0.6,
    ),
  };
}

function yardcraftLean(
  habitat: DistrictHabitat,
  seat: Seat,
): Record<string, number> {
  const byHabitat: Readonly<Record<DistrictHabitat, Record<string, number>>> = {
    "sunlit-village": {
      pergola: 1.8,
      "trellis-row": 1.5,
      "brick-oven": 1.4,
      haystack: 0.4,
      dovecote: -0.6,
    },
    "orchard-vale": {
      "trellis-row": 1.9,
      pergola: 1.7,
      "brick-oven": 1.1,
      haystack: 0.5,
      dovecote: -0.8,
    },
    "deep-wood": {
      "brick-oven": 1.8,
      "trellis-row": 1.1,
      pergola: 0.9,
      haystack: -1.6,
      dovecote: -2.0,
    },
    "windswept-upland": {
      haystack: 1.9,
      "brick-oven": 1.5,
      "trellis-row": 1.1,
      pergola: -0.6,
      dovecote: -1.4,
    },
    "waterside-haven": {
      pergola: 1.8,
      "trellis-row": 1.4,
      "brick-oven": 1.0,
      haystack: -1.2,
      dovecote: -1.5,
    },
  };
  const lean: Record<string, number> = { ...byHabitat[habitat] };
  // Dovecotes belong beside homesteads rather than dotted across open countryside.
  if (seat !== "garden") {
    lean["dovecote"] = (lean["dovecote"] ?? 0) - 2.6;
  }
  return lean;
}

function workingLean(
  habitat: DistrictHabitat,
  chosen: RegionChosen,
  palette: string,
  waterDist: number,
): Record<string, number> {
  const byHabitat: Readonly<Record<DistrictHabitat, Record<string, number>>> = {
    "sunlit-village": {
      greenhouse: 1.8,
      workshop: 1.4,
      granary: 1.2,
      "bell-tower": 0.9,
      archive: 0.7,
      windmill: 0.4,
    },
    "orchard-vale": {
      greenhouse: 2.0,
      granary: 1.4,
      workshop: 1.2,
      windmill: 0.8,
      archive: 0.7,
    },
    "deep-wood": {
      workshop: 1.7,
      archive: 1.5,
      granary: 1.2,
      "bell-tower": 0.6,
      windmill: -2.0,
      lighthouse: -16,
    },
    "windswept-upland": {
      windmill: 1.9,
      observatory: 1.5,
      "bell-tower": 1.3,
      granary: 1.0,
      workshop: 1.0,
      archive: 0.9,
    },
    "waterside-haven": {
      watermill: 2.0,
      lighthouse: 1.5,
      greenhouse: 1.2,
      workshop: 1.0,
      granary: 0.8,
    },
  };
  const lean: Record<string, number> = { ...byHabitat[habitat] };
  if (chosen.water === "dry" && palette !== "lake" && waterDist > 28) {
    lean["lighthouse"] = BAN;
  }
  if (chosen.landform === "sunk-dell") {
    lean["lighthouse"] = Math.min(lean["lighthouse"] ?? 0, -16);
    lean["windmill"] = (lean["windmill"] ?? 0) - 2.4;
  }
  if (chosen.water === "dry" && waterDist > 22) {
    lean["watermill"] = BAN;
  }
  return lean;
}

const CIVIC_BY_HABITAT: Readonly<
  Record<DistrictHabitat, Record<string, number>>
> = {
  "sunlit-village": {
    gazebo: 1.4,
    fountain: 1.4,
    "market-stall": 1.2,
    sundial: 1.0,
    abbey: -0.7,
  },
  "orchard-vale": {
    gazebo: 1.6,
    sundial: 1.3,
    fountain: 1.2,
    "market-stall": 1.0,
    abbey: -0.7,
  },
  "deep-wood": {
    abbey: 1.8,
    "covered-bridge": 1.0,
    fountain: 0.8,
    "market-stall": -1.3,
  },
  "windswept-upland": {
    sundial: 1.6,
    abbey: 1.4,
    "aqueduct-arch": 1.2,
    "market-stall": -0.9,
  },
  "waterside-haven": {
    "covered-bridge": 1.8,
    fountain: 1.2,
    "market-stall": 1.2,
    gazebo: 1.0,
    "aqueduct-arch": 1.0,
  },
};

const WAYFINDING_BY_HABITAT: Readonly<
  Record<DistrictHabitat, Record<string, number>>
> = {
  "sunlit-village": {
    lychgate: 1.3,
    "street-lantern": 1.2,
    "bench-alcove": 1.0,
    noticeboard: 0.9,
  },
  "orchard-vale": {
    lychgate: 1.4,
    "bench-alcove": 1.2,
    "street-lantern": 1.0,
    noticeboard: 0.8,
  },
  "deep-wood": {
    milestone: 1.5,
    "street-lantern": 1.1,
    "bench-alcove": 0.9,
    noticeboard: -0.6,
  },
  "windswept-upland": {
    milestone: 1.6,
    "bench-alcove": 1.2,
    "street-lantern": 0.8,
    lychgate: -0.6,
  },
  "waterside-haven": {
    "street-lantern": 1.4,
    noticeboard: 1.2,
    lychgate: 1.0,
    "bench-alcove": 0.8,
  },
};

const FLORA_BY_HABITAT: Readonly<
  Record<
    DistrictHabitat,
    Readonly<Record<string, Readonly<Record<string, number>>>>
  >
> = {
  "sunlit-village": {
    "tree.species": {
      lime: 0.9,
      blossom: 0.7,
      oak: 0.5,
      maple: 0.5,
      fir: -0.7,
    },
    "shrub.form": {
      cottage: 0.9,
      hydrangea: 0.8,
      rose: 0.7,
      lilac: 0.7,
      bramble: -0.7,
      juniper: -0.6,
    },
    "flowers.planting": {
      border: 0.8,
      lavender: 0.8,
      daisies: 0.7,
      spires: 0.6,
      bluebells: -0.7,
    },
    "rock.form": { wall: 0.7, steps: 0.6, standing: -0.7 },
  },
  "orchard-vale": {
    "tree.species": {
      blossom: 1.1,
      lime: 0.8,
      maple: 0.6,
      birch: 0.5,
      fir: -0.8,
      pine: -0.8,
    },
    "shrub.form": {
      cottage: 0.8,
      lilac: 0.9,
      rose: 0.8,
      hydrangea: 0.7,
      bramble: -0.8,
    },
    "flowers.planting": {
      border: 0.8,
      daisies: 0.8,
      lavender: 0.7,
      meadow: 0.5,
    },
    "rock.form": { wall: 0.6, steps: 0.6, slabs: -0.6 },
  },
  "deep-wood": {
    "tree.species": {
      oak: 0.8,
      beech: 0.9,
      fir: 0.7,
      cedar: 0.8,
      pine: 0.6,
      elder: 0.5,
      blossom: -0.7,
    },
    "shrub.form": {
      fern: 1.0,
      berry: 0.8,
      bramble: 0.6,
      juniper: 0.5,
      topiary: -0.9,
    },
    "flowers.planting": {
      foxgloves: 1.0,
      bluebells: 1.0,
      border: 0.3,
      poppies: -0.8,
      daisies: -0.6,
    },
    "rock.form": { mossy: 1.1, boulders: 0.6 },
  },
  "windswept-upland": {
    "tree.species": {
      pine: 0.9,
      thorn: 0.9,
      birch: 0.6,
      oak: 0.4,
      willow: -0.8,
    },
    "shrub.form": {
      broom: 1.0,
      juniper: 0.9,
      berry: 0.6,
      hydrangea: -0.7,
      topiary: -0.8,
    },
    "flowers.planting": {
      poppies: 0.9,
      meadow: 0.8,
      daisies: 0.7,
      lavender: 0.6,
      bluebells: -0.8,
    },
    "rock.form": {
      slabs: 1.0,
      boulders: 0.8,
      wall: 0.7,
      standing: 0.6,
      cairn: 0.6,
    },
  },
  "waterside-haven": {
    "tree.species": {
      willow: 1.1,
      poplar: 0.8,
      birch: 0.7,
      lime: 0.5,
      thorn: -0.6,
    },
    "shrub.form": {
      fern: 0.9,
      hydrangea: 0.8,
      lilac: 0.6,
      cottage: 0.5,
      broom: -0.7,
    },
    "flowers.planting": {
      irises: 1.2,
      lilies: 0.8,
      border: 0.6,
      daisies: 0.5,
      poppies: -0.6,
    },
    "rock.form": { mossy: 0.9, steps: 0.8, boulders: 0.5 },
  },
};

function civicLean(
  habitat: DistrictHabitat,
  chosen: RegionChosen,
  waterDist: number,
): Record<string, number> {
  const lean: Record<string, number> = { ...CIVIC_BY_HABITAT[habitat] };
  if (chosen.water === "dry" && waterDist > 16) {
    lean["covered-bridge"] = BAN;
    lean["aqueduct-arch"] = BAN;
  }
  return lean;
}

const HOME_TRADITION_BY_HABITAT: Readonly<
  Record<DistrictHabitat, Readonly<Record<string, number>>>
> = {
  "sunlit-village": {
    thatch: 1.5,
    halftimber: 1.4,
    villa: 0.6,
    shingle: -0.4,
    slate: -1.1,
    turf: -1.2,
  },
  "orchard-vale": {
    villa: 1.6,
    thatch: 1.4,
    halftimber: 0.8,
    slate: -1.2,
    turf: -1.0,
  },
  "deep-wood": {
    shingle: 1.7,
    turf: 1.3,
    halftimber: 0.6,
    villa: -1.4,
    slate: -0.4,
  },
  "windswept-upland": {
    slate: 1.7,
    turf: 1.3,
    shingle: 0.5,
    villa: -1.3,
    thatch: -0.9,
  },
  "waterside-haven": {
    halftimber: 1.4,
    villa: 1.4,
    shingle: 0.8,
    turf: -1.1,
  },
};

/** Ecological leanings for a block's closed choice inside a region's district kit. */
export function ecologyLean(
  blockId: string,
  choiceName: string,
  chosen: RegionChosen,
  palette: string,
  near: readonly Near[],
  seat: Seat,
  waterDist: number,
): Record<string, number> {
  const habitat = habitatOf(chosen, palette);
  const key = `${blockId}.${choiceName}`;
  switch (key) {
    case "wilding.kind":
      return wildingLean(habitat, chosen, palette, near, waterDist);
    case "yardcraft.kind":
      return yardcraftLean(habitat, seat);
    case "working.kind":
      return workingLean(habitat, chosen, palette, waterDist);
    case "civic.kind":
      return civicLean(habitat, chosen, waterDist);
    case "wayfinding.kind":
      return { ...WAYFINDING_BY_HABITAT[habitat] };
    case "home.tradition":
      return { ...HOME_TRADITION_BY_HABITAT[habitat] };
    default: {
      const flora = FLORA_BY_HABITAT[habitat][key];
      return flora === undefined ? {} : { ...flora };
    }
  }
}
