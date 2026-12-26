// Where a person stood last: they begin there again, and the page tells it to the
// service while they walk.

import type { Standing } from "../../world-service/protocol.ts";
import type { WorldService } from "../service.ts";
import type { Place } from "./person/person.ts";
import { freeNear } from "./walk/free.ts";
import type { Ground } from "./walk/ground.ts";

/** Milliseconds between two times that it is told. */
const EVERY = 10_000;

/** Where somebody begins: where they stood last or close to it, or where everybody starts the first time and when the land no longer reaches that far. */
export function beginsAt(
  ground: Ground,
  start: Place,
  last: Standing | undefined,
): Place {
  if (last === undefined) return start;
  const free = freeNear(ground, last, last.yaw);
  return free === undefined ? start : { ...last, ...free };
}

/** Tells the service where somebody stands, from time to time and as the page goes away, but never the same twice. */
export function tellStanding(
  service: Pick<WorldService, "send">,
  where: () => Standing,
): void {
  let told = where();
  const tell = (): void => {
    const now = where();
    const isSame = (["x", "z", "yaw", "pitch"] as const).every(
      (part) => now[part] === told[part],
    );
    if (isSame) return;
    told = now;
    service.send({ type: "world.standing", standing: now });
  };
  setInterval(tell, EVERY);
  window.addEventListener("pagehide", tell);
}
