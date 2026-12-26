// Reads a planned world as ground: what covers a point, how cared for it is, and
// what shades, wears or waters it.

import { clamp, fbm, lerp, smooth } from "@gaia/numbers";
import { type Files, type Placed, boxAbout, drawerOf, filed } from "@gaia/plan";
import { type CareMap, careFrom, deadIn, strawIn, wholeness } from "../care.ts";
import type { Land, LandPlan } from "../relief/land.ts";
import type { PaletteMix } from "../relief/regions.ts";
import { COVERS, type Cover } from "./covers.ts";

/** What is true of the ground at one place. Unless it says otherwise, a number runs from 0 for none to 1. */
export interface Lie {
  /** How much of each cover belongs here, in the order of `COVERS`. Two regions' covers cross over a few meters at a border: the ground breaks the line. */
  readonly covers: readonly number[];
  /** The palettes the earth wears here. */
  readonly palettes: PaletteMix;
  /** 0 ruined to 1 thriving. */
  readonly quality: number;
  /** 0 dry to 1 at the water's edge. */
  readonly wet: number;
  /** 0 open sky to 1 under a dense crown: fallen leaves and thin low grass. */
  readonly shade: number;
  /** 0 deep soil to 1 bare living rock. */
  readonly rock: number;
  /** How feet have worn it, as in a yard before a door. Ways add their own. */
  readonly worn: number;
  /** Kept short, whatever the cover: a yard, an orchard's floor. */
  readonly mown: number;
  /** 0 fresh to 1 dry, as in late summer: grass stands thin and short and few flowers are left. */
  readonly dry: number;
  /** How far the land has failed: bare cracked earth between a little gray grass, and no flowers. */
  readonly dead: number;
  /** A drift of wildflowers runs through here. */
  readonly flowers: number;
  /** Over 0.5 nothing grows: inside a wall or a garden stone, on bare rock and sand, and under water. */
  readonly closed: number;
  /** Where no scythe reaches: round the foot of a tree, a wall or a rock. */
  readonly nook: number;
  /** Close to the trunk of a tree, where ferns and fallen leaves gather. */
  readonly trunk: number;
  /** How far a place is on the climb and the bank that end the land. It is dressed as a long climb however low it is, because whoever goes up it sees nothing else. */
  readonly climb: number;
  /** Fallen blossom lying on the ground. */
  readonly petals: number;
  /** How much this is a village, whose ways are cobbled. */
  readonly village: number;
}

/** What the things standing near a point say about the ground there. */
interface Said {
  readonly quality: number;
  shade: number;
  worn: number;
  mown: number;
  flowers: number;
  closed: number;
  moss: number;
  village: number;
  petals: number;
  nook: number;
  trunk: number;
  /** Where beds bring their own turf, so no fallen leaves may ring them. */
  green: number;
}

type Place = LandPlan["ground"]["places"][number];

/** What a place says of the ground it gathers. */
function byPlace(l: Said, p: Place, x: number, z: number): void {
  const off = Math.hypot(x - p.x, z - p.z);
  const near = smooth(p.radius, p.radius * 0.45, off);
  if (near <= 0) return;
  switch (p.gathering) {
    case "grove":
      l.moss = Math.max(l.moss, near * 0.8);
      break;
    case "orchard":
      l.mown = Math.max(l.mown, near * 0.36 * l.quality);
      break;
    case "garden":
      l.mown = Math.max(l.mown, near * 0.4 * l.quality);
      break;
    case "drift":
      l.flowers = Math.max(l.flowers, near);
      break;
    case "hedge":
    case "stones":
  }
}

function byCrown(
  l: Said,
  { x: px, z: pz, foot, reach }: Placed,
  hasPetals: boolean,
  x: number,
  z: number,
): void {
  const off = Math.hypot(x - px, z - pz);
  l.shade = Math.max(l.shade, 0.7 * smooth(reach * 1.25, reach * 0.35, off));
  l.nook = Math.max(l.nook, smooth(foot + 1.5, foot + 0.4, off));
  l.trunk = Math.max(l.trunk, smooth(foot + 3.4, foot + 0.8, off));
  if (!hasPetals) return;
  // Petals fall downwind of the crown.
  const downwind = Math.hypot(x - px - 0.3 * reach, z - pz + 0.17 * reach);
  l.petals = Math.max(
    l.petals,
    0.5 * smooth(reach * 1.4, reach * 0.4, downwind),
  );
}

function byRock(
  l: Said,
  { x: px, z: pz, foot, seat }: Placed,
  x: number,
  z: number,
): void {
  const off = Math.hypot(x - px, z - pz);
  l.nook = Math.max(l.nook, smooth(foot + 1.3, foot + 0.2, off));
  if (seat === "garden" && off < 0.6 * foot) l.closed = 1;
}

/** Grass is kept down at a bed's foot, or the bed would drown in it. */
function byBed(
  l: Said,
  { x: px, z: pz, foot }: Placed,
  x: number,
  z: number,
): void {
  const off = Math.hypot(x - px, z - pz);
  l.mown = Math.max(l.mown, smooth(foot + 0.9, foot, off));
  l.green = Math.max(l.green, smooth(foot + 1.7, foot + 1, off));
}

function byHouse(l: Said, p: Placed, x: number, z: number): void {
  const { foot, turn } = p;
  const off = Math.hypot(x - p.x, z - p.z);
  if (off < foot * 0.55) l.closed = 1;
  l.nook = Math.max(l.nook, smooth(foot + 1.4, foot + 0.3, off));
  if (p.seat === "heart") return;
  const care = wholeness(p.entity.quality);
  // Whoever lives here mows a lawn round the house, and its edge wanders. Nobody mows round a poor one.
  const lawn = off - foot - 2.5 - 6 * fbm(x / 9 + p.x, z / 9 + 3, 2);
  l.mown = Math.max(
    l.mown,
    0.85 * smooth(0.66, 0.85, care) * smooth(0.6, -0.6, lawn),
  );
  const out = foot * 0.8 + 0.6;
  const door = Math.hypot(
    x - (p.x + Math.sin(turn) * out),
    z - (p.z + Math.cos(turn) * out),
  );
  l.worn = Math.max(
    l.worn,
    0.9 * lerp(0.35, 1, care) * smooth(1.45, 0.5, door),
  );
  // Two or three homes close together make a village.
  l.village += 0.4 * smooth(foot + 16, foot + 5, off);
}

/** How far a thing has a say about the ground. */
function reachOf({ stature, foot, reach }: Placed): number {
  if (stature === "crown") return reach * 1.9;
  if (stature === "hard") return foot + 1.5;
  return stature === "low" || stature === "full" ? foot + 1.2 : foot + 16;
}

/** Everything that has a say about the ground, filed by where. Places come first and things after, and by its number one tells which it is. */
export const speakersOf = ({ placed, ground: { places } }: LandPlan): Files =>
  filed(16, [
    ...places.map((p) => boxAbout(p.x, p.z, p.radius)),
    ...placed.map((p) => boxAbout(p.x, p.z, reachOf(p))),
  ]);

const at = (cover: Cover): number => COVERS.indexOf(cover);
const TALL = at("tall-meadow");
const SHORT = at("short-turf");
const MOSS = at("moss-floor");
const HEATH = at("heath");
const DRY = at("dry-grass");
const SEDGE = at("sedge");
const ALPINE = at("alpine");

/** Land this high wears thin alpine turf where it would have worn short turf or heath, and high ridges and tors come to it sooner. */
const HIGH = [15, 21] as const;
/** How much of each ground is left long in open land: 0.5 is about half of it, and above 1 it is nearly all but the clearings. It stands in wide passages with an edge one can see, and the ground between them stays short. */
const LONG: Readonly<Record<number, number>> = {
  [TALL]: 1.5,
  [SHORT]: 1.3,
  [HEATH]: 0.66,
  [ALPINE]: 0.7,
  [DRY]: 1.1,
};
/** Each country leans every ground its own way, in drifts many strides across: heather on a moor, ripe grass on a hill, moss in a forest. */
const COUNTRY: Readonly<
  Record<string, { readonly guest: number; readonly share: number }>
> = {
  moor: { guest: HEATH, share: 0.36 },
  hill: { guest: DRY, share: 0.62 },
  forest: { guest: MOSS, share: 0.2 },
};

/** What a region brings to the ground. */
interface RegionGround {
  readonly cover: number;
  /** Meters that its high ground counts as higher. */
  readonly higher: number;
  readonly guest: number;
  readonly guestShare: number;
  readonly isHamlet: boolean;
}

function regionGround({
  chosen,
  palette,
}: LandPlan["regions"][number]): RegionGround {
  const cover = at(chosen.ground as Cover);
  const { landform } = chosen;
  const isHigh = landform === "stone-tor" || landform === "long-ridge";
  const { guest, share } = COUNTRY[palette] ?? { guest: cover, share: 0 };
  return {
    cover,
    higher: isHigh ? 3.5 : 0,
    guest,
    guestShare: guest === cover || cover === SEDGE ? 0 : share,
    isHamlet: chosen.settling === "hamlet",
  };
}

/** Everything that covers a point, before it is weighed. */
class Covering {
  readonly covers = Array.from(COVERS, () => 0);
  readonly #x: number;
  readonly #z: number;
  readonly #l: Said;
  /** Where in the field of long passages this is. */
  readonly #field: number;

  constructor(x: number, z: number, l: Said) {
    this.#x = x;
    this.#z = z;
    this.#l = l;
    this.#field =
      0.8 * fbm(x / 16 + 40, z / 11 + 17, 2) +
      0.2 * fbm(x / 3.5 + 9, z / 3.5, 2);
  }

  add(cover: number, w: number): void {
    this.covers[cover] = (this.covers[cover] as number) + w;
  }

  /** How much of a cover stands long here. */
  #long(cover: number): number {
    const much = LONG[cover];
    if (much === undefined) return 0;
    const { quality, mown } = this.#l;
    return smooth(
      -0.018,
      0.018,
      this.#field -
        0.5 +
        0.34 * (much - 0.5) +
        0.12 * smooth(0.45, 0.2, quality) -
        0.7 * Math.max(0, mown - 0.12),
    );
  }

  /** Lays `w` of one cover: what fills its long passages, and what lies between them. Ripe grass is itself the long one. */
  #lay(cover: number, w: number): void {
    const isLong = cover === DRY || cover === TALL;
    // Moss needs shade. Where a forest opens, grass and flowers take most of the clearing.
    const clearing = cover === MOSS ? smooth(0.3, 0.1, this.#l.shade) : 0;
    const long = this.#long(cover);
    const lawn = this.#long(SHORT);
    this.add(isLong ? SHORT : cover, w * (1 - clearing) * (1 - long));
    this.add(isLong ? cover : TALL, w * (1 - clearing) * long);
    this.add(TALL, w * clearing * lawn);
    this.add(SHORT, w * clearing * (1 - lawn));
  }

  region(r: RegionGround, open: number, height: number): void {
    const isTurf = r.cover === SHORT || r.cover === HEATH;
    const up = isTurf
      ? smooth(HIGH[0], HIGH[1], height + r.higher) *
        (r.cover === HEATH ? 0.6 : 1)
      : 0;
    const from = 0.61 - 0.27 * r.guestShare;
    const visits =
      r.guestShare === 0
        ? 0
        : smooth(from, from + 0.1, fbm(this.#x / 23 + 7, this.#z / 18 + 90, 2));
    this.#lay(r.cover, open * (1 - up) * (1 - visits));
    this.#lay(r.guest, open * (1 - up) * visits);
    const long = this.#long(ALPINE);
    this.add(ALPINE, open * up * (1 - long));
    this.add(TALL, open * up * long);
  }
}

/** The ground of a planned world at any place. */
export function lieOn(
  land: Land,
  speakers: Files,
  care: CareMap,
): (x: number, z: number) => Lie {
  const { plan, wild } = land;
  const { placed, ground, regions } = plan;
  const { places } = ground;
  const { quality, dryness } = careFrom(plan, care, land.notes);
  const drawerAt = drawerOf(speakers, land.notes);
  const grounds = regions.map(regionGround);
  const inOrchard = Uint8Array.from(placed, (p) =>
    p.stature === "crown" &&
    regions[land.regions(p.x, p.z).a]?.palette === "orchard"
      ? 1
      : 0,
  );
  const byThing = (l: Said, i: number, x: number, z: number): void => {
    const p = placed[i] as Placed;
    switch (p.stature) {
      case "crown":
        return byCrown(l, p, inOrchard[i] === 1, x, z);
      case "hard":
        return byRock(l, p, x, z);
      case "low":
      case "full":
        return byBed(l, p, x, z);
      case "walls":
        return byHouse(l, p, x, z);
    }
  };
  const saidAt = (x: number, z: number): Said => {
    const l: Said = {
      quality: wholeness(quality(x, z)),
      shade: 0,
      worn: 0,
      mown: 0,
      flowers: 0,
      closed: 0,
      moss: 0,
      village: 0,
      petals: 0,
      nook: 0,
      trunk: 0,
      green: 0,
    };
    const { starts, things } = speakers;
    const drawer = drawerAt(x, z);
    const to = starts[drawer + 1] as number;
    for (let k = starts[drawer] as number; k < to; k++) {
      const i = things[k] as number;
      if (i < places.length) byPlace(l, places[i] as Place, x, z);
      else byThing(l, i - places.length, x, z);
    }
    return l;
  };
  /** Whether nothing can grow there, for rock, sand or water. */
  const isClosed = (
    x: number,
    z: number,
    rock: number,
    sand: number,
  ): boolean =>
    rock > 0.5 || sand > 0.5 || (land.water(x, z)?.depth ?? 0) > 0.12;
  return (x, z) => {
    const { a, b, share } = land.regions(x, z);
    const one = grounds[a] as RegionGround;
    const two = grounds[b] as RegionGround;
    const dry = dryness(x, z);
    const l = saidAt(x, z);
    const rock = land.stony(x, z);
    const sand = land.sand(x, z);
    const wet = clamp(land.damp(x, z)) * smooth(0.3, 0, sand);
    const floor =
      Math.max(l.moss * smooth(0.08, 0.36, l.shade), l.shade * 0.7) *
      (1 - 0.8 * l.green);
    const reeds = 0.6 * smooth(0.3, 0.7, wet);
    const height = land.height(x, z);
    const covering = new Covering(x, z, l);
    for (const [r, w] of [
      [one, 1 - share],
      [two, share],
    ] as const) {
      covering.region(r, w * (1 - floor) * (1 - reeds), height);
    }
    covering.add(MOSS, floor * (1 - reeds));
    covering.add(SEDGE, reeds);
    const up = wild.slope(x, z);
    return {
      covers: covering.covers,
      climb: up === undefined ? 0 : smooth(-60, -50, up) * smooth(9, 5, up),
      dry: strawIn(dry),
      dead: deadIn(dry),
      palettes: land.paletteMixAt(x, z),
      quality: l.quality,
      wet: smooth(0.55, 1, wet),
      shade: l.shade,
      worn: l.worn,
      mown: l.mown,
      flowers: l.flowers,
      rock,
      closed: l.closed === 1 || isClosed(x, z, rock, sand) ? 1 : 0,
      nook: l.nook * (1 - l.worn) * (1 - l.mown),
      petals: l.petals,
      trunk: l.trunk * (1 - l.mown),
      village: clamp(l.village * (one.isHamlet ? 1.4 : 0.8)),
    };
  };
}
