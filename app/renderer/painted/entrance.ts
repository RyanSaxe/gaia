// The way into a world. One stands in the painter's room until it is there, watches
// him paint, and then the painting opens and is the place itself.

import type { ToRenderer } from "../../world-service/protocol.ts";
import type { WorldService } from "../service.ts";
import { Arrival } from "./arrive/arrival.ts";
import type { Painter } from "./arrive/painter.ts";
import type { Seen } from "./arrive/seen.ts";
import { sittersOf } from "./arrive/wait/sitters.ts";
import type { Foyer } from "./before.ts";
import type { Laid } from "./easel/first/laid.ts";
import type { HeldKey } from "./easel/held.ts";
import type { Leaving } from "./easel/owner.ts";
import type { Opening } from "./easel/piece.ts";

export interface EntranceOrder {
  readonly painter: Painter;
  /** The time of day, 0 to 24. */
  readonly hour: number;
  /** Whether somebody asked for less motion. */
  readonly isCalm: () => boolean;
  /** Tells of the world while it is built. */
  readonly service: Pick<WorldService, "on" | "send">;
}

const nextFrame = (): Promise<number> =>
  new Promise((resolve) => requestAnimationFrame(resolve));

export class Entrance implements Foyer {
  readonly #service: EntranceOrder["service"];
  readonly #arrival: Arrival;
  /** The first strokes, or that there will be none. */
  readonly #begun: Promise<void>;
  /** Stops listening to the service. */
  readonly #end: () => void;
  /** Ends the pictures of the houses that are being built. */
  #sitting = new AbortController();
  /** Whether nothing hides the world any more. What is left of the room goes by itself. */
  #isAway = false;

  constructor({ painter, hour, isCalm, service }: EntranceOrder) {
    const into = document.createElement("div");
    into.style.cssText = "position:fixed;inset:0;overflow:hidden";
    document.body.append(into);
    this.#service = service;
    this.#arrival = new Arrival({ into, hour, painter, isCalm });
    this.#end = service.on((message) => this.#hear(message));
    // The world opens without him, too.
    this.#begun = this.#arrival.prime().catch((error: Error) => {
      console.error(`gaia: nobody paints: ${error.message}`);
    });
  }

  say(line: string | undefined): void {
    this.#arrival.say(line);
  }
  #hear(message: ToRenderer): void {
    if (message.type === "world.building") {
      this.#arrival.tell(message.done / message.total);
    }
    if (message.type !== "world.laid") return;
    this.#lay(message.land).catch((error: Error) => {
      console.error(`gaia: there is no first map: ${error.message}`);
    });
  }
  /** The world that is being built is measured. That may happen again, if a file of the first one was broken. */
  async #lay(laid: Laid): Promise<void> {
    this.#sitting.abort();
    this.#sitting = new AbortController();
    const { signal } = this.#sitting;
    await this.#begun;
    await this.#arrival.map(laid, sittersOf(this.#service, laid, signal));
  }

  /** The world can be drawn. `look` gives what one sees through an opening. Resolves when it has to be drawn, since the painting is about to go. */
  async open(look: (opening: Opening) => Promise<Seen>): Promise<Leaving> {
    this.#listenNoMore();
    await this.#begun;
    return this.#arrival.leave(look);
  }
  /** Resolves with the keys that are held down, once nothing hides the world any more. */
  async away(leaving: Leaving): Promise<readonly HeldKey[]> {
    const finish = (): void => leaving.finish();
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
    this.#end();
    this.#sitting.abort();
  }
}
