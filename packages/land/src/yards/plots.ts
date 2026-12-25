// Plans every yard of a land: its outline, the path from door to way, the gate, and a
// place for every bed and bush. It never asks for the finished height, so no square of
// ground is worked out for it and a whole world is planned at once.

import type { Placed } from "@gaia/plan";
import { keptStep } from "../care.ts";
import type { Land } from "../relief/land.ts";
import { signsFor } from "../signs/places.ts";
import { bedsOf } from "./beds.ts";
import { edgesOf } from "./edges.ts";
import { type Laid, growthOf } from "./growth.ts";
import { outlineOf } from "./outline.ts";
import { pathOf } from "./path.ts";
import { type Neighborhood, Site, neighborhoodOf } from "./site.ts";
import type { Yard } from "./yard.ts";

/** Cuts a length to millimeters. */
const cut = (v: number): number => Math.round(v * 1000) / 1000;

function plotOf(about: Neighborhood, p: Placed): Yard {
  const site = new Site(about, p);
  const care = keptStep(p.entity.quality);
  const outline = outlineOf(site);
  const path = pathOf(site);
  const edges = edgesOf(site, outline, path);
  const laid: Laid = { site, outline, path, edges };
  const growing = growthOf(laid, care);
  const plants = bedsOf(laid, growing);
  const { gate, runs } = edges;
  const widest = Math.max(...outline.rim);
  const beyond = (path ?? []).map(
    ([x, z]) => Math.hypot(x - p.x, z - p.z) - widest,
  );
  return {
    id: p.entity.id,
    x: p.x,
    z: p.z,
    radius: widest + 1.5 + Math.max(0, ...beyond),
    region: about.land.regions(p.x, p.z).a,
    isHome: site.isHome,
    rank: site.rank,
    care,
    ...(path === undefined ? {} : { path }),
    ...(gate === undefined ? {} : { gate }),
    runs,
    plants,
    spots: growing.spots,
    turn: p.turn,
    rim: Array.from(outline.rim, cut),
    seed: Math.floor(site.rand.fork("paint").next() * 90000) + 1,
  };
}

export function plotsOf(land: Land): Yard[] {
  const about = neighborhoodOf(land);
  return signsFor(
    about,
    about.buildings.map((p) => plotOf(about, p)),
  );
}
