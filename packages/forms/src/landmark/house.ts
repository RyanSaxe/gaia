// The small gabled houses that people built against landmarks, on their ledges and on
// their bridges.

import { type Vec3, clamp, drawsFrom, lerp, noise, oneOf } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { frameAt, placeIn, within } from "../home/space.ts";
import { SIDES, type Side, flared } from "../home/volumes.ts";
import { R } from "../paint/light.ts";
import type { Matrix4 } from "../three.ts";
import { door, glaze } from "./openings.ts";
import { ROOFS, roofOver, tornIn } from "./roofs.ts";
import {
  type Opening,
  type Sheet,
  type Top,
  brokenTop,
  flatOf,
  sheetOf,
} from "./sheet.ts";
import type { Roof, Site } from "./site.ts";
import { stack } from "./things.ts";
import { type Wall, raise } from "./walls.ts";

interface HouseAsked {
  /** How wide its gable is, how deep it is, how high its walls and how far its ridge rises above them. */
  readonly w: number;
  readonly l: number;
  readonly h: number;
  readonly rise: number;
  readonly seed: number;
  /** How far down its walls go. */
  readonly foot: number;
  readonly isPlastered?: boolean;
  readonly isTimbered?: boolean;
  readonly hasDoor?: boolean;
  readonly hasChimney?: boolean;
  readonly hasBack?: boolean;
  readonly hasAttic?: boolean;
  /** How far its eaves reach. */
  readonly over?: number;
  /** How much climbs its roof and its walls. */
  readonly green?: number;
  readonly ivy?: number;
  readonly roof?: Roof;
  /** The share of its windows that may have a lamp in them. */
  readonly lit?: number;
  readonly floors?: number;
  /** One tall window in its gable. */
  readonly great?: Pick<Opening, "v" | "w" | "h">;
}

const HOUSE = {
  isPlastered: true,
  isTimbered: false,
  hasDoor: false,
  hasChimney: true,
  hasBack: true,
  hasAttic: true,
  over: 0.4,
  green: 0.3,
  ivy: 0.24,
  lit: 0.5,
} as const;
const FLOOR = 2.5;
const DOOR = {
  v: 0.05,
  w: 0.95,
  h: 1.95,
  isArched: true,
  kind: "door",
} as const;
/** How wide and how deep its rafters are. */
const RAFTER = [0.1, 0.13] as const;
const SHUTTERS = [R.blue, R.canna, R.clay, R.canna] as const;

/** One of its four walls. Number 0 is the gable that it looks out from. */
interface HouseWall {
  readonly k: number;
  readonly frame: Matrix4;
  readonly wide: number;
  readonly isGable: boolean;
  /** How many windows stand beside each other on it. */
  readonly n: number;
}

class House {
  readonly #site: Site;
  readonly #frame: Matrix4;
  readonly #how: HouseAsked &
    Required<Pick<HouseAsked, keyof typeof HOUSE | "roof" | "floors">>;
  readonly #draw: Draw;
  readonly #shutter: number;
  readonly #top: number;
  readonly #eave: number;
  /** How far its ridge sags. */
  readonly #sag: number;
  /** How high each wall still stands, in a ruin. */
  readonly #tops: (Top | undefined)[] = [];
  readonly #walls: Wall[] = [];

  constructor(site: Site, frame: Matrix4, asked: HouseAsked) {
    const { w, h, rise, seed } = asked;
    this.#site = site;
    this.#frame = frame;
    this.#how = {
      ...HOUSE,
      roof: site.roof,
      floors: Math.max(1, Math.round(h / FLOOR)),
      ...asked,
    };
    this.#draw = drawsFrom(seed + 1);
    this.#shutter = oneOf(SHUTTERS, this.#draw);
    this.#top = h + rise;
    this.#eave = h - ((rise * this.#how.over) / (w / 2)) * 0.7;
    this.#sag = 0.05 + 0.36 * site.decay;
  }

  get #reach(): number {
    return this.#how.w / 2 + this.#how.over;
  }

  readonly #roofY = (x: number): number =>
    lerp(
      this.#top,
      this.#eave,
      flared(Math.min(1, Math.abs(x) / this.#reach), 1.16),
    );

  build(): void {
    const { w, l, hasBack, hasChimney } = this.#how;
    const faces: readonly (readonly [Matrix4, number, boolean])[] = [
      [frameAt(0, 0, l / 2, 0), w, true],
      [frameAt(0, 0, -l / 2, Math.PI), w, true],
      [frameAt(w / 2, 0, 0, Math.PI / 2), l, false],
      [frameAt(-w / 2, 0, 0, -Math.PI / 2), l, false],
    ];
    for (const [k, [frame, wide, isGable]] of faces.entries()) {
      if (k === 1 && !hasBack) continue;
      const n = Math.max(1, Math.floor(wide / 1.75));
      this.#wall({ k, frame: within(this.#frame, frame), wide, isGable, n });
    }
    for (const s of SIDES) this.#slope(s);
    if (!this.#site.isRuined) this.#ridge();
    if (hasChimney) this.#chimney();
  }

  /** The openings of a wall, floor by floor. */
  #openings(face: HouseWall): Opening[] {
    const { h, floors } = this.#how;
    const { n } = face;
    const out: Opening[] = [];
    for (let f = 0; f < floors; f++) {
      for (let i = 0; i < n; i++) {
        const one = this.#isDoor(face, f, i) ? DOOR : this.#window(f, n > 1);
        if (one === undefined || one.v + one.h > h - 0.1) continue;
        out.push({ ...one, t: (i + 0.5) / n });
      }
    }
    return [...out, ...this.#gableWindows(face)];
  }

  /** The window of the attic, and the one tall window. */
  #gableWindows({ k, isGable }: HouseWall): Opening[] {
    const { h, rise, great } = this.#how;
    const usual = { t: 0.5, isArched: true, kind: "window" } as const;
    const high = Math.min(1, rise * 0.5);
    const attic = { ...usual, v: h + 0.15, w: 0.56, h: high };
    return [
      ...(isGable && this.#hasAttic ? [attic] : []),
      ...(great !== undefined && k === 0 ? [{ ...usual, ...great }] : []),
    ];
  }

  get #hasAttic(): boolean {
    return this.#how.hasAttic && this.#how.rise > 1.5;
  }

  #isDoor({ k, n }: HouseWall, floor: number, i: number): boolean {
    return this.#how.hasDoor && k === 0 && floor === 0 && i === n >> 1;
  }

  /** A window on a floor. Where several could stand beside each other one is left out now and then. */
  #window(floor: number, hasOthers: boolean): Omit<Opening, "t"> | undefined {
    const draw = this.#draw;
    if (hasOthers && draw() < 0.16) return undefined;
    return {
      v: 0.95 + floor * FLOOR,
      w: 0.6 + 0.12 * draw(),
      h: 0.98,
      isArched: floor === 0 && !this.#how.isTimbered,
      kind: "window",
    };
  }

  /** How high a wall stands, where that isn't level. */
  #topOf({ k, wide, isGable }: HouseWall, sheet: Sheet): Top | undefined {
    const { foot, h, seed } = this.#how;
    const line: Top | undefined = isGable
      ? (t): number => this.#roofY((t - 0.5) * wide) - 0.1
      : undefined;
    if (!this.#site.isRuined) return line;
    const low = Math.max(foot, 0) + h * 0.5;
    const kept = brokenTop(sheet, seed + k, low, this.#top, {
      breach: 0.2 + 0.6 * noise(seed, k * 3.3),
      wide: 0.3,
      course: 0.26,
      block: 0.6,
    });
    this.#tops[k] = kept;
    return (t) => Math.min(line ? line(t) : h, kept(t));
  }

  #wall(face: HouseWall): void {
    const site = this.#site;
    const { k, frame, wide, isGable } = face;
    const { foot, h, seed, isPlastered, ivy, isTimbered } = this.#how;
    const high = isGable ? this.#top : h;
    const sheet = flatOf(frame, wide, foot, high, seed + k);
    const all = this.#openings(face);
    const top = this.#topOf(face, sheet);
    const openings = this.#kept(all, isGable ? top : undefined);
    this.#walls[k] = raise(site, sheet, seed + k * 7, {
      openings,
      top,
      isClean: !site.isRuined,
      thick: 0.24,
      hasInside: site.isDerelict,
      skin: isPlastered ? "plaster" : "stone",
      ivy: ivy + wobble(this.#draw, 0.24),
      course: 0.26,
      long: 0.46,
      drawn: 0.6,
      cell: 0.34,
      base: Math.max(0, foot),
      reach: 0.3,
      leaf: 0.085,
      foot: foot < -0.6 ? 1.2 : 0.8,
    });
    for (const opening of openings) this.#fill(face, sheet, opening, top);
    if (isTimbered && !site.isRuined) this.#timbers(face);
  }

  /** A gable that has lost the head of its attic window ends there, and leaves no hook of stone in the air. */
  #kept(openings: readonly Opening[], top: Top | undefined): Opening[] {
    if (!this.#site.isRuined || top === undefined) return [...openings];
    const low = Math.min(top(0.36), top(0.5), top(0.64));
    const attic = openings.find(({ v }) => v > this.#how.h);
    const isLost = attic !== undefined && low < attic.v + attic.h + 0.35;
    return openings.filter((o) => !isLost || o !== attic);
  }

  /** Hangs the door or glazes the window that belongs in an opening. */
  #fill(
    { wide, n }: HouseWall,
    sheet: Sheet,
    opening: Opening,
    top: Top | undefined,
  ): void {
    const site = this.#site;
    const { lit, isTimbered, great } = this.#how;
    const draw = this.#draw;
    const { t, v, w, kind } = opening;
    const frame = sheet.frameAt(t, v);
    if (site.isRuined && hasLostHead(top, opening)) return;
    if (kind === "door") {
      door(site, frame, opening, draw, { deep: 0.14, hasLamps: false });
    } else {
      const isLit = v === great?.v || draw() < lit;
      const hasBox = draw() < 0.5;
      const hasShutters = draw() < 0.45 && w * 2.2 < wide / n;
      glaze(site, frame, opening, draw, {
        deep: 0.12,
        isLit,
        hasBox,
        shutter: hasShutters ? this.#shutter : undefined,
        hasStone: !isTimbered,
      });
    }
    if (isTimbered) this.#casing(frame, opening);
  }

  /** The timbers round an opening. */
  #casing(frame: Matrix4, { w, h }: Opening): void {
    const joiner = this.#site.joiner(frame);
    for (const s of SIDES) {
      const at: Vec3 = [s * (w / 2 + 0.05), h / 2, 0.03];
      joiner.box(at, [0.1, h + 0.1, 0.1], R.timber, 0);
    }
    const [head, sill]: [Vec3, Vec3] = [
      [w + 0.3, 0.1, 0.12],
      [w + 0.3, 0.09, 0.16],
    ];
    joiner.box([0, h + 0.05, 0.03], head, R.timber, 0.02);
    joiner.box([0, -0.04, 0.05], sill, R.timber, 0.05);
  }

  /** The timbers in a wall. The middle post stops under the attic window. */
  #timbers({ frame, wide, isGable, n }: HouseWall): void {
    const { foot, h, floors } = this.#how;
    const joiner = this.#site.joiner(frame);
    const low = Math.max(0, foot) + 0.1;
    for (let i = 0; i <= n; i++) {
      const x = (i / n - 0.5) * (wide - 0.14);
      const isUnderAttic = this.#hasAttic && Math.abs(x) < 0.45;
      const y = isGable && !isUnderAttic ? this.#roofY(x) - 0.14 : h - 0.1;
      const size: Vec3 = [0.15, y - low, 0.1];
      joiner.box([x, (low + y) / 2, 0.035], size, R.timber, -0.02);
    }
    for (let f = 0; f <= floors; f++) {
      const y = f === floors ? h - 0.12 : low + 0.06 + f * FLOOR;
      joiner.box([0, y, 0.05], [wide, 0.17, 0.12], R.timber, 0.02);
    }
    for (const s of SIDES) {
      const a: Vec3 = [s * (wide / 2 - 0.12), h - 0.85, 0.03];
      const b: Vec3 = [s * (wide / 2 - 0.62), h - 0.16, 0.03];
      joiner.bar(a, b, 0.11, R.timber, -0.03, 0.08);
    }
  }

  /** One long slope of its roof, with a gentle sag. */
  #slope(s: Side): void {
    const site = this.#site;
    const { l, seed, green, roof } = this.#how;
    const reach = this.#reach;
    const half = l / 2 + 0.35;
    const long = Math.hypot(reach, this.#top - this.#eave) * 1.02;
    if (!site.isRuined) {
      const sheet = sheetOf(this.#frame, {
        at: (t, v) => {
          const c = 1 - v / long;
          const sag = this.#sag * Math.sin(Math.PI * clamp(t)) * (1 - 0.4 * c);
          const wave = noise(t * l * 0.8 + seed, v * 0.6 + s) - 0.5;
          return [
            s * reach * c,
            this.#roofY(reach * c) - sag + 0.07 * wave,
            s * lerp(half, -half, t),
          ];
        },
        low: 0,
        high: long,
        long: () => half * 2,
        isClosed: false,
        find: ([x, , z]) => [
          clamp(0.5 - (s * z) / (2 * half)),
          (1 - Math.abs(x) / reach) * long,
        ],
      });
      const field = site.isFailing
        ? tornIn(site, sheet, seed + s, 1.5, 0.14)
        : undefined;
      roofOver(site, sheet, seed + 20 + s, { green, kind: roof, field });
    }
    if (site.decay > 0.3) this.#rafters(s);
    if (!site.isRuined) this.#verge(s);
  }

  /** Whether a rafter at `z` still lies on its wall. One that has lost it, or ends before it gets there, has come down. */
  #isCarried(s: Side, z: number, foot: Vec3, head: Vec3): boolean {
    const { w, l } = this.#how;
    const [wide, deep] = RAFTER;
    const share = ((s * w) / 2 - foot[0]) / (head[0] - foot[0]);
    const under = lerp(foot[1], head[1], share) - deep / 2;
    const wall = this.#walls[s > 0 ? 2 : 3];
    return (
      share < 1 &&
      SIDES.every((e) => {
        const along = clamp(0.5 - (s * (z + (e * wide) / 2)) / l);
        return wall?.covers(along, under) === true;
      })
    );
  }

  /** The rafters that show where the roof is torn or gone. */
  #rafters(s: Side): void {
    const { l } = this.#how;
    const { decay, isRuined } = this.#site;
    const draw = this.#draw;
    const joiner = this.#site.joiner(this.#frame);
    const reach = this.#reach;
    const n = Math.round(l / 0.7);
    for (let i = 0; i <= n; i++) {
      if (draw() < decay * 0.45) continue;
      const z = lerp(-l / 2, l / 2, i / n);
      const c = isRuined ? 0.2 + 0.7 * draw() : 0;
      const at = (k: number): Vec3 => [
        s * reach * k,
        this.#roofY(reach * k) - 0.2,
        z,
      ];
      const [foot, head] = [at(0.94), at(c)];
      if (isRuined && !this.#isCarried(s, z, foot, head)) continue;
      const [wide, deep] = RAFTER;
      joiner.bar(foot, head, wide, R.timber, -0.08, deep);
    }
  }

  /** The boards along both ends of a slope. */
  #verge(s: Side): void {
    const { l } = this.#how;
    const reach = this.#reach;
    const joiner = this.#site.joiner(this.#frame);
    for (const e of SIDES) {
      const at = (i: number): Vec3 => [
        s * reach * (i / 6),
        this.#roofY((reach * i) / 6) - 0.08,
        e * (l / 2 + 0.36),
      ];
      for (let i = 1; i <= 6; i++) {
        joiner.bar(at(i - 1), at(i), 0.17, R.timber, 0.03, 0.07);
      }
    }
  }

  #ridge(): void {
    const { l, roof } = this.#how;
    const joiner = this.#site.joiner(this.#frame);
    const n = Math.round(l / 0.4);
    for (let i = 0; i <= n; i++) {
      const y = this.#top + 0.03 - this.#sag * Math.sin((Math.PI * i) / n);
      const at: Vec3 = [0, y, lerp(-l / 2 - 0.3, l / 2 + 0.3, i / n)];
      const size: Vec3 = [0.26, 0.13, (l + 0.6) / n - 0.02];
      const tone = -0.02 + wobble(this.#draw, 0.1);
      joiner.box(at, size, ROOFS[roof].row, tone);
    }
  }

  /** In a ruin the chimney stands from its hearth, often taller than the walls that are left. */
  #chimney(): void {
    const { w, l, h, seed } = this.#how;
    const top = this.#top;
    const at = within(this.#frame, frameAt(w * 0.2, 0, -l * 0.24, 0));
    if (!this.#site.isRuined) {
      const y = [h * 0.8, top + 0.75] as const;
      stack(this.#site, at, { w: 0.72, y, seed: seed + 60 });
      if (!this.#site.isDerelict) {
        addChimney(this.#site, placeIn(at, -0.72 * 0.24, y[1] + 0.43, 0));
      }
      return;
    }
    const [, back, side] = this.#tops;
    const high = Math.max(back?.(0.3) ?? 0, side?.(0.74) ?? 0) + 1.1;
    const y = [-0.3, Math.min(top * 0.9, high)] as const;
    stack(this.#site, at, { w: 0.95, y, seed: seed + 60 });
  }
}

const CHIMNEYS = new WeakMap<Site, Vec3[]>();

/** Records a smoking chimney mouth on a landmark site. */
export function addChimney(site: Site, at: Vec3): void {
  const list = CHIMNEYS.get(site);
  if (list === undefined) CHIMNEYS.set(site, [at]);
  else list.push(at);
}

/** All active chimney mouths recorded on a landmark site. */
export function chimneysOf(site: Site): readonly Vec3[] {
  return CHIMNEYS.get(site) ?? [];
}

/** Whether the head of an opening is gone with the wall over it. */
const hasLostHead = (top: Top | undefined, { t, v, h }: Opening): boolean =>
  top !== undefined && Math.min(top(t - 0.12), top(t + 0.12)) < v + h + 0.1;

/** A house whose gable looks along the z of its frame. */
export const house = (site: Site, frame: Matrix4, asked: HouseAsked): void =>
  new House(site, frame, asked).build();
