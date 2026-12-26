// What somebody sees before a world is there: the start room, where they choose one,
// or the painter's room, where they wait for it. This is the one place that decides
// which of them stands, and what is said in it while the engine is away.

import type {
  StartChoice,
  StartOffer,
  ToRenderer,
} from "../../world-service/protocol.ts";
import type { WorldService } from "../service.ts";

/** A room that stands on the page until there is a world. When another takes its place, that one stands behind it already, so it may leave slowly. */
export interface Foyer {
  /** One sentence for whoever waits, or none. */
  say(line: string | undefined): void;
  leave(): Promise<void> | void;
}

export interface StartAsks {
  readonly choose: (place: StartChoice) => void;
  /** Takes the painting of a world off the wall. */
  readonly forget: (root: string) => void;
}

/** The start room. It shows an offer, and shows it again with why a choice didn't lead anywhere. */
export interface StartFoyer extends Foyer {
  show(offer: StartOffer): void;
}

export interface BeforeOptions {
  readonly service: Pick<WorldService, "on" | "send">;
  readonly waitingRoom: () => Foyer;
  readonly startRoom: (asks: StartAsks) => StartFoyer;
}

/** Milliseconds after which somebody is told that the engine is away, and that it takes long. The first times it is back in a fraction of a second. */
const AWAY = { first: 2000, long: 20_000 } as const;
const LINES = {
  first: "One moment, Gaia is still starting.",
  long: "This takes longer than it should. Closing Gaia and opening it again may help.",
} as const;

type Starting = { readonly is: "starting"; readonly room: StartFoyer };
type Stands =
  | { readonly is: "waiting"; readonly room: Foyer }
  | Starting
  | { readonly is: "over"; readonly room?: undefined };

export class Before {
  readonly #options: BeforeOptions;
  #stands: Stands;
  /** What is said now, and what is still to be said while the engine is away. */
  #line: string | undefined;
  #timers: readonly ReturnType<typeof setTimeout>[] | undefined;
  /** Stops listening. */
  readonly #end: () => void;

  /** One waits from the first moment of the page, as most pages open a world that is already chosen. */
  constructor(options: BeforeOptions) {
    this.#options = options;
    this.#stands = { is: "waiting", room: options.waitingRoom() };
    this.#end = options.service.on((message) => this.#hear(message));
  }

  /** The world is there, or there will be none. */
  over(): void {
    this.#end();
    this.#isBack();
    this.#stand({ is: "over" });
  }

  #hear(message: ToRenderer): void {
    if (message.type === "world.start") this.#start(message.offer);
    if (message.type !== "engine.status") return;
    if (message.status.state === "connected") this.#isBack();
    else this.#isAway();
  }

  #start(offer: StartOffer): void {
    const starting =
      this.#stands.is === "starting" ? this.#stands : this.#starting();
    if (starting !== this.#stands) this.#stand(starting);
    starting.room.show(offer);
  }

  #starting(): Starting {
    const { service, startRoom, waitingRoom } = this.#options;
    const choose = (place: StartChoice): void => {
      // A room that leaves slowly can still be clicked on.
      if (this.#stands !== starting) return;
      service.send({ type: "world.choose", place });
      this.#stand({ is: "waiting", room: waitingRoom() });
    };
    const forget = (root: string): void =>
      service.send({ type: "world.forget", root });
    const starting: Starting = {
      is: "starting",
      room: startRoom({ choose, forget }),
    };
    return starting;
  }

  #stand(next: Stands): void {
    void this.#stands.room?.leave();
    this.#stands = next;
    next.room?.say(this.#line);
  }

  #isAway(): void {
    this.#timers ??= [
      setTimeout(() => this.#say(LINES.first), AWAY.first),
      setTimeout(() => this.#say(LINES.long), AWAY.long),
    ];
  }

  #isBack(): void {
    for (const timer of this.#timers ?? []) clearTimeout(timer);
    this.#timers = undefined;
    this.#say(undefined);
  }

  #say(line: string | undefined): void {
    this.#line = line;
    this.#stands.room?.say(line);
  }
}
