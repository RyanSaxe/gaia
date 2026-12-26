// Where one stands after stepping into a painting: before the thing one chose,
// looking at it, on dry open ground outside every garden. The same world and the same
// choice always give the same place.

import { clamp } from "@gaia/numbers";
import type { Eye, HeightAt } from "../map/eye.ts";
import type { Place } from "../owner.ts";
import type { Destination } from "../piece.ts";
import { type Look, behindSign, behindThing, isLarge } from "./hidden.ts";
import { type Country, type Thing, isOpen, slopeAt, toLine } from "./land.ts";

/** Meters from the ground to the eye. */
const EYE = 1.7;
/** Meters upward and across that are to be in the picture, by kind. All else says itself how large it is. */
const SIZES: Readonly<
  Record<string, { readonly tall: number; readonly wide: number }>
> = {
  landmark: { tall: 30, wide: 25 },
  home: { tall: 14, wide: 21 },
};
const UNKNOWN = { tall: 6, wide: 7 } as const;
/** Places round the thing, and how far off as shares of the best distance. */
const ROUND = 48;
const NEARER = [0.72, 0.86, 1, 1.16] as const;
/** The same circle again, so many times larger, where nothing suits. From the middle of a lake it is a long way to the shore. */
const WIDER = [1, 1.35, 1.8] as const;
const TO_SHORE = [...WIDER, 4, 9, 20] as const;
/** Meters within which something can be in the way, and a way counts. */
const NEAR = 110;
const WAYS = 100;
const RAYS = 130;
/** So little of the thing may be hidden for the search to end. */
const HARDLY = 0.3;
/** Places that are looked at with rays, the most promising first, and the share of the thing that is enough. */
const TRIES = 40;
const CLEAR = 0.7;
/** The share of it that has to be free, or one looks for a better place, and how much freer that has to be. */
const FREE = 0.75;
const FREER = 0.05;
/** The share by which the better place may be nearer or farther. */
const ABOUT = 0.3;
/** The share of the world's width to which a spot is moved that one chose beyond. */
const EDGE = 0.43;

/** What is seen of a world, as a click finds it. */
export interface Sight {
  /** The upright angle of the lens in radians, and the picture's width by its height. */
  readonly lens: number;
  readonly form: number;
  /** The radius and the height of a thing before its scale. */
  readonly sizeOf: (
    thing: Thing,
  ) => { readonly radius: number; readonly height: number } | undefined;
  /** The first of these things that is met at a spot of the picture. */
  readonly meets: (
    eye: Eye,
    spot: readonly [u: number, v: number],
    things: readonly Thing[],
    reach: number,
  ) => Thing | undefined;
  /** How much of a thing is free from there, from 0 to 1, with these things about. */
  readonly freeShare: (
    eye: Eye,
    thing: Thing,
    things: readonly Thing[],
  ) => number;
}

type Stand = Omit<Place, "y">;
interface Weighed extends Stand {
  readonly score: number;
  readonly hidden: number;
}

interface Spot {
  readonly x: number;
  readonly z: number;
}

/** What one wants to stand before. */
interface Aim extends Spot {
  /** Left out for a bare spot of the land. */
  readonly thing?: Thing;
  readonly tall: number;
  readonly wide: number;
  /** Whether it said itself how large it is. */
  readonly isMeasured: boolean;
  /** The distance from which all of it is in the picture, with air around. */
  readonly far: number;
}

function aimAt(spot: Spot | Thing, { lens, form, sizeOf }: Sight): Aim {
  if (!("kind" in spot)) {
    return { ...UNKNOWN, x: spot.x, z: spot.z, isMeasured: false, far: 0 };
  }
  const { x, z, kind, scale } = spot;
  const own = SIZES[kind] === undefined ? sizeOf(spot) : undefined;
  const size =
    SIZES[kind] ?? (own ? { tall: own.height, wide: own.radius * 2 } : UNKNOWN);
  const up = Math.tan(lens / 2);
  // On a narrow screen its sides may go beyond the edge, or one would stand behind the trees.
  const across = (size.wide * 0.56) / (up * Math.max(form, 0.85));
  return {
    x,
    z,
    thing: spot,
    tall: size.tall * scale,
    wide: size.wide * scale,
    isMeasured: own !== undefined,
    far: scale * Math.max((size.tall * 0.62) / up, across) + 3,
  };
}

/** All that lies round something, looked up once. */
interface Around {
  readonly things: readonly Thing[];
  readonly signs: Country["signs"];
  readonly ways: Country["ways"];
}
function aroundOf(
  { placed, signs, ways }: Country,
  { x, z, thing }: Aim,
): Around {
  const isNear = (it: Spot): boolean => Math.hypot(it.x - x, it.z - z) < NEAR;
  return {
    things: placed.filter((it) => it !== thing && isLarge(it) && isNear(it)),
    signs: signs.filter(isNear),
    ways: ways.filter(({ points }) =>
      points.some(([a, b]) => Math.hypot(a - x, b - z) < WAYS),
    ),
  };
}

/** How much is hidden from somebody who looks this way, or undefined where one can't stand. */
function hiddenFrom(look: Look, { things, signs }: Around): number | undefined {
  let sum = 0;
  for (const thing of things) {
    const hidden = behindThing(look, thing);
    if (hidden === undefined) return undefined;
    sum += hidden;
  }
  for (const sign of signs) {
    const hidden = behindSign(look, sign);
    if (hidden === undefined) return undefined;
    sum += hidden;
  }
  return sum;
}

/** Looks a little below the middle of the thing. Before something small one looks down, but not before a house. */
function pitchTo(aim: Aim, off: number, rise: number, lens: number): number {
  const { thing, tall, isMeasured } = aim;
  if (thing === undefined) return -0.03;
  const middle = Math.atan((rise + tall * 0.5 - EYE) / off);
  return isMeasured
    ? Math.max(-0.6, middle)
    : Math.max(-0.02, middle - lens * 0.06);
}

/** One way to stand before something: from which side, and how far off. */
interface Try {
  readonly angle: number;
  readonly share: number;
  readonly reach: number;
}

/** How good a place is, or undefined where one can't stand. Good is at the right distance, with a free view, beside a way and before the door. */
function weigh(
  country: Country,
  { aim, around, lens }: { aim: Aim; around: Around; lens: number },
  { angle, share, reach }: Try,
): Weighed | undefined {
  const { height } = country;
  const { thing } = aim;
  const off = (thing ? aim.far * share : 14 * (share - 0.7)) * reach;
  const x = aim.x + Math.sin(angle) * off;
  const z = aim.z + Math.cos(angle) * off;
  if (!isOpen(country, x, z)) return undefined;
  const far = thing ? off : 20;
  const dx = thing ? (aim.x - x) / off : -Math.sin(angle);
  const dz = thing ? (aim.z - z) / off : -Math.cos(angle);
  const ground = height(x, z);
  const isBank = height(x + dx * 4, z + dz * 4) - ground > 0.65;
  if (isBank) return undefined;
  const half = (aim.wide * 0.45) / far;
  const hidden = hiddenFrom({ x, z, dx, dz, far, half }, around);
  if (hidden === undefined) return undefined;
  const toWay = Math.min(9, ...around.ways.map((w) => toLine(w.points, x, z)));
  const door = thing
    ? -(Math.sin(thing.turn) * dx + Math.cos(thing.turn) * dz)
    : 0;
  return {
    x,
    z,
    yaw: Math.atan2(-dx, -dz),
    pitch: pitchTo(aim, off, height(aim.x, aim.z) - ground, lens),
    hidden,
    score:
      2.2 -
      Math.abs(share - 1) -
      hidden * 1.6 -
      toWay * 0.13 +
      door * 0.9 -
      slopeAt(height, x, z) * 0.5 -
      (reach - 1),
  };
}

/** The spots of the picture that are asked, from the middle of the thing. */
const ASKED = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;
/** How much of a thing one sees from a place, by the very rays that a click uses: its middle has to be in the middle of the picture, and four spots round it count. */
function* seenFrom(
  { x, z, yaw, pitch }: Stand,
  aim: Aim,
  { lens, form, meets }: Sight,
  near: { readonly things: readonly Thing[]; readonly height: HeightAt },
): Generator<void, number> {
  const eye: Eye = { x, y: near.height(x, z) + EYE, z, yaw, pitch, lens };
  const far = Math.hypot(aim.x - x, aim.z - z);
  const across = 2 * far * Math.tan(lens / 2);
  const [du, dv] = [
    (0.2 * aim.wide) / (across * form),
    (0.16 * aim.tall) / across,
  ];
  const isMet = (a: number, b: number): boolean =>
    meets(eye, [0.5 + a * du, 0.5 + b * dv], near.things, far + aim.tall) ===
    aim.thing;
  const isInMiddle = isMet(0, 0);
  yield;
  if (!isInMiddle) return 0;
  let share = 0.2;
  for (const [a, b] of ASKED) {
    if (isMet(a, b)) share += 0.2;
    yield;
  }
  return share;
}

/** Every place on one circle after the other. After each side there is a pause. */
function* placesRound(
  country: Country,
  order: { aim: Aim; around: Around; lens: number },
  reach: number,
): Generator<void, Weighed[]> {
  const places: Weighed[] = [];
  for (let side = 0; side < ROUND; side++) {
    const angle = (side / ROUND) * Math.PI * 2;
    for (const share of NEARER) {
      const place = weigh(country, order, { angle, share, reach });
      if (place !== undefined) places.push(place);
    }
    yield;
  }
  return places;
}

const better = (a: Weighed | undefined, b: Weighed): Weighed =>
  a !== undefined && a.score >= b.score ? a : b;

/** A place beside a bare spot of the land. */
function* standAt(
  country: Country,
  spot: Spot,
  sight: Sight,
): Generator<void, Stand | undefined> {
  const aim = aimAt(spot, sight);
  const order = { aim, around: aroundOf(country, aim), lens: sight.lens };
  let best: Weighed | undefined;
  for (const reach of TO_SHORE) {
    const places = yield* placesRound(country, order, reach);
    best = places.reduce(better, best);
    if (best !== undefined && best.hidden < HARDLY) break;
  }
  return best;
}

/** What a search for a place goes by. */
interface Seeking {
  readonly aim: Aim;
  readonly order: {
    readonly aim: Aim;
    readonly around: Around;
    readonly lens: number;
  };
  /** What stands round the thing, itself among it. */
  readonly near: readonly Thing[];
}

/** The usual place before a thing. What the rule thinks good is looked at, and only if one doesn't see the thing from any of these places does one stand farther off. If all is closed, it is the best of the open places. */
function* usualBefore(
  country: Country,
  { aim, order, near }: Seeking,
  sight: Sight,
): Generator<void, Stand | undefined> {
  const { height } = country;
  let first: { readonly place: Stand; readonly seen: number } | undefined;
  for (const reach of WIDER) {
    const places = yield* placesRound(country, order, reach);
    const hopeful = places.toSorted((a, b) => b.score - a.score);
    for (const place of hopeful.slice(0, TRIES)) {
      const seen = yield* seenFrom(place, aim, sight, { things: near, height });
      if (first === undefined || seen > first.seen) first = { place, seen };
      if (seen > CLEAR) return place;
    }
  }
  return first?.place;
}

/** The usual place before a thing, or if much of it is hidden from there the one as far off from where most is free. The most promising come first, which lie before its door, and the others only if it is hidden from all of these. */
function* standBefore(
  country: Country,
  thing: Thing,
  sight: Sight,
): Generator<void, Stand | undefined> {
  const aim = aimAt(thing, sight);
  const order = { aim, around: aroundOf(country, aim), lens: sight.lens };
  const { height } = country;
  const near = country.placed.filter(
    ({ x, z }) => Math.hypot(x - thing.x, z - thing.z) < RAYS,
  );
  const usual = yield* usualBefore(country, { aim, order, near }, sight);
  if (usual === undefined) return undefined;
  const freeFrom = (place: Stand): number =>
    sight.freeShare(
      { ...placeOf(place, height), lens: sight.lens },
      thing,
      near,
    );
  let best = { place: usual, free: freeFrom(usual) };
  if (best.free >= FREE) return usual;
  const farFrom = (place: Stand): number =>
    Math.hypot(place.x - thing.x, place.z - thing.z);
  const places: Weighed[] = [];
  for (const reach of WIDER) {
    places.push(...(yield* placesRound(country, order, reach)));
  }
  const hopeful = places
    .filter((place) => Math.abs(farFrom(place) / farFrom(usual) - 1) < ABOUT)
    .toSorted((a, b) => b.score - a.score);
  for (const [i, place] of hopeful.entries()) {
    const isEnough = i >= TRIES && best.free >= FREE;
    if (isEnough || best.free > 1 - FREER) break;
    yield;
    const free = freeFrom(place);
    if (free > best.free + FREER) best = { place, free };
  }
  return best.place;
}

/** Looks for the place where one stands before something, in small steps, while a brush begins. It gives nothing where nobody can stand, or if there is no such thing. */
export function* findPlace(
  country: Country,
  to: Destination,
  sight: Sight,
): Generator<void, Place | undefined> {
  const { size, height, placed } = country;
  if (!("id" in to)) {
    // The hills beyond the edge of the world are only looked at, so this leads to the edge before them.
    const edge = size * EDGE;
    const spot = { x: clamp(to.x, -edge, edge), z: clamp(to.z, -edge, edge) };
    const stand = yield* standAt(country, spot, sight);
    return stand && placeOf(stand, height);
  }
  const thing = placed.find(({ entity }) => entity.id === to.id);
  // The code that somebody reads may be newer than the world.
  if (thing === undefined) return undefined;
  const stand = yield* standBefore(country, thing, sight);
  if (stand === undefined) return undefined;
  const place = placeOf(stand, height);
  const own = sight.sizeOf(thing);
  if (own === undefined) return place;
  // One looks at the middle of the thing as it was built, or before a low house the picture would be all sky.
  const middle = height(thing.x, thing.z) + own.height * thing.scale * 0.5;
  const far = Math.hypot(thing.x - place.x, thing.z - place.z);
  const pitch = clamp(Math.atan((middle - place.y) / far), -0.02, 0.5);
  return { ...place, pitch };
}

const placeOf = ({ x, z, yaw, pitch }: Stand, height: HeightAt): Place => ({
  x,
  y: height(x, z) + EYE,
  z,
  yaw,
  pitch,
});
