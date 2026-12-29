// Homes, from a garden hut to a great house that grew over generations. A plan says
// which volumes stand and how they lean on one another. The painters raise and dress
// them, and then the years go by.

import type { Stream, Vec3 } from "@gaia/numbers";
import type { Age, Form, Lamp, Weight } from "../form.ts";
import type { Paint, Parts } from "../paint/paint.ts";
import { settle, thinned } from "./aging.ts";
import { plantBorders } from "./borders.ts";
import { CARE } from "./care.ts";
import { raiseChimneys } from "./chimneys.ts";
import { clad } from "./cladding.ts";
import { decayed } from "./decay.ts";
import { doorway } from "./door.ts";
import { raiseDormers } from "./dormers.ts";
import { raiseDrum } from "./drum.ts";
import type { Land } from "./ground.ts";
import type { Growth } from "./growths.ts";
import { keepHouse } from "./household.ts";
import { growIndoors, strewRubble } from "./indoors.ts";
import { Openings } from "./openings.ts";
import { Places } from "./places.ts";
import { type HomePlan, planHome } from "./plan.ts";
import { PorchRoof, buildPorch } from "./porch.ts";
import { Roofing } from "./roofing.ts";
import { glasshouses, openStores } from "./sheds.ts";
import { Site } from "./site.ts";
import { roofOver } from "./slopes.ts";
import { solidsOf } from "./solids.ts";
import { placeIn } from "./space.ts";
import { Stairs, deckOf } from "./stairs.ts";
import { type Climber, tasteOf } from "./taste.ts";
import { planed } from "./timber.ts";
import { closeWalls } from "./tops.ts";
import { TRADITIONS } from "./traditions.ts";
import { doorFaceOf, raiseWalls } from "./walls.ts";
import { hangWisteria } from "./wisteria.ts";

export interface HomeAsked {
  /** Who built it, and out of what. */
  readonly tradition: keyof typeof TRADITIONS;
  readonly growth: Growth;
  readonly climber: Climber;
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
  /** The land it stands on, if that isn't level. */
  readonly land?: Land;
}

/** The marks a home of each weight may have. */
const BUDGETS = [40_000, 80_000, 120_000, 170_000, 250_000] as const;

/** Builds the front door. It comes first, for every window makes way for it. */
function frontDoor(site: Site): void {
  const { x, wall: volume } = site.plan.door;
  const sill = deckOf(site);
  if (volume.round) {
    const face = doorFaceOf(volume);
    doorway(site, face, { x: 0, sill, wide: 0.82, tall: 1.8 });
    return;
  }
  const wall = site.walls.find((w) => w.volume === volume && w.n[2] > 0.9);
  if (wall === undefined) throw new Error("The door of a home has no wall");
  const at = wall.back.elements[12] + x * wall.n[2];
  const top = wall.top(at);
  const size = site.isHut
    ? { wide: 0.82, tall: Math.min(1.8, top - 0.3) }
    : { tall: Math.min(2.08, top - 0.38) };
  doorway(site, wall, { x: at, sill, ...size });
}

/** Raises and dresses a home, and gives back what it is painted with and where its chimneys open. */
function built(
  site: Site,
  parts: Parts,
): { readonly paints: Paint[]; readonly pots: readonly Vec3[] } {
  const { plan, seed, isHut } = site;
  const porch = new PorchRoof(site);
  const roofs = [...plan.volumes, ...(porch.roof ? [porch.roof] : [])];
  const roofing = new Roofing(site);
  const openings = new Openings(site, roofs);
  const stairs = new Stairs(site);
  const places = new Places(site);
  frontDoor(site);
  const kitchen = openings.kitchenDoor();
  openings.fill();
  const grown = clad(site);
  for (const [i, v] of plan.volumes.entries()) {
    const own = seed + 200 + i * 20;
    if (v.round) raiseDrum(roofing, v, own, roofs);
    else if (v.beneath === undefined && v.skin !== "glass") {
      const how = { seed: own, give: isHut ? 0.4 : 1 };
      const sheets = roofOver(roofing, v, how);
      closeWalls(site, v, sheets, grown);
    }
  }
  raiseDormers(roofing, porch);
  buildPorch(roofing, porch, stairs);
  openStores(site);
  const pots = raiseChimneys(site);
  glasshouses(site);
  hangWisteria(site);
  keepHouse({ roofing, stairs, places, kitchen });
  strewRubble(site);
  site.ground.feet();
  stairs.descend();
  const indoors = growIndoors(site, parts);
  return {
    paints: [site.paint, ...indoors, plantBorders(site, places, parts)],
    pots,
  };
}

/** Lamplight: a pool before the door, and one before each of the two widest windows at the front where somebody is at home. */
function lampsOf({ plan, care, holes }: Site): Lamp[] {
  if (care.tended <= 0) return [];
  const { door } = plan;
  const porch: Lamp = { at: [door.x, 1.2, door.z + 2.5], reach: 8 };
  if (care.tended <= 0.3) return [porch];
  const windows = holes
    .filter(
      ({ sill, y, wall }) => sill !== undefined && y < 1.4 && wall.n[2] > 0.5,
    )
    .toSorted((a, b) => b.w - a.w)
    .slice(0, 2)
    .map(({ x, wall }): Lamp => {
      const p = placeIn(wall.frame, x, 0, 0);
      return { at: [p[0], 0.9, p[2] + 0.9], reach: 4.6 };
    });
  return [porch, ...windows];
}

/** How far the walls of a home reach from its middle. */
const radiusOf = ({ volumes }: HomePlan): number =>
  Math.max(
    ...volumes.flatMap((v) => {
      if (v.round) return [Math.hypot(v.x, v.z) + v.radius];
      return [-v.wide[-1], v.wide[1]].flatMap((x) =>
        [-v.l / 2, v.l / 2].map((z) => {
          const p = placeIn(v.frame, x, 0, z);
          return Math.hypot(p[0], p[2]);
        }),
      );
    }),
  );

export function home(asked: HomeAsked, parts: Parts): Form {
  const { tradition, growth, climber, weight, age, rand, land } = asked;
  const t = TRADITIONS[tradition];
  const care = CARE[age];
  const planned = planHome(rand.fork("plan"), weight, growth, t);
  const seed = 1 + Math.floor(rand.fork("paint").next() * 90_000);
  const like = tasteOf(rand.fork("taste"), t, care, climber, planned);
  const { plan, ruins } = decayed(planned, care, rand.fork("fate"));
  const given = { plan, t, care, like, seed, land };
  const site = new Site(given, raiseWalls(given, ruins), parts);
  const { paint, uses } = site;
  paint.built.grained(planed(site, paint.built.draw));
  const { paints, pots } = built(site, parts);
  thinned(paints, uses, BUDGETS[weight], seed);
  settle(paints, uses, care, seed, site.isHut);
  uses.done(paint);
  const { door, porch } = plan;
  return {
    paints: paints.map(withoutBare),
    radius: radiusOf(plan),
    height: Math.max(...plan.volumes.map(({ top }) => top)),
    sink: 1.2,
    solids: [...solidsOf(site), ...site.carries],
    front: { at: [door.x, 0, (porch?.front ?? door.z) + 1.2], turn: 0 },
    lamps: lampsOf(site),
    chimneys: care.tended > 0 ? pots : [],
  };
}

/** A roof that has wholly fallen in leaves a sheet with no triangles. None goes on, for a packer may take its bare points for a mesh. */
function withoutBare(paint: Paint): Paint {
  const washes = paint.washes.filter(({ mesh }) => mesh.index.length > 0);
  paint.washes.splice(0, paint.washes.length, ...washes);
  return paint;
}
