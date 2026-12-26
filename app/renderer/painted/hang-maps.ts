// Hangs the finished map of a world on the easel, once the world is open.

import type { PaintedWorld } from "../../world-service/protocol.ts";
import { worldService } from "../service.ts";
import type { NameOf } from "./board/called.ts";
import { mapFor, roomFor } from "./easel/furniture.ts";
import { Maps } from "./easel/map/maps.ts";
import { MapPage } from "./easel/map/page.ts";
import type { Crown } from "./easel/map/shade.ts";
import MapWorker from "./easel/map/worker.ts?worker";
import type { Owner, Place } from "./easel/owner.ts";
import type { WoodenEasel } from "./easel/wood/easel.ts";
import type { Target } from "./go/pick.ts";
import type { Painter } from "./painter.ts";
import type { Pictures } from "./picture.ts";
import type { Person } from "./person/person.ts";
import { LENS } from "./stroll.ts";

/** Meters up to which a crown is too small to throw a shade that shows on the map. */
const SMALL = 1;

const crownsOf = (targets: readonly Target[]): Crown[] =>
  targets
    .filter(({ kind }) => kind === "tree")
    .map(({ x, z, radius, height, scale }) => ({
      x,
      z,
      radius: radius * scale,
      tall: height * scale,
    }))
    .filter(({ radius }) => radius > SMALL);

export interface Hanging {
  readonly painter: Painter;
  readonly built: PaintedWorld;
  readonly targets: readonly Target[];
  readonly nameOf: NameOf;
  readonly easel: WoodenEasel;
  readonly owner: Owner;
  readonly person: Person;
}

/** Hangs the map in the form that fills the window best. Whoever turns the window gets the other one. */
export function hangMaps({
  painter,
  built: { world, pictures },
  targets,
  nameOf,
  easel,
  owner,
  person,
}: Hanging): void {
  const { plan, tables, dry } = painter.world.land;
  const maps = new Maps({
    world: { plan, tables, dry, crowns: crownsOf(targets) },
    studio: (): Worker => new MapWorker(),
    take: async (order): Promise<Pictures> => painter.picture(order),
    kept: pictures,
    keep: (name, bytes): void => {
      worldService()?.send({ type: "world.picture", world, name, bytes });
    },
    hang: (map): void => {
      const page = new MapPage({
        map,
        placed: plan.placed,
        height: painter.floor,
        easel,
        nameOf,
        here: (): Place => {
          const { at, yaw, pitch } = person.eye;
          return { x: at[0], y: at[1], z: at[2], yaw, pitch };
        },
      });
      owner.plug("map", page);
      if (owner.is !== "walking" && owner.is !== "stepping") owner.resize();
    },
  });
  const want = (): void => {
    const lens = Math.tan(LENS.upright / 2);
    const room = roomFor({ width: innerWidth, height: innerHeight, lens });
    maps.want(mapFor(room)).catch((error: Error) => {
      console.error(`gaia: there is no map: ${error.message}`);
    });
  };
  window.addEventListener("resize", want);
  want();
}
