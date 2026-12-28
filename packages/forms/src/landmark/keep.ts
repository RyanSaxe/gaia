// The great round keep: ring upon ring of streaked stone, a garden on every ledge,
// turrets of every age, and on top a dome, a roof or a tree.

import { TAU, type Vec3, clamp, lerp, noise, oneOf } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { frameAt, placeIn, within } from "../home/space.ts";
import type { Side } from "../home/volumes.ts";
import { R } from "../paint/light.ts";
import type { Matrix4 } from "../three.ts";
import { type Bedded, footBeds, garden, ledgeBush } from "./beds.ts";
import { block, corbels, ring } from "./courses.ts";
import { floor, rubble, steps, terrace } from "./ground.ts";
import { house } from "./house.ts";
import { roundRoof } from "./roofs.ts";
import { fit, merlons, turret } from "./round.ts";
import {
  type Opening,
  type Profile,
  type Sheet,
  type Top,
  brokenTop,
  drumOf,
  standingOn,
  turnOf,
  turned,
} from "./sheet.ts";
import { spill } from "./stages.ts";
import { type Site, at5, range, seedOf } from "./site.ts";
import { buttress } from "./things.ts";
import { plant } from "./trees.ts";
import { type Wall, raise, roundWall } from "./walls.ts";

interface Pierced {
  readonly girth: number;
  readonly tall: number;
  readonly door: Opening | undefined;
  readonly floors: number;
  readonly rank: number;
  /** Whether a band of tall blind arches runs round it, each with a window at its heart. */
  readonly hasArcade: boolean;
}

/** Rows of windows round a ring. */
function pierced(
  draw: Draw,
  { girth, tall, door, floors, rank, hasArcade }: Pierced,
): Opening[] {
  let out: Opening[] = [];
  const n = Math.max(5, Math.round(girth / 2.5));
  for (let f = 0; f < floors; f++) {
    const y = (door === undefined ? 0.8 : 2.9) + f * 2.6;
    const off = draw();
    if (y + 1.5 > tall) break;
    for (let i = 0; i < n; i++) {
      if (draw() >= 0.72) continue;
      out.push({
        t: ((i + off) / n) % 1,
        v: y + wobble(draw, 0.24),
        w: range(draw, 0.46, 0.62) + rank * 0.02,
        h: range(draw, 0.95, 1.25),
        isArched: draw() < 0.85,
        kind: "window",
      });
    }
  }
  if (hasArcade) {
    const arches = Math.round(girth / 2.5);
    const v = Math.max(door === undefined ? 1 : 4.4, tall - 4.1);
    const w = Math.min(1.55, (girth / arches) * 0.62);
    out = out.filter((o) => o.v + o.h <= v - 0.35);
    for (let i = 0; i < arches; i++) {
      const t = (i + 0.5) / arches;
      const h = tall - v - 0.9;
      out.push({ t, v, w, h, isArched: true, kind: "niche" });
    }
  }
  if (door === undefined) return out;
  const isClear = ({ t, v }: Opening): boolean =>
    Math.abs(((t + 0.5) % 1) - 0.5) * girth > door.w / 2 + 0.7 ||
    v > door.h + 0.5;
  return [door, ...out.filter(isClear)];
}

/** One ring of the keep: its number from the foot, how high its foot is, and its size. */
interface Tier {
  readonly k: number;
  readonly y: number;
  readonly radius: number;
  readonly tall: number;
  readonly isLast: boolean;
}

/** The ledge on top of a ring: how high it is, and from where to where it goes. */
interface Ledge {
  readonly tier: Tier;
  readonly y: number;
  readonly inner: number;
  /** Whether it still stands at an angle. */
  readonly stands: (a: number) => boolean;
  readonly held: ((t: number) => number) | undefined;
}

type Crowning = "dome" | "roof" | "garden" | "merlons";

class Keep {
  readonly #site: Site;
  readonly #radius: number;
  readonly #seed: number;
  readonly #side: Side;
  readonly #top: Crowning;
  readonly #raised: number;
  readonly #terrace: number;
  readonly #draw: Draw;
  /** The draws of what stands in its walls, and of what grows on its ledges. */
  readonly #inner: Draw;
  readonly #growing: Draw;
  /** How high its first ledge is, if it has one. */
  #first: number | undefined;

  constructor(site: Site) {
    const { rank, isSlender } = site;
    const draw = site.draws("shape");
    this.#site = site;
    this.#draw = draw;
    this.#radius =
      at5([2.1, 2.9, 4.3, 5.9, 7.8], rank) *
      (isSlender ? 0.9 : 1.08) *
      range(draw, 0.95, 1.05);
    this.#seed = seedOf(draw);
    this.#side = draw() < 0.5 ? -1 : 1;
    const small = ["dome", "roof"] as const;
    const all = ["dome", "roof", "garden", "garden", "merlons"] as const;
    this.#top = oneOf<Crowning>(rank === 0 ? small : all, draw);
    this.#raised = at5([0, 0, 0.6, 0.8, 1.2], rank);
    this.#terrace = this.#radius * 1.2 + at5([0, 0, 2.4, 3.4, 4.8], rank);
    this.#inner = site.draws("dress");
    this.#growing = site.draws("ledges");
  }

  get #base(): Matrix4 {
    return frameAt(0, this.#raised, 0, 0);
  }

  /** A frame at the foot, by an angle and how far out it is, that looks outward by `turn`. */
  #out(a: number, d: number, turn = a): Matrix4 {
    return within(
      this.#base,
      frameAt(Math.sin(a) * d, 0, Math.cos(a) * d, turn),
    );
  }

  build(): number {
    const site = this.#site;
    const { rank, isSlender } = site;
    const seed = this.#seed;
    const raised = this.#raised;
    const front =
      raised > 0
        ? Math.max(
            this.#terrace + 2.2,
            terrace(site, {
              radius: this.#terrace,
              high: raised,
              seed: seed + 1,
              gate: 2 + 0.4 * rank,
              n: 16 + rank * 6,
            }) + 1.1,
          )
        : this.#radius * 1.2 + 2.2;
    const rings = at5([1, 1, 2, 2, 3], rank);
    const rise = isSlender ? 1.16 : 0.92;
    const whole = at5([3.4, 5.8, 7.2, 9.4, 9.6], rank) * rise;
    let y = raised;
    let radius = this.#radius;
    // In a ruin a ring stands only where the ring beneath it still does.
    let under: ((t: number) => boolean) | undefined;
    for (let k = 0; k < rings; k++) {
      const share = [1, 0.72, 0.6][k] as number;
      const tall = whole * share * range(this.#draw, 0.94, 1.06);
      const tier = { k, y, radius, tall, isLast: k === rings - 1 };
      const { field } = this.#tier(tier, rings, under);
      y += tall;
      const isOpen = site.isRuined && field !== undefined;
      under = isOpen
        ? (t): boolean => field(turned(t), tall - 0.5) > 0
        : undefined;
      if (tier.isLast) break;
      const inner = radius * range(this.#draw, 0.58, 0.66);
      const held = isOpen
        ? (t: number): number => field(t, tall - 0.75)
        : undefined;
      const stands = (a: number): boolean =>
        held === undefined || held(turnOf(a)) > 0;
      this.#ledge({ tier, y, inner, held, stands });
      this.#first ??= y;
      radius = inner;
    }
    this.#crown(y, radius);
    this.#later(y);
    this.#foot();
    return front;
  }

  /** The windows of a ring, and at its foot the door. */
  #openings({ k, radius, tall }: Tier, rings: number): Opening[] {
    const { rank } = this.#site;
    const isFoot = k === 0;
    const arcaded = rings > 2 ? 1 : 0;
    return pierced(this.#site.draws(`windows ${k}`), {
      girth: TAU * radius,
      tall,
      door: isFoot ? this.#door : undefined,
      rank,
      floors: Math.floor((tall - (isFoot ? 2.7 : 0.6)) / 2.6),
      hasArcade: rank >= 2 && tall > 4.6 && k === arcaded,
    });
  }

  #profile({ k, radius, tall }: Tier): Profile {
    const [foot, knee] = k === 0 ? [1.2, 1.1] : [1.03, 1.01];
    const isInEarth = k === 0 && this.#raised === 0;
    return [
      [radius * foot, isInEarth ? -1.6 : -0.4],
      [radius * knee, tall * 0.14],
      [radius, tall * 0.4],
      [radius * 0.985, tall],
    ];
  }

  #tier(
    tier: Tier,
    rings: number,
    under: ((t: number) => boolean) | undefined,
  ): Wall {
    const site = this.#site;
    const { rank, isRuined, isFailing, isDerelict, decay } = site;
    const seed = this.#seed;
    const { k, tall } = tier;
    const frame = frameAt(0, tier.y, 0, 0);
    const profile = this.#profile(tier);
    const thick = 0.5 + rank * 0.07;
    const openings = this.#openings(tier, rings);
    const wall = roundWall(site, frame, profile, seed + k * 11, {
      openings,
      top: this.#broken(tier, frame, profile, under),
      holes: isFailing ? 0.72 : undefined,
      hasInside: isDerelict,
      thick,
      ledges: [tall, tall * 0.55],
      ivy: at5([0.42, 0.46, 0.4, 0.31, 0.42], site.care) - k * 0.04,
      reach: 0.3,
      per: 330 - rank * 45,
      leaf: 0.082 + rank * 0.009,
      course: 0.34 + rank * 0.03,
      long: 0.64 + rank * 0.07,
      cell: 0.34 + rank * 0.02,
    });
    const { sheet, field, standing } = wall;
    const how = { lit: 0.42, box: 0.34, shutter: 0.12, hood: 0.15, thick };
    fit(site, sheet, openings, this.#inner, { standing, ...how });
    if (k === 0) this.#stop(tier, wall);
    const middle = { h: 0.2, out: 0.08, long: 0.9, gone: decay * 0.3 };
    ring(site, sheet, tall * 0.55, { ...middle, seed, field });
    if (k === 0) {
      ring(site, sheet, 0.24, {
        h: 0.46,
        out: 0.12,
        deep: 0.4,
        long: 0.85,
        seed,
        gone: decay * 0.12,
        from: 0.05,
        till: 0.95,
      });
    }
    if (!isRuined) this.#cornice(sheet, tier);
    return wall;
  }

  /** Its foot stops a walker, but one can go into a ruin. */
  #stop({ radius, tall }: Tier, { sheet, field }: Wall): void {
    const site = this.#site;
    if (site.isRuined && field !== undefined) {
      site.ring(sheet, field, tall * 0.6 + this.#raised, 0.6);
    } else site.post(0, 0, radius * 1.2, tall + this.#raised);
  }

  #cornice(sheet: Sheet, { k, tall }: Tier): void {
    const site = this.#site;
    const { rank, decay } = site;
    const seed = this.#seed + k;
    corbels(site, sheet, tall, {
      h: 0.42 + rank * 0.05,
      out: 0.36 + rank * 0.05,
      every: 0.85 + rank * 0.08,
      seed,
      gone: decay * 0.2,
    });
    ring(site, sheet, tall + 0.1, {
      h: 0.28,
      deep: 0.7,
      out: 0.42 + rank * 0.05,
      long: 0.9,
      seed,
      gone: decay * 0.25,
    });
  }

  get #door(): Opening {
    const { rank } = this.#site;
    return {
      t: 0,
      v: 0.12,
      w: 1.15 + rank * 0.17,
      h: 2.05 + rank * 0.24,
      isArched: true,
      kind: "door",
      hasPortal: rank > 0,
    };
  }

  /** How high a ring still stands, in a ruin. */
  #broken(
    { k, tall, isLast }: Tier,
    frame: Matrix4,
    profile: Profile,
    under: ((t: number) => boolean) | undefined,
  ): Top | undefined {
    if (!this.#site.isRuined) return undefined;
    const own = this.#seed + k;
    const whole = drumOf(frame, profile, { seed: own });
    const low = tall * (isLast ? 0.4 : 0.78);
    const top = brokenTop(whole, own, low, tall * (isLast ? 0.95 : 1.04), {
      breach: 0.5 - this.#side * 0.29,
      wide: isLast ? 0.3 : 0.19,
    });
    return under === undefined ? top : standingOn(whole, under, top);
  }

  /** A ledge between two rings, wide enough for a garden with trees in it. */
  #ledge(ledge: Ledge): void {
    const { tier, y, inner, held, stands } = ledge;
    const { k, radius } = tier;
    const site = this.#site;
    const { rank } = site;
    const seed = this.#seed;
    const draw = this.#growing;
    floor(site, frameAt(0, y + 0.02, 0, 0), radius * 1.02, {
      seed: seed + k,
      inner: inner * 0.9,
      tufts: Math.round(radius * radius * 5),
      held,
    });
    const spots: Bedded[] = [];
    const many = 12 + rank * 5;
    for (let i = 0; i < many; i++) {
      const a = ((i + draw() * 0.7) / many) * TAU;
      if (!stands(a) || noise(a * 1.7 + seed, k) <= 0.3) continue;
      const [x, z] = [Math.sin(a) * radius * 0.92, Math.cos(a) * radius * 0.92];
      spots.push({ x, z, y, back: 0.25 + 0.5 * draw() });
    }
    garden(site, spots, draw, 1.05);
    this.#spill(ledge);
    for (let i = 0; i < 1 + (rank >> 1); i++) {
      const a = this.#side * (0.95 + 2.3 * i + 0.4 * draw());
      const d = (radius + inner) / 2;
      if (!stands(a)) continue;
      plant(site, draw, {
        x: Math.sin(a) * d,
        y: y - 0.1,
        z: Math.cos(a) * d,
        kind: oneOf(["lime", "poplar", "oak"] as const, draw),
        scale: range(draw, 0.28, 0.36) + rank * 0.05,
        leaves: 3000 + rank * 700,
      });
    }
    if (!site.isRuined && rank >= 3) this.#cottages(ledge);
  }

  /** What pours over the edge of a ledge, wherever that still stands. */
  #spill({ tier: { radius }, y, stands }: Ledge): void {
    const site = this.#site;
    const base = frameAt(0, 0, 0, 0);
    spill(site, base, radius + 0.4, y + 0.2, this.#seed, {
      steps: 60,
      per: 130,
      wide: 0.4,
      drop: 1.5 + 0.25 * site.rank,
      size: 0.088,
      bare: site.isTended ? 0.4 : 0.34,
      held: (t) => (stands(t * TAU) ? 1 : -1),
    });
  }

  /** Small houses that people have built on a ledge, looking out over its edge. */
  #cottages({ tier: { k, radius }, y, inner }: Ledge): void {
    const site = this.#site;
    const draw = this.#growing;
    const room = radius - inner;
    for (let i = 0; i < (k > 0 ? 1 : 2); i++) {
      const a = -this.#side * (0.55 + 1.75 * i + 0.9 * k + 0.2 * draw());
      const w = Math.min(2.6, room * 0.95);
      const d = inner + room * 0.5;
      house(site, frameAt(Math.sin(a) * d, y, Math.cos(a) * d, a), {
        w,
        l: room * 0.86,
        h: 2.1,
        rise: w * range(draw, 0.8, 1.1),
        seed: this.#seed + 80 + i + k * 5,
        foot: -0.2,
        isPlastered: draw() < 0.7,
        isTimbered: draw() < 0.4,
        over: 0.26,
        hasAttic: false,
        hasBack: false,
        lit: 0.8,
        hasChimney: draw() < 0.6,
        green: 0.3,
        roof: draw() < 0.6 ? site.roof : "tile",
      });
    }
  }

  /** The crown of it all. */
  #crown(y: number, radius: number): void {
    const site = this.#site;
    const draw = site.draws("crown");
    const frame = frameAt(0, y, 0, 0);
    if (site.isRuined) this.#grove(y, radius, draw);
    else if (this.#top === "dome") this.#dome(frame, radius, draw);
    else if (this.#top === "roof") {
      roundRoof(site, frame, {
        radius: radius + 0.25,
        tall: radius * range(draw, 1.25, 1.9),
        seed: this.#seed + 41,
        shape: "witch",
        green: 0.24,
      });
    } else {
      const parapet = 0.7 + site.rank * 0.05;
      merlons(site, frame, radius + 0.35, parapet, this.#seed + 40);
      if (this.#top === "garden") this.#village(frame, y, radius, draw);
      else this.#lookout(frame, radius, draw);
    }
  }

  /** Ferns and flowers under a tree, where the hall was. */
  #grove(y: number, radius: number, draw: Draw): void {
    const site = this.#site;
    const { rank } = site;
    const raised = this.#raised;
    const spots = Array.from({ length: 6 + rank * 3 }, (): Bedded => {
      const a = draw() * TAU;
      const d = this.#radius * (0.4 + 0.45 * draw());
      const [x, z] = [Math.sin(a) * d, Math.cos(a) * d];
      return { x, z, y: raised + 0.2, back: draw() };
    }).filter(({ x, z }) => z < 0 || Math.abs(x) > 1.1);
    garden(site, spots, draw);
    const turf = { seed: this.#seed, tone: -0.14, tufts: 200 };
    const inside = frameAt(0, raised + 0.2, 0, 0);
    floor(site, inside, this.#radius * 0.95, turf);
    plant(site, draw, {
      x: this.#side * radius * 0.1,
      y: raised,
      z: 0,
      kind: "oak",
      scale: ((this.#first ?? y * 0.6) + 2.4 + rank) / 8,
      leaves: 9000 + rank * 6000,
    });
  }

  /** Round houses gathered under one great tree. */
  #village(frame: Matrix4, y: number, radius: number, draw: Draw): void {
    const site = this.#site;
    const { rank } = site;
    const seed = this.#seed;
    const turf = { seed: seed + 9, dome: radius * 0.16, tufts: 200 };
    floor(site, frameAt(0, y + 0.5, 0, 0), radius * 0.98, turf);
    plant(site, draw, {
      x: 0,
      y: y + 0.5 - radius * 0.3,
      z: -radius * 0.06,
      kind: "oak",
      scale: radius / 2.4,
      leaves: 9000 + rank * 6000,
    });
    for (let i = 0; i < 1 + rank; i++) {
      const a = this.#side * 0.5 + (i / (1 + rank)) * TAU;
      const size = radius * (0.13 + 0.05 * draw());
      const at = frameAt(
        Math.sin(a) * radius * 0.66,
        0.4,
        Math.cos(a) * radius * 0.66,
        a,
      );
      turret(site, within(frame, at), draw, {
        radius: size + 0.25,
        tall: size * 1.6 + 1.6,
        foot: -0.3,
        seed: seed + 70 + i,
        shape: oneOf(["dome", "witch"] as const, draw),
        steep: 1.2,
        ivy: 0.2,
        hasWindows: size > 0.4,
      });
    }
  }

  /** One turret among bushes. */
  #lookout(frame: Matrix4, radius: number, draw: Draw): void {
    const site = this.#site;
    const seed = this.#seed;
    const at = frameAt(this.#side * radius * 0.3, 0, -radius * 0.2, 0);
    turret(site, within(frame, at), draw, {
      radius: radius * 0.42,
      tall: radius * 0.9 + 1.4,
      foot: -0.2,
      seed: seed + 71,
      ivy: 0.14,
    });
    for (let i = 0; i < 4 + site.rank; i++) {
      const [x, z] = [
        Math.sin(i * 1.7) * radius * 0.8,
        Math.cos(i * 1.7) * radius * 0.8,
      ];
      const bloom = site.isTended ? oneOf([R.coral, R.rose], draw) : undefined;
      ledgeBush(site, placeIn(frame, x, 0.5, z), 0.5, seed + i, { bloom });
    }
  }

  #dome(frame: Matrix4, radius: number, draw: Draw): void {
    const site = this.#site;
    const seed = this.#seed;
    const tall = radius * range(draw, 0.85, 1.15);
    roundRoof(site, frame, {
      radius,
      tall,
      seed: seed + 41,
      shape: "dome",
      over: 0.12,
      kind: draw() < 0.6 && site.isCool ? "tile" : site.roof,
      green: 0.2,
      hasFinial: false,
    });
    const top = within(frame, frameAt(0, tall * 0.97, 0, 0));
    turret(site, top, draw, {
      radius: Math.max(0.5, radius * 0.2),
      tall: 0.9 + radius * 0.2,
      foot: -0.3,
      seed: seed + 42,
      ivy: 0,
      hasWindows: false,
      shape: "dome",
      steep: 1.1,
    });
  }

  /** What later ages built against it. */
  #later(y: number): void {
    const site = this.#site;
    const { rank } = site;
    const first = this.#first ?? y;
    const tall = first - this.#raised;
    const draw = site.draws("arms");
    const hasAscent = rank >= 3 && !site.isRuined;
    if (hasAscent) {
      ascent(site, this.#base, {
        radius: this.#radius,
        rise: tall,
        way: this.#side,
        wide: 1.25 + rank * 0.1,
        seed: this.#seed + 90,
      });
    }
    this.#turrets(tall, hasAscent, draw);
    this.#props(tall, hasAscent, draw);
    if (rank < 3) return;
    const a = -this.#side * 0.95;
    house(site, this.#out(a, this.#radius * 1.15 + 1.5, a * 0.5), {
      w: 3.6,
      l: 4,
      h: 2.5,
      rise: 2.7,
      seed: this.#seed + 50,
      foot: -this.#raised - 1.4,
      hasDoor: true,
      isTimbered: draw() < 0.5,
    });
  }

  #turrets(tall: number, hasAscent: boolean, draw: Draw): void {
    const site = this.#site;
    const side = this.#side;
    const radius = this.#radius;
    const places = [
      side * 1.05,
      -side * 1.7,
      side * 2.5,
      -side * 2.7,
      -side * 0.85,
    ];
    const many = at5([0, 1, 2, 3, 5], site.rank);
    for (const [i, place] of places.slice(0, many).entries()) {
      if (hasAscent && Math.sign(place) === side) continue;
      const a = place + range(draw, -0.14, 0.14);
      const wide = radius * range(draw, 0.2, 0.3);
      const [least, most] = i % 2 > 0 ? [0.7, 0.95] : [1.05, 1.45];
      turret(site, this.#out(a, radius * 1.1 + wide * 0.2), draw, {
        radius: wide,
        tall: tall * range(draw, least, most),
        foot: this.#raised > 0 ? -0.4 : -1.6,
        seed: this.#seed + 20 + i,
        shape: oneOf(["dome", "witch", "dome"] as const, draw),
        steep: oneOf([1.3, 2.4], draw),
        kind: draw() < 0.5 && site.isCool ? "tile" : site.roof,
      });
    }
  }

  #props(tall: number, hasAscent: boolean, draw: Draw): void {
    const site = this.#site;
    const { rank } = site;
    const side = this.#side;
    const radius = this.#radius;
    for (let i = 0; i < at5([0, 1, 2, 4, 5], rank); i++) {
      const a = side * (0.62 + i * 1.18) + range(draw, -0.08, 0.08);
      const fromDoor = Math.abs(Math.sin(a / 2)) * radius * 2;
      if (fromDoor < 1.8 || (hasAscent && Math.sin(a) * side > 0)) continue;
      const d = radius;
      const at = frameAt(Math.sin(a) * d * 1.02, 0, Math.cos(a) * d * 1.02, a);
      buttress(site, within(this.#base, at), {
        h: tall * range(draw, 0.5, 0.72),
        w: 0.7 + rank * 0.12,
        deep: 1 + rank * 0.26,
        seed: this.#seed + 30 + i,
        foot: this.#raised > 0 ? -0.4 : -1.5,
      });
    }
  }

  #foot(): void {
    const site = this.#site;
    const { rank } = site;
    const raised = this.#raised;
    const radius = this.#radius;
    const door = within(this.#base, frameAt(0, 0, radius * 1.2 + 0.2, 0));
    const wide = 2.2 + rank * 0.4;
    steps(site, door, { wide, rise: 0.36, seed: this.#seed, land: 0.6 });
    footBeds(site, site.draws("beds"), radius * 1.22, {
      n: 10 + rank * 3,
      y: raised > 0 ? raised - 0.05 : 0,
      clear: 0.42,
    });
    if (site.decay <= 0.5) return;
    const room = raised > 0 ? this.#terrace - radius * 1.3 : radius;
    rubble(
      site,
      site.draws("rubble"),
      (site.isRuined ? 18 : 6) + rank * 6,
      (draw) => {
        const a = this.#side * 1.2 + wobble(draw, 2.2);
        const d = radius * 1.25 + draw() ** 1.6 * room;
        return [Math.sin(a) * d, Math.cos(a) * d];
      },
      { size: 0.65 + rank * 0.08, y: raised },
    );
  }
}

interface Ascent {
  readonly radius: number;
  readonly rise: number;
  /** Which way round it climbs. */
  readonly way: Side;
  readonly wide: number;
  readonly seed: number;
}

/** Steps that wind up round a drum on a ramp of masonry, with a low wall along their outer side. */
function ascent(
  site: Site,
  frame: Matrix4,
  { radius, rise, way, wide, seed }: Ascent,
): void {
  const draw = site.draws("ascent");
  const from = way * 0.5;
  const n = Math.round(rise / 0.2);
  const run = Math.min(2.5, (n * 0.33) / (radius * 1.1 + wide));
  const foot = radius * 1.16;
  const out = foot + wide;
  // Level the outer stair parapet flush with the upper ledge cornice so coping never shoots past the landing.
  const cap = rise + 0.24;
  const topAt = (u: number): number => Math.min(cap, rise * clamp(u) + 0.72);
  const profile = [
    [out + 0.2, -0.6],
    [out, 1],
    [radius * 1.04 + wide, cap + 0.06],
  ] as const;
  // Seen from outside t runs one way, so a ramp the other way round starts from its high end.
  const wall = drumOf(frame, profile, {
    seed,
    from: way > 0 ? from : from - run,
    sweep: run / TAU,
  });
  raise(site, wall, seed, {
    top: (t) => topAt(way > 0 ? t : 1 - t),
    isClean: true,
    hasEnds: true,
    thick: 0.34,
    hasInside: true,
    ivy: 0.2 + 0.3 * site.wild,
    cell: 0.34,
    foot: 1.2,
    course: 0.34,
    long: 0.62,
  });
  const step = run / n;
  const { elements: e } = frame;
  for (let i = 0; i < n; i++) {
    const a = from + way * step * (i + 0.5);
    const y = (rise * (i + 1)) / n;
    const d = foot * lerp(1, 0.9, y / rise) + wide * 0.36;
    const [x, z] = [Math.sin(a) * d, Math.cos(a) * d];
    if (i % 4 === 2) {
      site.post(x + e[12], z + e[14], wide * 0.6, y + e[13]);
    }
    if (draw() < site.decay * 0.15) continue;
    block(site, within(frame, frameAt(x, y - 0.45, z, a)), draw, {
      size: [d * step * 1.12, 0.9, wide],
      row: R.earth,
      tone: -0.03 + wobble(draw, 0.08),
      rough: 0.014,
    });
  }
  // Coping seated flush on top of the ramp parapet, terminating cleanly at the upper landing.
  const { trim, step: lift } = site.hue;
  for (let i = 0; i < n; i += 2) {
    const u0 = i / n;
    const u1 = Math.min(1, (i + 2) / n);
    const uMid = (u0 + u1) / 2;
    const a0 = from + way * run * u0;
    const a1 = from + way * run * u1;
    const aMid = (a0 + a1) / 2;
    const y0 = topAt(u0) + 0.06;
    const y1 = topAt(u1) + 0.06;
    const yMid = (y0 + y1) / 2;
    const d = lerp(out, radius * 1.04 + wide, uMid) - 0.15;
    const [x, z] = [Math.sin(aMid) * d, Math.cos(aMid) * d];
    const arc = d * Math.abs(a1 - a0);
    const span = Math.hypot(arc, y1 - y0) * (u1 >= 1 ? 0.98 : 1.03);
    const size: Vec3 = [span, 0.13, 0.48];
    const tone = lift - 0.03 + wobble(draw, 0.05);
    const roll = way * Math.atan2(y1 - y0, arc);
    site
      .joiner(within(frame, frameAt(x, yMid, z, aMid)))
      .box([0, 0, 0], size, trim, tone, roll);
    if (!site.isTended || i % 6 !== 2 || u1 >= 0.92) continue;
    const pot = { n: 130, bloom: site.rose };
    ledgeBush(site, placeIn(frame, x, yMid + 0.24, z), 0.24, seed + i, pot);
  }
}

/** Raises a round keep, and says how far before its middle one arrives. */
export const keep = (site: Site): number => new Keep(site).build();
