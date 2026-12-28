// What is open: the one owner of whether somebody walks, reads the map, searches,
// reads code or steps into a painting. Nobody else listens for these keys, holds the
// land still or decides what comes next.
//
// The map and a board are a pair: one of them hangs on the easel, the other leans in
// the grass beside it, and a click on that one swaps them.

import { KEYS } from "../../../keys.ts";
import type { Seen } from "../arrive/seen.ts";
import type { LeapPose } from "../arrive/ending.ts";
import type { Ground } from "./furniture.ts";
import { type HeldKey, HeldKeys } from "./held.ts";
import type {
  ComingPiece,
  Destination,
  Easel,
  Entry,
  Gesture,
  Hand,
  Light,
  MapPiece,
  Opening,
  Picture,
  Piece,
  PieceName,
  SearchPiece,
  SearchView,
  Small,
  Views,
} from "./piece.ts";

/** Where somebody stands and looks. */
export interface Place {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch: number;
}
/** Red, green and blue of the hour on canvas and wood. By day all are 1. */
export type HourLight = readonly [number, number, number];

/** What the owner needs of the world. A spot of the screen goes from 0 to 1 from the upper left. */
export interface Land {
  /** Still, nobody walks or looks round, and pressed keys are forgotten. Then all of it again, with the keys that are held down by now. */
  hold(isStill: boolean, held?: readonly HeldKey[]): void;
  /** What two clicks on a spot open. */
  pick(x: number, y: number): Entry | undefined;
  /** One goes to that spot, or stands before what is there. Gives what a second click right after it opens. */
  touch(x: number, y: number): Entry | undefined;
  /** A second click right after the first, where there is nothing to open: one goes there faster. */
  hurry(): void;
  /** The pointer rests on a spot, or on none any more. */
  hover(spot?: { readonly x: number; readonly y: number }): void;
  /** Looks for the place where one stands before something, in small steps. */
  find(to: Destination): Iterator<void, Place | undefined>;
  /** Whether the land round somebody still looks as it did before they set out. */
  mayStay(): boolean;
  /** Loads a little of what a place needs. `since` are the milliseconds since this began. Gives the place as one will really stand there, once it can be seen. */
  prepare(place: Place, since: number): Place | undefined;
  /** Loads a little for the place where one stands, and says whether its light is that of the hour. */
  tend(): boolean;
  /** Draws one frame from a place, or from where one stands. */
  draw(place?: Place): void;
  /** Draws one frame from the live unclamped eye (during and right after a portal leap). */
  drawEye?(): void;
  /** A small picture for the painter, of the part of the view that lies in the opening. What the screen showed is lost at once, and the picture comes some frames later. */
  look(place: Place, opening: Opening): Promise<Seen>;
  /** One stands there now. */
  arrive(place: Place): void;
  /** Advances the live 3D camera during the first-person leap through an open easel portal. */
  leap?(pose: LeapPose): void;
  /** How the land lies where the easel will stand. */
  ground(): Ground;
  light(): HourLight;
  /** Whether somebody asked for less motion. */
  isCalm(): boolean;
  /** Turns the sound off, and on again. */
  silence(): void;
}

/** Motion context passed to `OwnEasel.stand()`. */
export interface StandOptions {
  readonly presence?: number;
  readonly isCalm?: boolean;
  readonly passed?: number;
}

/** The easel as only its owner uses it. */
export interface OwnEasel extends Easel {
  /** Whether something on it has changed since it was drawn. */
  readonly isStale: boolean;
  /** Keeps the frame that was just drawn as what stands around it. */
  keep(ground: Ground): void;
  /** Draws what it kept, itself and what hangs on it. `quiet` says from 0 to 1 how far the land has stepped back. */
  stand(light: HourLight, quiet: number, options?: StandOptions): void;
  /** Captures the current easel frame for a zero-latency closing dissolve. */
  snapshot?(): HTMLCanvasElement | undefined;
  /** Leans a small picture in the grass, or takes it away. */
  beside(picture?: Picture): void;
  /** Where that is on the screen. */
  besideOpening(): Opening | undefined;
  /** How warmly the small picture responds to a pointer, from 0 to 1. */
  focus(share: number): void;
  /** Lets go of all pictures. */
  rest(): void;
}

/** The painter's canvas over what hangs on the easel. */
export interface Cover {
  /** Whether no stroke is in hand any more. */
  readonly isDry: boolean;
  /** The place can be seen. */
  ready(): void;
  /** Somebody can't wait. */
  hurry(): void;
  /** As if he had never begun. */
  drop(): void;
  /** Carries the canvas away, right after the easel was drawn. From now on the world is drawn beneath. */
  leave(how: Farewell): Leaving;
  /** Gives way to what hangs on the easel, where that is the finished picture of the same. The easel is drawn on beneath. */
  melt(how: Farewell): Leaving;
}
/** How somebody wants a canvas to go. */
interface Farewell {
  readonly isCalm: boolean;
  readonly isHurried: boolean;
  readonly onLeap?: (pose: LeapPose) => void;
}
export interface Leaving {
  /** Whether nothing hides the place any more. */
  readonly isAway: boolean;
  hurry(): void;
  finish(): void;
}
/** Begins to paint a place. */
export type CoverWith = (
  look: (opening: Opening) => Promise<Seen>,
  light: HourLight,
) => Cover;

export interface Pieces {
  map?: MapPiece;
  code?: Piece<"code">;
  search?: SearchPiece;
}
export type State = PieceName | "walking" | "stepping";

/** What may follow what, going forward. Going back is always one step along the way one came, and a finished step always ends walking. */
const NEXT: Readonly<Record<State, readonly (PieceName | "stepping")[]>> = {
  walking: ["map", "search", "code"],
  map: ["search", "code", "stepping"],
  search: ["search", "code", "map", "stepping"],
  code: ["code", "search", "map", "stepping"],
  stepping: [],
};

/** Without a pointer one opens what stands in the middle of the picture, or else what is nearest to it: a little below first, since the eye looks out over low things. */
const MIDDLE = [
  [0.5, 0.5],
  [0.5, 0.58],
  [0.46, 0.52],
  [0.54, 0.52],
  [0.5, 0.42],
  [0.5, 0.7],
] as const;

/** Milliseconds in which the easel rises and settles into the grass, and in which warm light settles over what leans beside it. */
const EASEL_OPEN_MS = 240;
const CALM_OPEN_MS = 120;
const EASEL_CLOSE_MS = 170;
const CALM_CLOSE_MS = 100;
/** Max milliseconds to stage `piece.prepare()` before revealing the easel. */
const STAGE_MAX_MS = 180;
const FOCUS = 135;
/** So often the land behind an open page is drawn anew. The hour goes on there, and in this time it changes less than anybody sees. */
const ANEW = 20_000;
/** Milliseconds of one frame for the search of a place to stand. Nothing moves then, so they may be many. */
const SLICE = 12;
/** A press that moves farther (in pixels, a finger is less exact) or lasts longer (in milliseconds) is a drag. */
const CLICK = { far: 6, finger: 12, long: 500 } as const;
/** A second press belongs to the first if it begins so soon after it and so near to it. Walking to a clickable thing waits so a double-click opens it without turning or stepping. */
const TWICE = { soon: 360, near: 28, wait: 220 } as const;

/** A spot of the screen from 0 to 1, and the window's size in pixels. */
export interface ScreenSpot {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
const awayFrom = (
  { x, y }: Pick<ScreenSpot, "x" | "y">,
  spot: ScreenSpot,
): number => Math.hypot((spot.x - x) * spot.width, (spot.y - y) * spot.height);
const isIn = (
  { left, right, top, bottom }: Opening,
  { x, y }: ScreenSpot,
): boolean => x >= left && x <= right && y >= top && y <= bottom;

/** A piece on the way one came. */
interface Step {
  entry: Entry;
  /** What was chosen on it. */
  lights: readonly Light[];
  /** A small picture of it as one left it. */
  shot?: HTMLCanvasElement | undefined;
}

/** On the way into a painting. */
interface Stepping {
  readonly to: Destination;
  /** The piece it began from. Another map may have come for the same window since. */
  readonly from: AnyPiece;
  readonly since: number;
  readonly held: HeldKeys;
  isHurried: boolean;
  phase:
    | {
        readonly is: "seeking";
        readonly search: Iterator<void, Place | undefined>;
      }
    | {
        readonly is: "painting";
        readonly place: Place;
        readonly cover: Cover;
        /** The place once it can be seen. */
        there?: Place;
      }
    | {
        readonly is: "leaving";
        readonly there: Place;
        readonly leaving: Leaving;
      };
}

type AnyPiece = Piece<"map"> | Piece<"code"> | Piece<"search">;

export interface OwnerOrder {
  readonly land: Land;
  readonly easel: OwnEasel;
  readonly cover: CoverWith;
  readonly clock?: () => number;
}

export class Owner implements Hand {
  readonly #land: Land;
  readonly #cover: CoverWith;
  readonly #clock: () => number;
  readonly easel: OwnEasel;
  readonly #pieces: Pieces = {};
  /** The way one came, the front one last. */
  #way: Step[] = [];
  /** Steps popped via `back()` that `forward()` can restore. */
  #forward: Step[] = [];
  #stepping: Stepping | undefined;
  /** Monotonic token cancelling stale staged `prepare()` opens. */
  #openToken = 0;
  /** Active closing dissolve overlay, cancelled if the easel re-opens mid-fade. */
  #closing:
    | { readonly element: HTMLElement; readonly animation: Animation }
    | undefined;
  /** Window mouseup listener for hardware Back/Forward buttons (3 & 4) while easel is open. */
  #mouseHistory: ((event: MouseEvent) => void) | undefined;
  /** Whether somebody asked for the map before it was there. It opens as soon as it comes, unless they went on to something else or asked once more. */
  #wantsMap = false;
  /** What hangs there as long as there is no map. */
  #coming: ComingPiece | undefined;
  /** The map of a newer world, until nothing is open any more. */
  #newer: MapPiece | undefined;
  /** The map that leans beside a board. */
  #small: Small | undefined;
  /** The board one read or searched on last. It leans beside the map until one opens it again. */
  #last: Step | undefined;
  /** Whether somebody points at what leans there, and how warmly it is highlighted for that. */
  #isPointed = false;
  #focused = 0;
  /** The last click on the land. */
  #first:
    | (Pick<ScreenSpot, "x" | "y"> & {
        readonly at: number;
        readonly found: Entry | undefined;
      })
    | undefined;
  /** A single click on a clickable thing, waiting to see if a second click opens it instead of walking there. */
  #pending: (Pick<ScreenSpot, "x" | "y"> & { readonly at: number }) | undefined;
  /** The key that opened a page from the land, for as long as it is held on. */
  #opener: string | undefined;
  #press:
    | (Pick<ScreenSpot, "x" | "y"> & {
        readonly at: number;
        readonly state: State;
      })
    | undefined;
  /** Listeners notified whenever `this.is` transitions. */
  readonly #stateListeners = new Set<(state: State) => void>();
  #lastState: State = "walking";
  /** When the first page opened, when the last frame was, and when the land behind the page was drawn. */
  #since = 0;
  #framed = 0;
  /** How far the land had stepped back in the last frame. Frames may be left out, so the last one before it is still may not show all of it. */
  #quiet = 0;
  #drawn = 0;

  /** Registers a listener notified whenever `owner.is` changes. */
  onState(listener: (state: State) => void): () => void {
    this.#stateListeners.add(listener);
    listener(this.is);
    return (): void => {
      this.#stateListeners.delete(listener);
    };
  }
  #notifyState(): void {
    const next = this.is;
    if (next === this.#lastState) return;
    this.#lastState = next;
    for (const listener of this.#stateListeners) listener(next);
  }

  constructor({
    land,
    easel,
    cover,
    clock = (): number => performance.now(),
  }: OwnerOrder) {
    this.#land = land;
    this.easel = easel;
    this.#cover = cover;
    this.#clock = clock;
  }

  get is(): State {
    if (this.#stepping !== undefined) return "stepping";
    return this.#way.at(-1)?.entry.is ?? "walking";
  }
  get trail(): readonly Entry[] {
    return this.#way.slice(0, -1).map(({ entry }) => entry);
  }

  /** Brings a piece, or another one in its place. */
  plug<P extends PieceName>(name: P, piece: Required<Pieces>[P]): void {
    const coming = name === "map" ? this.#awaited : undefined;
    this.#pieces[name] = piece;
    if (name === "search" && this.is === "map") this.#leanBoard();
    if (name !== "map") return;
    this.#newer = undefined;
    if (coming !== undefined) {
      this.#openPiece((this.#way.at(-1) as Step).entry);
      coming.giveWay();
    } else if (this.#wantsMap && this.#stepping === undefined) this.turn();
  }
  /** Brings what hangs there until there is a map. */
  wait(coming: ComingPiece): void {
    this.#coming = coming;
    if (this.#wantsMap && this.#stepping === undefined) this.turn();
  }

  /** Brings the map of a newer world. Nobody sees it change: as long as something is open, the old one stays. */
  renew(map: MapPiece): void {
    if (this.#way.length === 0) this.plug("map", map);
    else this.#newer = map;
  }
  /** Nothing is open any more. */
  #leaveEasel(): void {
    this.#detachMouseHistory();
    this.easel.rest();
    if (this.#newer !== undefined) this.plug("map", this.#newer);
  }

  show<P extends PieceName>(is: P, view: Views[P]): void {
    this.#show({ is, view } as Entry);
  }
  #show(entry: Entry): void {
    this.#allow(entry.is);
    const piece = this.#pieceFor(entry.is);
    if (piece === undefined) {
      throw new Error(`There is no ${entry.is} to open.`);
    }
    const token = ++this.#openToken;
    if (entry.is === "code" && piece.prepare !== undefined) {
      const ready = piece.prepare(entry.view as never).catch(() => undefined);
      const wait = new Promise<void>((resolve) =>
        setTimeout(resolve, STAGE_MAX_MS),
      );
      void Promise.race([ready, wait]).then(() => {
        if (this.#openToken !== token) return;
        this.#commitShow(entry);
      });
      return;
    }
    this.#commitShow(entry);
  }
  #commitShow(entry: Entry): void {
    this.#cancelClosing();
    this.#wantsMap = false;
    this.#pending = undefined;
    this.#first = undefined;
    this.#forward = [];
    const before = this.#front;
    if (entry.is === "map") this.#remember();
    else this.#leaveMark();
    this.#way = [...this.#way, { entry, lights: [] }];
    if (before === undefined) {
      this.#land.hold(true);
      this.#surround();
      this.#since = this.#clock();
      this.#framed = this.#since;
      this.#quiet = 0;
    }
    this.#bringUp(before);
  }

  /** More steps than there are lead back into the land. */
  back(steps = 1): void {
    this.#openToken++;
    if (this.#stepping !== undefined) {
      this.#backStepping(this.#stepping);
      return;
    }
    const before = this.#front;
    const nextLength = Math.max(0, this.#way.length - steps);
    const nextFront = this.#way[nextLength - 1];
    if ((nextFront?.entry.is ?? "map") === "map") this.#remember();
    else this.#leaveMark();
    const popped = this.#way.slice(nextLength);
    this.#way = this.#way.slice(0, nextLength);
    if (this.#way.length === 0) this.#forward = [];
    else this.#forward.push(...popped.toReversed());
    this.#bringUp(before);
  }
  #backStepping(stepping: Stepping): void {
    if (stepping.phase.is === "leaving") return;
    // Behind the easel they would see that the land has changed.
    if (this.#land.mayStay()) this.#endStepping();
    else this.#hurry(stepping);
  }

  /** Moves forward along steps popped via `back()`. */
  forward(): void {
    if (this.#stepping !== undefined || this.#way.length === 0) return;
    const next = this.#forward.pop();
    if (next === undefined) return;
    this.#openToken++;
    const before = this.#front;
    if (next.entry.is === "map") this.#remember();
    else this.#leaveMark();
    this.#way = [...this.#way, next];
    this.#bringUp(before);
  }

  light(lights: readonly Light[]): void {
    const front = this.#way.at(-1);
    if (front !== undefined) front.lights = lights;
    this.#small?.light(lights);
  }
  go(to: Destination): void {
    this.#openToken++;
    this.#allow("stepping");
    const from = this.#front;
    if (from === undefined) return;
    this.#coming?.close();
    this.#remember();
    this.#stepping = {
      to,
      from,
      since: this.#clock(),
      held: new HeldKeys(),
      isHurried: false,
      phase: { is: "seeking", search: this.#land.find(to) },
    };
    this.#notifyState();
  }

  /** To the map with the light of what one chose, and from the map back to where one was. */
  turn(): void {
    this.#openToken++;
    const { is } = this;
    if (this.#pieceFor("map") === undefined) this.#wantsMap = !this.#wantsMap;
    else if (is === "map") this.back();
    else if (is !== "stepping") {
      this.show("map", { lights: this.#way.at(-1)?.lights ?? [] });
    }
  }

  /** Every key of the window comes here first. Says whether it was meant for what is open, and the land must not get it. */
  key(event: KeyboardEvent): boolean {
    const { key, code, repeat, isComposing } = event;
    const isHeldOn = repeat && code !== "" && code === this.#opener;
    if (isHeldOn) return true;
    this.#opener = undefined;
    if (isOneOf(KEYS.leave, key) && !isComposing) return this.#escape(repeat);
    if (this.#stepping === undefined) {
      this.#cancelPendingOnKey(event);
      return this.#openPieceKey(event) || this.is !== "walking";
    }
    if (!repeat) {
      this.#stepping.held.press(event);
      this.#hurry(this.#stepping);
    }
    return true;
  }
  #cancelPendingOnKey(event: KeyboardEvent): void {
    if (this.is === "walking" && !event.repeat && isPlain(event)) {
      this.#pending = undefined;
    }
  }
  /** Tab is asked before the piece that hangs there, and all others only if that has no use for them. */
  #openPieceKey(event: KeyboardEvent): boolean {
    return (
      this.#historyKey(event) ||
      this.#turnKey(event, KEYS.map[1]) ||
      this.#front?.key(event) === true ||
      this.#findKey(event) ||
      this.#turnKey(event, KEYS.map[0]) ||
      this.#openKey(event) ||
      this.#soundKey(event)
    );
  }
  /** Alt+ArrowLeft / Alt+ArrowRight step back and forward through easel history. */
  #historyKey(event: KeyboardEvent): boolean {
    if (this.is === "walking" || event.repeat || !event.altKey) return false;
    if (event.metaKey || event.ctrlKey) return false;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      this.back(1);
      return true;
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      this.forward();
      return true;
    }
    return false;
  }
  /** Every release of a key, so that one somebody still holds when they arrive walks on. */
  release(event: KeyboardEvent): void {
    this.#stepping?.held.release(event);
  }

  /** The window was left, and what is let go from now on nobody hears. */
  forget(): void {
    this.#pending = undefined;
    this.#stepping?.held.forget();
  }

  /** Whatever a pointer does comes here first, too. */
  pointer(
    gesture: Exclude<Gesture, "click">,
    event: PointerEvent | WheelEvent,
    spot: ScreenSpot,
  ): boolean {
    const begun = this.#follow(gesture, event, spot);
    if (this.is === "walking") return this.#pointerLand(gesture, spot, begun);
    if (this.#stepping !== undefined) {
      if (gesture === "down") this.#hurry(this.#stepping);
      return true;
    }
    if (gesture === "down" && this.#mouseHistoryButton(event)) return true;
    this.#pointAt(begun === undefined ? gesture : "click", event, spot);
    return true;
  }
  #pointerLand(
    gesture: Exclude<Gesture, "click">,
    spot: ScreenSpot,
    begun: number | undefined,
  ): boolean {
    if (
      gesture === "move" &&
      this.#press !== undefined &&
      awayFrom(this.#press, spot) >= CLICK.far
    ) {
      this.#pending = undefined;
    }
    this.#hoverLand(gesture, spot);
    return begun !== undefined && this.#clickLand(spot, begun);
  }
  #mouseHistoryButton(event: PointerEvent | WheelEvent): boolean {
    if (!("button" in event)) return false;
    if (event.button === 3) {
      event.preventDefault();
      this.back(1);
      return true;
    }
    if (event.button === 4) {
      event.preventDefault();
      this.forward();
      return true;
    }
    return false;
  }
  /** Follows a press, and says when it began if it ends as a click. */
  #follow(
    gesture: Gesture,
    event: PointerEvent | WheelEvent,
    spot: ScreenSpot,
  ): number | undefined {
    const at = this.#clock();
    const state = this.is;
    if (gesture === "down") {
      const { x, y } = spot;
      this.#press = { x, y, at, state };
    }
    if (gesture !== "up") return undefined;
    const press = this.#press;
    this.#press = undefined;
    if (press?.state !== state || at - press.at >= CLICK.long) return undefined;
    const slack = isFinger(event) ? CLICK.finger : CLICK.far;
    return awayFrom(press, spot) < slack ? press.at : undefined;
  }

  /** Comes first in every frame. Says whether something is open, so that the land is neither moved nor drawn. */
  frame(now: number): boolean {
    if (this.#stepping !== undefined) {
      this.#stepOn(this.#stepping, now);
      return true;
    }
    if (this.#way.length === 0) {
      this.#flushPending(now);
      return false;
    }
    const passed = Math.max(0, now - this.#framed);
    this.#framed = now;
    this.#focus(passed);
    const isLit = this.#land.tend();
    if (isLit && now - this.#drawn > ANEW) this.#surround();
    this.#moveOn(passed);
    const isCalm = this.#land.isCalm();
    const duration = isCalm ? CALM_OPEN_MS : EASEL_OPEN_MS;
    const presence = Math.min(1, Math.max(0, (now - this.#since) / duration));
    if (this.easel.isStale || this.#quiet < 1) {
      this.easel.stand(this.#land.light(), presence, {
        presence,
        isCalm,
        passed,
      });
      this.#quiet = presence;
    }
    return true;
  }

  /** What hangs there goes on, and so does the coming map, which may still be on its way out. */
  #moveOn(passed: number): void {
    for (const piece of new Set([this.#front, this.#coming])) {
      piece?.frame?.(passed);
    }
    this.#small?.frame(passed);
  }

  /** Settles any active easel fade-out overlay at once without affecting interactive fades. */
  settle(): void {
    this.#cancelClosing();
    const stepping = this.#stepping;
    if (stepping?.phase.is === "leaving") {
      stepping.phase.leaving.finish();
      this.#arrive(stepping);
    }
  }

  /** The window has another size. What is open begins anew in it, and so does the painter. If he is done, one is simply there. */
  resize(): void {
    this.#openToken++;
    const stepping = this.#stepping;
    if (stepping?.phase.is === "leaving") {
      stepping.phase.leaving.finish();
      return;
    }
    if (stepping !== undefined) this.#endStepping();
    if (this.#way.length === 0) return;
    this.#leaveMark();
    this.#surround();
    this.#bringUp();
    if (stepping !== undefined) this.go(stepping.to);
  }

  // What hangs there

  get #front(): AnyPiece | undefined {
    const front = this.#way.at(-1);
    return front && this.#pieceFor(front.entry.is);
  }
  #pieceFor(name: PieceName): AnyPiece | undefined {
    const piece = this.#pieces[name];
    return name === "map" ? (piece ?? this.#coming) : piece;
  }
  /** The coming map, if somebody looks at it. */
  get #awaited(): ComingPiece | undefined {
    return this.#front === this.#coming ? this.#coming : undefined;
  }
  #allow(next: PieceName | "stepping"): void {
    if (!NEXT[this.is].includes(next)) {
      throw new Error(`${next} can't follow ${this.is}.`);
    }
  }
  /** Draws what stays still around the easel, and keeps it. */
  #surround(): void {
    this.#land.draw();
    this.easel.keep(this.#land.ground());
    this.#drawn = this.#clock();
  }
  /** Keeps what the front piece shows, to open it again just so. */
  #leaveMark(): void {
    const front = this.#way.at(-1);
    const view = this.#front?.view;
    if (front === undefined || view === undefined) return;
    front.entry = { is: front.entry.is, view } as Entry;
  }
  /** Keeps a board that goes with its picture, unless it shows nothing yet. */
  #remember(): void {
    this.#leaveMark();
    const front = this.#way.at(-1);
    if (front === undefined || front.entry.is === "map") return;
    front.shot = this.#front?.shot();
    if (front.shot !== undefined) this.#last = { ...front };
  }
  /** Puts the last of the way on the easel. `before` is the piece that hung there. */
  #bringUp(before?: AnyPiece): void {
    const front = this.#way.at(-1);
    const piece = this.#front;
    const hasNext = front !== undefined && piece !== undefined;
    if (before !== undefined && !hasNext) this.#captureClosing();
    for (const old of [before, this.#coming]) if (old !== piece) old?.close();
    this.#small = undefined;
    this.#isPointed = false;
    this.#focused = 0;
    this.easel.focus(0);
    if (!hasNext) {
      this.#leaveEasel();
      this.#land.hold(false);
      this.#notifyState();
      return;
    }
    this.#attachMouseHistory();
    this.easel.beside();
    // Lean the small map synchronously on open so it rises with the easel without a 1-frame pop.
    if (front.entry.is !== "map") this.#leanMap();
    this.#openPiece(front.entry);
    if (front.entry.is === "map") this.#leanBoard();
    this.#notifyState();
  }
  /** Leans the map beside a board. */
  #leanMap(): void {
    this.#small = this.#pieces.map?.lean();
    this.#small?.light(this.#way.at(-1)?.lights ?? []);
  }
  #attachMouseHistory(): void {
    if (this.#mouseHistory !== undefined || typeof window === "undefined") {
      return;
    }
    const onMouseUp = (event: MouseEvent): void => {
      if (this.is === "walking" || this.#stepping !== undefined) return;
      if (event.button === 3) {
        event.preventDefault();
        this.back(1);
      } else if (event.button === 4) {
        event.preventDefault();
        this.forward();
      }
    };
    window.addEventListener("mouseup", onMouseUp);
    this.#mouseHistory = onMouseUp;
  }
  #detachMouseHistory(): void {
    if (this.#mouseHistory === undefined || typeof window === "undefined") {
      return;
    }
    window.removeEventListener("mouseup", this.#mouseHistory);
    this.#mouseHistory = undefined;
  }
  #captureClosing(): void {
    this.#cancelClosing();
    if (typeof document === "undefined") return;
    const snapshot = this.easel.snapshot?.();
    const layers = [...document.querySelectorAll(".board-layer")].filter(
      (el) => el.closest(".easel-closing") === null,
    );
    const lantern = document.querySelector(".easel-lantern");
    if (snapshot === undefined && layers.length === 0) return;
    const wrapper = buildClosingWrapper(snapshot, layers, lantern);
    document.body.append(wrapper);
    if (typeof wrapper.animate !== "function") {
      wrapper.remove();
      return;
    }
    const isCalm = this.#land.isCalm();
    const duration = isCalm ? CALM_CLOSE_MS : EASEL_CLOSE_MS;
    const dy = isCalm ? 0 : 10;
    const animation = wrapper.animate(
      [
        { opacity: 1, transform: "translate3d(0, 0, 0)" },
        { opacity: 0, transform: `translate3d(0, ${dy}px, 0)` },
      ],
      { duration, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" },
    );
    const closing = { element: wrapper, animation };
    this.#closing = closing;
    const cleanup = (): void => {
      wrapper.remove();
      if (this.#closing === closing) this.#closing = undefined;
    };
    animation.addEventListener("finish", cleanup);
    animation.addEventListener("cancel", cleanup);
  }
  #cancelClosing(): void {
    const closing = this.#closing;
    if (closing === undefined) return;
    this.#closing = undefined;
    closing.animation.cancel();
    closing.element.remove();
  }
  #openPiece(entry: Entry): void {
    const { map = this.#coming, code, search } = this.#pieces;
    if (entry.is === "map") map?.open(entry.view, this);
    else if (entry.is === "code") code?.open(entry.view, this);
    else search?.open(entry.view, this);
  }
  /** Leans a board beside the map: the one somebody came from, or else the last one, or else a search that waits for its first word. */
  #leanBoard(): void {
    const { shot } = this.#way.at(-2) ?? this.#last ?? {};
    this.easel.beside(shot ?? this.#pieces.search?.empty(this.easel));
  }
  #focus(passed: number): void {
    const goal = this.#isPointed ? 1 : 0;
    if (this.#focused === goal) return;
    this.#focused += (goal - this.#focused) * (1 - Math.exp(-passed / FOCUS));
    if (Math.abs(goal - this.#focused) < 0.01) this.#focused = goal;
    this.easel.focus(this.#focused);
  }

  // Keys

  /** One step back, or held down all of them. A page may have steps of its own, which come first. */
  #escape(isHeldDown: boolean): boolean {
    if (this.is === "walking") return false;
    if (isHeldDown) this.back(Infinity);
    else this.#stepBack();
    return true;
  }
  #stepBack(): void {
    const isWithin =
      this.#stepping === undefined && this.#front?.back() === true;
    if (!isWithin) this.back();
  }
  /** M turns to the map, and Tab does so too where M is a letter. */
  #turnKey(event: KeyboardEvent, name: (typeof KEYS.map)[number]): boolean {
    if (!isPlain(event) || event.key.toLowerCase() !== name) return false;
    event.preventDefault();
    this.turn();
    return true;
  }
  /** A slash, or what looks for a word in a browser, begins a search. */
  #findKey(event: KeyboardEvent): boolean {
    const isCommand = (event.metaKey || event.ctrlKey) && !event.altKey;
    const isFind = isCommand && event.key.toLowerCase() === "f";
    if (!isFind && !(isPlain(event) && isOneOf(KEYS.search, event.key))) {
      return false;
    }
    if (this.#pieces.search === undefined) return false;
    event.preventDefault();
    this.show("search", this.#newSearch());
    return true;
  }
  /** A new search begins with the old words. Only going back finds the old one as one left it. */
  #newSearch(): SearchView {
    for (const { entry } of this.#way.toReversed()) {
      if (entry.is !== "search" || entry.view.uses !== undefined) continue;
      const { word } = entry.view;
      return word === undefined ? {} : { word };
    }
    return {};
  }
  #openKey(event: KeyboardEvent): boolean {
    const isMeant = isPlain(event) && isOneOf(KEYS.open, event.key);
    if (!isMeant || this.is !== "walking") return false;
    if (this.#pieces.code === undefined) return false;
    event.preventDefault();
    for (const [x, y] of MIDDLE) {
      const found = this.#land.pick(x, y);
      if (found === undefined) continue;
      if (this.#pieces[found.is] !== undefined) {
        this.#opener = event.code;
        this.#show(found);
      }
      break;
    }
    return true;
  }
  #soundKey(event: KeyboardEvent): boolean {
    if (!isPlain(event) || !isOneOf(KEYS.sound, event.key)) return false;
    this.#land.silence();
    return true;
  }

  // Pointers

  #hoverLand(gesture: Gesture, { x, y }: ScreenSpot): void {
    if (gesture === "move" && this.#press === undefined) {
      this.#land.hover({ x, y });
    } else if (gesture === "down") this.#land.hover();
  }
  /** One click on open ground walks immediately. One click on a clickable thing waits `TWICE.wait` ms so a second click opens it without turning or stepping. */
  #clickLand(spot: ScreenSpot, begun: number): boolean {
    const { x, y } = spot;
    const first = this.#first;
    const isSecond =
      first !== undefined &&
      begun - first.at < TWICE.soon &&
      awayFrom(first, spot) < TWICE.near;
    if (!isSecond) {
      const at = this.#clock();
      const found = this.#land.pick(x, y);
      this.#pending = undefined;
      if (found === undefined) this.#land.touch(x, y);
      else this.#pending = { x, y, at };
      this.#first = { x, y, at, found };
      return false;
    }
    this.#pending = undefined;
    this.#first = undefined;
    const found = first.found ?? this.#land.pick(x, y);
    if (found === undefined || this.#pieces[found.is] === undefined) {
      this.#land.hurry();
      return false;
    }
    this.#show(found);
    return true;
  }
  #flushPending(now: number): void {
    const pending = this.#pending;
    if (pending === undefined || now - pending.at < TWICE.wait) return;
    this.#pending = undefined;
    this.#land.touch(pending.x, pending.y);
  }
  #pointAt(
    gesture: Gesture,
    event: PointerEvent | WheelEvent,
    spot: ScreenSpot,
  ): void {
    const opening = this.easel.opening();
    const { left, right, top, bottom } = opening;
    const isOnPicture = isIn(opening, spot);
    const isOnSmall = !isOnPicture && this.#isOnSmall(spot);
    const u = (spot.x - left) / (right - left);
    const v = (spot.y - top) / (bottom - top);
    const pointed = { u, v, isOnPicture, event };
    const isUsed = this.#front?.pointer(gesture, pointed) === true;
    this.#notePointing(gesture, event, isOnSmall);
    if (gesture !== "click") return;
    if (isOnSmall) this.#swap();
    else if (!isUsed && !isOnPicture) this.#stepBack();
  }
  /** What leans there catches warm light under a pointer without lifting off the ground. A finger only points while it is down. */
  #notePointing(
    gesture: Gesture,
    event: PointerEvent | WheelEvent,
    isOnSmall: boolean,
  ): void {
    if (gesture === "wheel") return;
    const isLifted = gesture === "up" || gesture === "click";
    this.#isPointed = isOnSmall && !(isLifted && isFinger(event));
    if (gesture === "move") setHand(event, isOnSmall);
  }
  #isOnSmall(spot: ScreenSpot): boolean {
    const small = this.easel.besideOpening();
    return small !== undefined && isIn(small, spot);
  }
  /** Opens what leans beside the easel. */
  #swap(): void {
    if (this.is !== "map" || this.#way.length > 1) this.turn();
    else if (this.#last !== undefined) this.#show(this.#last.entry);
    else if (this.#pieces.search !== undefined) this.show("search", {});
  }

  // Stepping into a painting

  #endStepping(): void {
    const stepping = this.#stepping;
    this.#stepping = undefined;
    if (stepping?.phase.is === "painting") stepping.phase.cover.drop();
    this.#bringUp(stepping?.from);
  }
  #hurry(stepping: Stepping): void {
    if (stepping.isHurried) return;
    stepping.isHurried = true;
    const { phase } = stepping;
    if (phase.is === "painting") phase.cover.hurry();
    if (phase.is === "leaving") phase.leaving.hurry();
  }
  #stepOn(stepping: Stepping, now: number): void {
    const passed = Math.max(0, now - this.#framed);
    this.#framed = now;
    const { phase } = stepping;
    if (phase.is === "leaving") {
      if (phase.leaving.isAway) {
        this.#arrive(stepping);
        this.#drawEye();
        return;
      }
      this.#drawEye(phase.there);
      return;
    }
    stepping.from.frame?.(passed);
    if (phase.is === "seeking") {
      if (this.easel.isStale) this.easel.stand(this.#land.light(), 1);
      this.#seek(stepping, phase.search);
      return;
    }
    const { place, cover } = phase;
    if (phase.there === undefined) {
      const there = this.#land.prepare(place, now - stepping.since);
      if (there !== undefined) {
        phase.there = there;
        cover.ready();
      }
    }
    // Whatever was drawn just now, one still stands before the easel.
    this.easel.stand(this.#land.light(), 1);
    if (phase.there === undefined || !cover.isDry) return;
    const { there } = phase;
    this.#land.arrive(there);
    const leaving = cover.leave({
      isCalm: this.#land.isCalm(),
      isHurried: stepping.isHurried,
      onLeap: (pose) => this.#land.leap?.(pose),
    });
    stepping.phase = { is: "leaving", there, leaving };
    this.#drawEye(there);
  }
  /** Renders the live unclamped standing/leaping eye when supported, falling back cleanly for minimal test mocks. */
  #drawEye(fallback?: Place): void {
    if (this.#land.drawEye === undefined) this.#land.draw(fallback);
    else this.#land.drawEye();
  }
  /** Looks for the place for a while, and lets the painter begin once it is found. */
  #seek(stepping: Stepping, search: Iterator<void, Place | undefined>): void {
    const until = this.#clock() + SLICE;
    let found = search.next();
    while (found.done !== true && this.#clock() < until) found = search.next();
    if (found.done !== true) return;
    const place = found.value;
    if (place === undefined) {
      this.back();
      return;
    }
    const light = this.#land.light();
    const cover = this.#cover(
      (opening) => this.#land.look(place, opening),
      light,
    );
    if (stepping.isHurried) cover.hurry();
    stepping.phase = { is: "painting", place, cover };
    this.easel.stand(light, 1);
  }
  #arrive({ from, held }: Stepping): void {
    from.close();
    this.#way = [];
    this.#forward = [];
    this.#stepping = undefined;
    this.#leaveEasel();
    this.#land.hold(false, held.all);
    this.#notifyState();
  }
}

/** Clones an element along with any descendant `<canvas>` bitmaps for a non-interactive closing dissolve. */
function cloneWithCanvases(source: Element): HTMLElement {
  const clone = source.cloneNode(true) as HTMLElement;
  const srcCanvases =
    source instanceof HTMLCanvasElement
      ? [source]
      : [...source.querySelectorAll("canvas")];
  const dstCanvases =
    clone instanceof HTMLCanvasElement
      ? [clone]
      : [...clone.querySelectorAll("canvas")];
  for (const [i, src] of srcCanvases.entries()) {
    const dst = dstCanvases[i];
    if (dst === undefined || src.width === 0 || src.height === 0) continue;
    dst.width = src.width;
    dst.height = src.height;
    dst.getContext("2d")?.drawImage(src, 0, 0);
  }
  return clone;
}

function buildClosingWrapper(
  snapshot: HTMLCanvasElement | undefined,
  layers: readonly Element[],
  lantern: Element | null,
): HTMLDivElement {
  const wrapper = document.createElement("div");
  wrapper.className = "easel-closing";
  wrapper.style.cssText =
    "position:fixed;inset:0;width:100%;height:100%;z-index:14;pointer-events:none;";
  if (snapshot !== undefined) {
    snapshot.style.cssText =
      "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;mask-image:linear-gradient(to bottom,transparent 0,#000 14px);";
    wrapper.append(snapshot);
  }
  for (const layer of layers) {
    const copy = cloneWithCanvases(layer);
    copy.style.pointerEvents = "none";
    wrapper.append(copy);
  }
  if (lantern !== null) {
    const copy = cloneWithCanvases(lantern);
    copy.style.pointerEvents = "none";
    wrapper.append(copy);
  }
  return wrapper;
}

/** Shows that a click does something there, and clears the hand cursor once the pointer leaves. */
function setHand({ target }: PointerEvent | WheelEvent, isHand: boolean): void {
  const style = (target as HTMLElement | null)?.style;
  if (style !== undefined) style.cursor = isHand ? "pointer" : "";
}
const isFinger = (event: PointerEvent | WheelEvent): boolean =>
  "pointerType" in event && event.pointerType === "touch";
const isOneOf = (names: readonly string[], key: string): boolean =>
  names.includes(key.toLowerCase());
/** Whether a key was pressed once and alone. */
const isPlain = ({
  repeat,
  metaKey,
  ctrlKey,
  altKey,
}: KeyboardEvent): boolean => !repeat && !metaKey && !ctrlKey && !altKey;
