// Hangs the finished map of a world on the easel, once the world is open, and that of
// each world that follows it.

import type { LandRecord } from "../../builder/records.ts";
import type { PaintedWorld } from "../../world-service/protocol.ts";
import { worldService } from "../service.ts";
import { type NameOf, namesIn } from "./board/called.ts";
import { MATERIAL_DYES } from "./arrive/materials.ts";
import type { Seen } from "./arrive/seen.ts";
import { type Standing, seenIn } from "./arrive/spots.ts";
import { type MapForm, mapFor, roomFor } from "./easel/furniture.ts";
import { ComingMap } from "./easel/map/coming.ts";
import { Maps } from "./easel/map/maps.ts";
import { MapPage, type PaintedMap } from "./easel/map/page.ts";
import type { Crown } from "./easel/map/shade.ts";
import MapWorker from "./easel/map/worker.ts?worker";
import type { CoverWith, Land, Owner, Place } from "./easel/owner.ts";
import type { WoodenEasel } from "./easel/wood/easel.ts";
import type { Target } from "./go/pick.ts";
import type { Painter } from "./painter.ts";
import type { PictureOrder } from "./picture.ts";
import type { Person } from "./person/person.ts";
import { LENS } from "./stroll.ts";

/** Spots of the land that the painter looks at before he paints a map, and how many pixels are drawn each way for one. */
const SPOTS = { count: 42_000, fine: 2 } as const;
const WHOLE = { left: 0, right: 1, top: 0, bottom: 1 } as const;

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

const standingIn = (targets: readonly Target[]): Standing[] =>
  targets.flatMap(({ kind, stature, names, x, z, radius, scale }) => {
    const isHouse = stature === "walls" && names === undefined;
    if (!isHouse && kind !== "tree") return [];
    return [{ x, z, radius: radius * scale, isHouse }];
  });

export interface Hanging {
  readonly painter: Painter;
  readonly easel: WoodenEasel;
  readonly owner: Owner;
  readonly person: Person;
  /** The painter who is at work on a map until it is done. */
  readonly cover: CoverWith;
  readonly land: Pick<Land, "isCalm" | "light">;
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
  readonly #coming: ComingMap;
  #maps: Maps;
  #names: NameOf;
  /** What hangs there now, or leans. */
  #hung: { readonly of: Maps; readonly form: number } | undefined;

  constructor(hanging: Hanging, shown: Shown) {
    this.#hanging = hanging;
    this.#names = namesIn(hanging.painter.world.land.plan);
    this.#coming = new ComingMap(hanging);
    this.#maps = this.#mapsOf(shown);
    hanging.owner.wait(this.#coming);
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
      begun: (order, form): void => {
        this.#coming.begin(form, this.#surveyFor(order, targets));
      },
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

  /** The land from the eye of a map, as a painter sees it. */
  async #surveyFor(
    order: PictureOrder,
    targets: readonly Target[],
  ): Promise<Seen> {
    const { painter } = this.#hanging;
    const { eye, lens } = order;
    const form = order.width / order.height;
    const width = Math.round(Math.sqrt(SPOTS.count * form));
    const height = Math.round(width / form);
    const size = { width, height, fine: SPOTS.fine };
    const glimpse = await painter.survey({ ...order, ...size }, MATERIAL_DYES);
    const from = { eye, upright: lens.upright, form, part: WHOLE };
    return seenIn(glimpse, from, {
      ground: painter.floor,
      standing: standingIn(targets),
    });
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
