// Hangs the finished map of a world on the easel, once the world is open, and that of
// each world that follows it.

import type { LandRecord } from "../../builder/records.ts";
import type { PaintedWorld } from "../../world-service/protocol.ts";
import { worldService } from "../service.ts";
import { type NameOf, namesIn } from "./board/called.ts";
import { type MapForm, mapFor, roomFor } from "./easel/furniture.ts";
import { Maps } from "./easel/map/maps.ts";
import { MapPage, type PaintedMap } from "./easel/map/page.ts";
import type { Crown } from "./easel/map/shade.ts";
import MapWorker from "./easel/map/worker.ts?worker";
import type { Owner, Place } from "./easel/owner.ts";
import type { WoodenEasel } from "./easel/wood/easel.ts";
import type { Target } from "./go/pick.ts";
import type { Painter } from "./painter.ts";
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
  readonly easel: WoodenEasel;
  readonly owner: Owner;
  readonly person: Person;
}
/** The world that the painter shows now. */
export interface Shown {
  readonly built: PaintedWorld;
  readonly targets: readonly Target[];
}

/** The form of the map that fills the window best. */
function formNow(): MapForm {
  const lens = Math.tan(LENS.upright / 2);
  return mapFor(roomFor({ width: innerWidth, height: innerHeight, lens }));
}

export class HungMaps {
  readonly #hanging: Hanging;
  #maps: Maps;
  #names: NameOf;
  /** What hangs there now, or leans. */
  #hung: { readonly of: Maps; readonly form: number } | undefined;

  constructor(hanging: Hanging, shown: Shown) {
    this.#hanging = hanging;
    this.#names = namesIn(hanging.painter.world.land.plan);
    this.#maps = this.#mapsOf(shown);
    // Whoever turns the window gets the other map.
    window.addEventListener("resize", () => this.#want());
    this.#want();
  }

  /** What a thing of the world is called that is shown now. */
  readonly nameOf: NameOf = (id) => this.#names(id);

  /** The painter shows a newer world now. The old map stays until the new one is done and nobody looks. */
  follow(shown: Shown): void {
    this.#names = namesIn(this.#hanging.painter.world.land.plan);
    this.#maps = this.#mapsOf(shown);
    this.#want();
  }

  #want(): void {
    this.#maps.want(formNow()).catch((error: Error) => {
      console.error(`gaia: there is no map: ${error.message}`);
    });
  }

  #mapsOf({ built: { world, pictures }, targets }: Shown): Maps {
    const { painter } = this.#hanging;
    const { plan, tables, dry } = painter.world.land;
    const names = this.#names;
    const maps: Maps = new Maps({
      world: { plan, tables, dry, crowns: crownsOf(targets) },
      studio: (): Worker => new MapWorker(),
      take: async (order, each): Promise<void> => painter.picture(order, each),
      kept: pictures,
      keep: (name, bytes): void => {
        worldService()?.send({ type: "world.picture", world, name, bytes });
      },
      hang: (map): void => {
        // The one of a world that is gone meanwhile comes too late.
        if (maps !== this.#maps) return;
        this.#hang(this.#pageOf(map, plan.placed, names), map.form);
      },
    });
    return maps;
  }

  /** Another form is hung at once, since the window has turned. The same one of a newer world waits. */
  #hang(page: MapPage, form: number): void {
    const { owner } = this.#hanging;
    const hung = this.#hung;
    this.#hung = { of: this.#maps, form };
    if (hung?.form === form && hung.of !== this.#maps) {
      owner.renew(page);
      return;
    }
    owner.plug("map", page);
    if (owner.is !== "walking" && owner.is !== "stepping") owner.resize();
  }

  #pageOf(
    map: PaintedMap,
    placed: LandRecord["plan"]["placed"],
    nameOf: NameOf,
  ): MapPage {
    const { easel, painter, person } = this.#hanging;
    return new MapPage({
      map,
      placed,
      height: painter.floor,
      easel,
      nameOf,
      here: (): Place => {
        const { at, yaw, pitch } = person.eye;
        return { x: at[0], y: at[1], z: at[2], yaw, pitch };
      },
    });
  }
}
