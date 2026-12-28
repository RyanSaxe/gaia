// The way into a world. One stands in the painter's room until it is there, watches
// him paint, and then the painting opens and is the place itself.

import type { ToRenderer } from "../../world-service/protocol.ts";
import type { WorldService } from "../service.ts";
import { Arrival } from "./arrive/arrival.ts";
import type { LeapPose } from "./arrive/ending.ts";
import type { Painter } from "./arrive/painter.ts";
import type { Seen } from "./arrive/seen.ts";
import { viewIn } from "./arrive/last/bytes.ts";
import { type Standpoint, seenAt } from "./arrive/last/view.ts";
import { frameIn } from "./arrive/room/form.ts";
import { sittersOf } from "./arrive/wait/sitters.ts";
import type { Foyer } from "./before.ts";
import type { Laid } from "./easel/first/laid.ts";
import type { HeldKey } from "./easel/held.ts";
import type { Leaving } from "./easel/owner.ts";
import type { Opening } from "./easel/piece.ts";
import { LENS } from "./stroll.ts";

export interface EntranceOrder {
  readonly painter: Painter;
  /** The time of day, 0 to 24. */
  readonly hour: number;
  /** Whether somebody asked for less motion. */
  readonly isCalm: () => boolean;
  /** Tells of the world while it is built. */
  readonly service: Pick<WorldService, "on" | "send">;
}

/** Meters and radians by which somebody may stand elsewhere than in the picture he painted. */
const NEAR = { along: 0.05, round: 0.01 } as const;
const isNear = (a: Standpoint, b: Standpoint): boolean =>
  Math.hypot(a.x - b.x, a.z - b.z) < NEAR.along &&
  Math.max(Math.abs(a.yaw - b.yaw), Math.abs(a.pitch - b.pitch)) < NEAR.round;

/** Meters that somebody may be set back, so that they begin in the very picture. */
const BACK = 15;
const isClose = (a: Standpoint, b: Standpoint): boolean =>
  Math.hypot(a.x - b.x, a.z - b.z) < BACK;

/** Milliseconds to wait after `world.progress` before priming bare linen on a cold build. */
const PRIME_DELAY_MS = 450;

type Remembered = Extract<ToRenderer, { type: "world.remembered" }>;

const nextFrame = (): Promise<number> =>
  new Promise((resolve) => requestAnimationFrame(resolve));

export class Entrance implements Foyer {
  readonly #service: EntranceOrder["service"];
  readonly #arrival: Arrival;
  readonly #hour: number;
  /** All that he was told to begin so far, one after the other. */
  #begun: Promise<void>;
  /** From where the view is seen that is on the canvas, if it is that of the last visit. */
  #view: Standpoint | undefined;
  /** Whether he begins nothing any more: one goes in, or another room takes the place of this one. */
  #isOver = false;
  /** Stops listening to the service. */
  readonly #end: () => void;
  /** Ends the pictures of the houses that are being built. */
  #sitting = new AbortController();
  /** Whether nothing hides the world any more. What is left of the room goes by itself. */
  #isAway = false;
  /** Whether a built world has already arrived (cached load — never prime). */
  #isBuilt = false;
  /** Whether priming or mapping has already started for a cold build. */
  #hasPrimed = false;
  /** Cancellable timer that delays canvas priming until a cold build is confirmed. */
  #primeTimer: ReturnType<typeof setTimeout> | undefined;

  constructor({ painter, hour, isCalm, service }: EntranceOrder) {
    const into = document.createElement("div");
    into.style.cssText =
      "position:fixed;top:0;left:0;width:100%;height:100%;height:100dvh;overflow:hidden";
    document.body.append(into);
    this.#service = service;
    this.#hour = hour;
    this.#arrival = new Arrival({ into, hour, painter, isCalm });
    // Hold quiet bare linen until world-service tells us whether this is a cached load or a cold build.
    this.#begun = Promise.resolve();
    this.#end = service.on((message) => this.#hear(message));
  }
  /** Has him begin something once he is at work on what came before. */
  #next(begin: () => Promise<void>, what: string): void {
    const go = async (): Promise<void> => {
      if (!this.#isOver) await begin();
    };
    this.#begun = this.#begun.then(go).catch((error: Error) => {
      console.error(`gaia: ${what}: ${error.message}`);
    });
  }

  say(line: string | undefined): void {
    this.#arrival.say(line);
  }
  get #mayPrime(): boolean {
    return (
      !this.#isOver &&
      !this.#isBuilt &&
      !this.#hasPrimed &&
      this.#view === undefined
    );
  }
  #cancelPrime(): void {
    if (this.#primeTimer === undefined) return;
    clearTimeout(this.#primeTimer);
    this.#primeTimer = undefined;
  }
  #schedulePrime(): void {
    if (!this.#mayPrime || this.#primeTimer !== undefined) return;
    this.#primeTimer = setTimeout(() => {
      this.#primeTimer = undefined;
      if (!this.#mayPrime) return;
      this.#hasPrimed = true;
      this.#next(() => this.#arrival.prime(), "nobody paints");
    }, PRIME_DELAY_MS);
  }

  #hear(message: ToRenderer): void {
    if (message.type === "world.building" && this.#view === undefined) {
      this.#arrival.tell(message.done / message.total);
    } else if (message.type === "world.remembered") {
      this.#cancelPrime();
      this.#next(() => this.#recall(message), "the last view can't be painted");
    } else if (message.type === "world.built") {
      this.#cancelPrime();
      this.#isBuilt = true;
    } else if (message.type === "world.laid") {
      this.#cancelPrime();
      this.#hasPrimed = true;
      const { land } = message;
      this.#sitting.abort();
      this.#sitting = new AbortController();
      const { signal } = this.#sitting;
      this.#next(() => this.#lay(land, signal), "there is no first map");
    } else if (message.type === "world.progress") {
      this.#schedulePrime();
    }
  }
  /** What somebody saw last of this world, in the light of now, but only if they begin there. He never paints a place where nobody arrives. */
  async #recall({ view: address, standing }: Remembered): Promise<void> {
    const answer = await fetch(address);
    const view = viewIn(new Uint8Array(await answer.arrayBuffer()));
    if (standing === undefined || !isClose(view.from, standing)) return;
    const frame = frameIn(
      { width: innerWidth, height: innerHeight },
      LENS.upright,
    );
    const seen = seenAt(view, this.#hour, frame);
    if (seen === undefined || this.#isOver) return;
    this.#view = view.from;
    await this.#arrival.paint(seen);
  }
  /** How much of a finished world is loaded, 0 to 1. */
  loading(share: number): void {
    if (this.#view !== undefined) this.#arrival.tell(share);
  }
  /** The world that is being built is measured. That may happen again, if a file of the first one was broken. */
  async #lay(laid: Laid, signal: AbortSignal): Promise<void> {
    this.#view = undefined;
    await this.#arrival.map(laid, sittersOf(this.#service, laid, signal));
  }

  /** Whether a remembered view was already loaded for this visit. */
  get hasRemembered(): boolean {
    return this.#view !== undefined;
  }

  /** Where somebody begins who was at `last` when they left. If they had just walked on from the place that he paints, it is there. */
  beginning(last: Standpoint | undefined): Standpoint | undefined {
    return this.#view ?? last;
  }
  /** The world can be drawn, and somebody begins at `from`. `look` gives what one sees there through an opening. Resolves when it has to be drawn, since the painting is about to go. */
  async open(
    from: Standpoint,
    look: (opening: Opening) => Promise<Seen>,
    onLeap?: (pose: LeapPose) => void,
  ): Promise<Leaving> {
    this.#listenNoMore();
    const isThere = this.#view !== undefined && isNear(this.#view, from);
    return this.#arrival.leave(this.#begun, isThere ? undefined : look, onLeap);
  }
  /** Resolves with the keys that are held down, once nothing hides the world any more. */
  async away(leaving: Leaving): Promise<readonly HeldKey[]> {
    const startWidth = innerWidth;
    // Ignore iOS Safari URL-bar height-only bounces; only abort the leap on a true width or orientation change.
    const finish = (): void => {
      if (Math.abs(innerWidth - startWidth) > 2) leaving.finish();
    };
    addEventListener("resize", finish);
    while (!leaving.isAway) await nextFrame();
    removeEventListener("resize", finish);
    this.#isAway = true;
    return this.#arrival.handOver();
  }
  /** Another room takes the place of this one, or there will be no world. */
  leave(): void {
    this.#listenNoMore();
    if (!this.#isAway) this.#arrival.drop();
  }
  #listenNoMore(): void {
    this.#isOver = true;
    this.#cancelPrime();
    this.#end();
    this.#sitting.abort();
  }
}
