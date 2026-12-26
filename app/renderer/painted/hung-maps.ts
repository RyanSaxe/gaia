// Hangs the finished map of a world on the easel, once the world is open, and that of
// each world that follows it.

import type { LandRecord } from "../../builder/records.ts";
import type { PaintedWorld } from "../../world-service/protocol.ts";
import { worldService } from "../service.ts";
import { type NameOf, namesIn } from "./board/called.ts";
import { type Folder, foldersIn } from "./board/folders.ts";
import { MATERIAL_DYES } from "./arrive/materials.ts";
import { MAPS, type MapForm, mapFor, roomFor } from "./easel/furniture.ts";
import { ComingMap } from "./easel/map/coming.ts";
import { Maps } from "./easel/map/maps.ts";
import { MapPage, type PaintedMap } from "./easel/map/page.ts";
import { Sides } from "./easel/map/sides.ts";
import type { Standing } from "./easel/map/studio.ts";
import MapWorker from "./easel/map/worker.ts?worker";
import type { CoverWith, Land, Owner, Place } from "./easel/owner.ts";
import type { WoodenEasel } from "./easel/wood/easel.ts";
import type { Target } from "./go/pick.ts";
import type { DyedGlimpse, Painter } from "./painter.ts";
import type { Person } from "./person/person.ts";
import { LENS } from "./stroll.ts";

const standingIn = (targets: readonly Target[]): Standing[] =>
  targets.flatMap(({ kind, stature, names, x, z, radius, height, scale }) => {
    const isHouse = stature === "walls" && names === undefined;
    if (!isHouse && kind !== "tree") return [];
    const size = { radius: radius * scale, tall: height * scale };
    return [{ x, z, ...size, isHouse }];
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

/** Keeps something that was made of a world. */
const keptFor =
  (world: string) =>
  (name: string, bytes: Uint8Array): void => {
    worldService()?.send({ type: "world.picture", world, name, bytes });
  };

export class HungMaps {
  readonly #hanging: Hanging;
  readonly #coming: ComingMap;
  /** They belong to the project, and so to every world of it. */
  readonly #sides: Sides;
  #maps: Maps;
  #names: NameOf;
  #folders: readonly Folder[];
  /** What hangs there now, or leans. */
  #hung: { readonly of: Maps; readonly form: number } | undefined;

  constructor(hanging: Hanging, shown: Shown) {
    this.#hanging = hanging;
    const { plan } = hanging.painter.world.land;
    this.#names = namesIn(plan);
    this.#folders = foldersIn(plan.placed, this.#names);
    this.#coming = new ComingMap({
      ...hanging,
      form: (): number => MAPS[formNow()],
    });
    const { world, pictures } = shown.built;
    this.#sides = new Sides({ kept: pictures, keep: keptFor(world) });
    this.#maps = this.#mapsOf(shown);
    hanging.owner.wait(this.#coming);
    // Whoever turns the window gets the other map.
    window.addEventListener("resize", () => this.#want());
    this.#want();
  }

  /** What a thing of the world is called that is shown now. */
  readonly nameOf: NameOf = (id) => this.#names(id);

  /** The folders of the world that is shown now. */
  readonly folders = (): readonly Folder[] => this.#folders;

  /** The painter shows a newer world now. The old map stays until the new one is done and nobody looks. */
  follow(shown: Shown): void {
    const { plan } = this.#hanging.painter.world.land;
    this.#names = namesIn(plan);
    this.#folders = foldersIn(plan.placed, this.#names);
    this.#maps = this.#mapsOf(shown);
    this.#want();
  }

  #want(): void {
    const maps = this.#maps;
    maps.want(formNow()).catch(this.#told(maps, "there is no map"));
  }
  /** What to do when something of a map fails. That of a world that has given way to a newer one was only broken off. */
  #told(maps: Maps, what: string): (error: Error) => void {
    return ({ message }) => {
      if (maps === this.#maps) console.error(`gaia: ${what}: ${message}`);
    };
  }

  #mapsOf({ built: { world, pictures }, targets }: Shown): Maps {
    const { painter } = this.#hanging;
    const { plan, tables, dry } = painter.world.land;
    const names = this.#names;
    const maps: Maps = new Maps({
      world: { plan, tables, dry, things: standingIn(targets) },
      studio: (): Worker => new MapWorker(),
      take: async (order, each): Promise<void> => painter.picture(order, each),
      survey: async (order): Promise<DyedGlimpse> =>
        painter.survey(order, MATERIAL_DYES),
      begun: (form, seen): void => {
        // The map itself may come all the same.
        seen.catch(this.#told(maps, "the painter can't see the map"));
        this.#coming.begin(form, seen);
      },
      sides: this.#sides,
      kept: pictures,
      keep: keptFor(world),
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
    // The first one takes its place by itself where somebody waits for it.
    const isThere = hung === undefined && owner.is === "map";
    const isOpen = owner.is !== "walking" && owner.is !== "stepping";
    if (isOpen && !isThere) owner.resize();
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
