// The opened world as the owner of the easel asks for it (`Land` in `easel/owner.ts`):
// what a click means, where one stands before a thing, and pictures of the land while
// nobody walks.

import type { Eye } from "@gaia/draw";
import { isInYard } from "@gaia/land";
import { clamp } from "@gaia/numbers";
import type { LandRecord } from "../../builder/records.ts";
import type { Arrival } from "./arrival.ts";
import { lightAt } from "./arrive/room/hours.ts";
import { MATERIAL_DYES } from "./arrive/materials.ts";
import type { Seen } from "./arrive/seen.ts";
import type { LeapPose } from "./arrive/ending.ts";
import { type Frame, HOURS, type Remembered } from "./arrive/last/view.ts";
import { type Surroundings, seenIn, seenSlowly } from "./arrive/spots.ts";
import { rest } from "./beat/rest.ts";
import { viewOf } from "./board/code-board.ts";
import type { Library } from "./board/code/library.ts";
import type { Change } from "./change.ts";
import type { Ground as Furnished } from "./easel/furniture.ts";
import type { HeldKey, HeldKeys } from "./easel/held.ts";
import type { HourLight, Land, Place } from "./easel/owner.ts";
import type { Destination, Entry, Opening } from "./easel/piece.ts";
import type { Country, Sign, Thing } from "./easel/stand/land.ts";
import { type Sight, findPlace } from "./easel/stand/standpoint.ts";
import type { Guide } from "./go/guide.ts";
import { type Target, freeShare, pick } from "./go/pick.ts";
import { rayThrough } from "./go/ray.ts";
import type { DyedGlimpse } from "./painter.ts";
import { LENS, type Stroll } from "./stroll.ts";
import type { Underfoot } from "./walk/underfoot.ts";

/** How far up or down the land is seen behind an easel: neither the sky alone nor one's own feet, since it stands on the ground. */
const PITCH = [-0.3, 0.06] as const;
/** Meters that one keeps from somebody's garden. */
const GARDEN = 1.2;
/** Water less deep than this in meters doesn't count. */
const FILM = 0.02;
/** Spots that a painter looks at. His wide brushes need no more. */
const SPOTS = 42_000;
const ALL = { left: 0, top: 0, right: 1, bottom: 1 } as const;
/** Meters within which he tells houses from trees. */
const IN_VIEW = 150;
const isLarge = ({ kind, stature, names }: Target): boolean =>
  kind === "tree" || (stature === "walls" && names === undefined);
/** Milliseconds of a picture in which the land may change: at the start of a jump, and behind an open page. */
const CHANGING = { covered: 12, behind: 4 } as const;
/** Milliseconds between two looks at what the pointer rests on, and the longest that one waits for the page to have time. */
const HOVER = { every: 120, most: 300 } as const;

/** What is made of one world, and anew for the next. */
export interface Charted {
  readonly record: LandRecord;
  readonly guide: Guide;
  /** Everything one can point at. */
  readonly targets: readonly Target[];
}

export interface OpenedLandOptions extends Charted {
  readonly canvas: HTMLCanvasElement;
  readonly stroll: Stroll;
  readonly ground: Underfoot;
  /** The change to the next world. */
  readonly change: () => Pick<Change, "finish" | "goOn" | "isSeenBy">;
  readonly keys: HeldKeys;
  readonly isCalm: () => boolean;
  /** Turns the sound off, and on again. */
  readonly silence: () => void;
  /** Code library for opportunistic hover pre-warming before double-click. */
  readonly code?: Pick<Library, "page" | "placeOf">;
}

function countryOf(
  { plan, yards }: LandRecord,
  height: Country["height"],
): Country {
  const signs = yards.flatMap(({ signs: own }): Sign[] => {
    if (!own) return [];
    return own.post ? [own.board, own.post] : [own.board];
  });
  return {
    ...plan,
    signs,
    isGarden: (x, z): boolean =>
      yards.some((yard) => isInYard(yard, x, z, GARDEN)),
    height,
  };
}

const placeOf = ({ at: [x, y, z], yaw, pitch }: Eye): Place => ({
  x,
  y,
  z,
  yaw,
  pitch,
});
const eyeOf = ({ x, y, z, yaw, pitch }: Place): Eye => ({
  at: [x, y, z],
  yaw,
  pitch,
});

/** What is looked up in one world. */
interface Known extends Charted {
  readonly country: Country;
  readonly byId: ReadonlyMap<string, Target>;
  readonly files: ReadonlyMap<string, string | undefined>;
}

const knownOf = (own: Charted, height: Country["height"]): Known => ({
  ...own,
  country: countryOf(own.record, height),
  byId: new Map(
    own.targets.flatMap((target) =>
      target.id === undefined ? [] : [[target.id, target] as const],
    ),
  ),
  files: new Map(
    own.record.plan.placed.map(({ entity }) => [entity.id, entity.file]),
  ),
});

export class OpenedLand implements Land {
  readonly #options: OpenedLandOptions;
  #known: Known;
  /** The place that is made ready, for as long as it isn't. */
  #coming: { readonly place: Place; readonly arrival: Arrival } | undefined;
  /** Where the pointer rests, while somebody is going to look what is there. */
  #pointed: { readonly x: number; readonly y: number } | undefined;
  #isLooking = false;
  /** Whether the land changed at the start of this jump, and somebody who gave it up would see that. */
  #isOther = false;
  /** Last hovered code target pre-warmed so steady hovering doesn't repeat worker lookups. */
  #warmed: string | undefined;

  constructor(options: OpenedLandOptions) {
    this.#options = options;
    this.#known = knownOf(options, options.ground.floor);
  }

  /** The land has become another. */
  turnTo(own: Charted): void {
    own.guide.takeOver(this.#known.guide);
    this.#known = knownOf(own, this.#options.ground.floor);
    this.#coming = undefined;
    this.#warmed = undefined;
  }

  hold(isStill: boolean, held: readonly HeldKey[] = []): void {
    const { stroll, keys, canvas } = this.#options;
    stroll.person.halt();
    keys.forget();
    for (const key of held) {
      keys.press({ ...key, metaKey: false, ctrlKey: false, altKey: false });
    }
    canvas.style.cursor = isStill ? "default" : "";
    if (isStill) return;
    this.#options.change().finish();
    this.#coming = undefined;
    stroll.stay();
  }

  /** The post where ways part shows the way as the map does. */
  #opens({ id }: Target): Entry {
    if (id === undefined) return { is: "map", view: { lights: [] } };
    const file = this.#known.files.get(id);
    return {
      is: "code",
      view: viewOf({ id, ...(file !== undefined && { file }) }),
    };
  }

  pick(x: number, y: number): Entry | undefined {
    const { camera } = this.#options.stroll;
    const target = this.#known.guide.meets(camera, { x, y });
    return target && this.#opens(target);
  }

  touch(x: number, y: number): Entry | undefined {
    const { camera } = this.#options.stroll;
    const target = this.#known.guide.touch(camera, { x, y });
    return target && this.#opens(target);
  }

  hurry(): void {
    this.#known.guide.hurry();
  }

  /** The hand points where two clicks open something. It is looked up now and then, when the page has time. */
  hover(spot?: { readonly x: number; readonly y: number }): void {
    const { canvas } = this.#options;
    this.#pointed = spot;
    if (spot === undefined) canvas.style.cursor = "";
    if (spot === undefined || this.#isLooking) return;
    this.#isLooking = true;
    setTimeout(() => {
      requestIdleCallback(() => this.#point(), { timeout: HOVER.most });
    }, HOVER.every);
  }
  #point(): void {
    this.#isLooking = false;
    const { canvas, stroll, code } = this.#options;
    if (this.#pointed === undefined || !stroll.isWalking) return;
    const { x, y } = this.#pointed;
    const met = this.pick(x, y);
    canvas.style.cursor = met === undefined ? "" : "pointer";
    if (met?.is === "code" && code !== undefined) {
      const { path, thing } = met.view;
      const key = thing === undefined ? path : `${path}\0${thing}`;
      if (this.#warmed === key) return;
      this.#warmed = key;
      void code.page(path).catch(() => undefined);
      if (thing !== undefined) void code.placeOf(thing).catch(() => undefined);
    }
  }

  *find(to: Destination): Generator<void, Place | undefined> {
    const { canvas, ground, change, stroll } = this.#options;
    // From here until one stands there nobody sees the land.
    this.#isOther = change().isSeenBy(stroll.cameraFrom(this.#level));
    while (!change().goOn(CHANGING.covered)) yield;
    const targetOf = ({ entity }: Thing): Target | undefined =>
      this.#known.byId.get(entity.id);
    const sight: Sight = {
      lens: LENS.upright,
      form: canvas.width / canvas.height,
      sizeOf: targetOf,
      meets: (eye, [x, y], things, reach) => {
        const { width, height: tall } = canvas;
        const lens = { ...LENS, width, height: tall, fine: 1 };
        const among = new Map(things.map((thing) => [targetOf(thing), thing]));
        const ray = rayThrough({ eye: eyeOf(eye), lens }, { x, y });
        const targets = [...among.keys()].filter((own) => own !== undefined);
        const met = pick(ray, targets, ground.floor, { reach });
        return met && among.get(met);
      },
      freeShare: ({ x, y, z }, thing, things) => {
        const target = targetOf(thing);
        if (target === undefined) return 0;
        const targets = things.flatMap((one) => targetOf(one) ?? []);
        return freeShare([x, y, z], target, targets, ground.floor);
      },
    };
    const found = yield* findPlace(this.#known.country, to, sight);
    // What one wanted to go to may be gone.
    return found ?? (this.#isOther ? placeOf(stroll.person.eye) : undefined);
  }

  mayStay(): boolean {
    return !this.#isOther;
  }

  prepare(place: Place): Place | undefined {
    const { stroll } = this.#options;
    if (this.#coming?.place !== place) {
      this.#coming = { place, arrival: stroll.arrivalAt(place) };
    }
    const isReady = this.#coming.arrival.step();
    if (isReady === undefined) return undefined;
    this.#coming = undefined;
    // Given up for another place: it begins anew.
    return isReady ? placeOf(stroll.person.eyeAt(place)) : undefined;
  }

  /** Behind an open page the picture of the land stands still. There it may change as far as nobody would see a difference. */
  tend(): boolean {
    const { stroll, change } = this.#options;
    const own = change();
    const isSeen = own.isSeenBy(stroll.cameraFrom(this.#level));
    if (!isSeen && !own.goOn(CHANGING.behind)) return false;
    return stroll.tend();
  }

  /** Where one stands, looking at no more of the sky than an easel needs. */
  get #level(): Eye {
    const { eye } = this.#options.stroll.person;
    return { ...eye, pitch: clamp(eye.pitch, ...PITCH) };
  }

  draw(place?: Place | "eye"): void {
    this.#options.change().finish();
    const { person } = this.#options.stroll;
    let eye: Eye;
    if (place === "eye" || person.isLeaping) eye = person.eye;
    else if (place === undefined) eye = this.#level;
    else eye = eyeOf(place);
    this.#options.stroll.paintFrom(eye);
  }

  /** Renders the live unclamped standing or leaping eye so portal handoffs never snap back. */
  drawEye(): void {
    this.draw("eye");
  }

  async look(place: Place, opening: Opening): Promise<Seen> {
    const { stroll } = this.#options;
    const known = this.#known;
    const eye = eyeOf(place);
    const { glimpse, form } = await stroll.glimpseFrom(
      eye,
      opening,
      SPOTS,
      MATERIAL_DYES,
    );
    // The land may have become another before the picture came.
    if (this.#known !== known) return this.look(place, opening);
    const from = { eye, upright: LENS.upright, form, part: opening };
    return seenIn(glimpse, from, this.#surroundings(eye, known));
  }
  /** What one sees from a place in the light of a whole day, in the middle of the view. It is done little by little, so that no picture of the walk is late for it, and fails as soon as it isn't wanted any more. */
  async remember(
    place: Place,
    frame: Frame,
    isWanted: () => boolean,
  ): Promise<Remembered> {
    const known = this.#known;
    const eye = eyeOf(place);
    const [first, ...others] = await this.#options.stroll.glimpsesAt(
      { eye, frame, spots: SPOTS },
      { hours: HOURS, dyes: MATERIAL_DYES, isWanted },
    );
    const pause = async (): Promise<void> => {
      await rest();
      if (!isWanted()) throw new Error("Nobody wants the view any more.");
    };
    const from = { eye, ...frame, part: ALL };
    const { colors, ...seen } = await seenSlowly(first as DyedGlimpse, from, {
      surroundings: this.#surroundings(eye, known),
      pause,
    });
    const lights: Uint8Array[] = [];
    for (const light of [colors, ...others.map((other) => other.colors)]) {
      lights.push(Uint8Array.from(light, (v) => Math.round(255 * v)));
      await pause();
    }
    return { ...seen, frame, lights };
  }
  #surroundings(eye: Eye, { targets }: Known): Surroundings {
    const { ground } = this.#options;
    const [x0, , z0] = eye.at;
    const standing = targets
      .filter(isLarge)
      .filter(({ x, z }) => Math.hypot(x - x0, z - z0) < IN_VIEW)
      .map(({ x, z, radius, scale, stature }) => ({
        x,
        z,
        radius: radius * scale,
        isHouse: stature === "walls",
      }));
    return { ground: ground.floor, standing };
  }

  arrive({ x, z, yaw, pitch }: Place): void {
    this.#isOther = false;
    this.#options.stroll.person.standAt({ x, z, yaw, pitch });
  }

  leap(pose: LeapPose): void {
    this.#options.stroll.person.leapThroughPortal(pose);
  }

  ground(): Furnished {
    const { ground } = this.#options;
    const { at, yaw, pitch } = this.#level;
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    const lies = (
      aside: number,
      ahead: number,
    ): { readonly floor: number; readonly deep: number } => {
      const x = at[0] - sin * ahead + cos * aside;
      const z = at[2] - cos * ahead - sin * aside;
      const floor = ground.floor(x, z);
      const level = ground.water(x, z, floor) ?? floor;
      return { floor, deep: Math.max(0, level - floor) };
    };
    return {
      pitch,
      drop: (aside, ahead): number => {
        const { floor, deep } = lies(aside, ahead);
        return at[1] - floor - deep;
      },
      isWet: (aside, ahead): boolean => lies(aside, ahead).deep > FILM,
    };
  }

  light(): HourLight {
    return lightAt(this.#options.stroll.hour);
  }

  isCalm(): boolean {
    return this.#options.isCalm();
  }

  silence(): void {
    this.#options.silence();
  }
}
