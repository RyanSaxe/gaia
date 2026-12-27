// The map as it can be painted while a world is built for the first time. The plan
// and the measured land say all that a painter needs: the land as a small picture, and
// what stands on it as lists, so that he sets every house down as a house.

import { type Plan, wayHalf } from "@gaia/plan";
import type { Direction } from "@gaia/sky";
import type { Seen } from "../../arrive/seen.ts";
import { type Eye, projection } from "../map/eye.ts";
import { type WrittenName, placeNames } from "../map/names.ts";
import { viewpoint } from "../map/viewpoint.ts";
import { type Color, type Country, colorsOf, mixed } from "./colors.ts";
import { type Laid, LaidLand } from "./laid.ts";
import { type LandSeen, SUN, landSeen } from "./land.ts";

/** Spots of the land for a wide and for an upright picture, about: enough for its hills and shores. */
const SPOTS = { wide: 168_000, tall: 97_000 } as const;
/** How far past the edge something may stand and still reach into the picture. */
const PAST = 0.03;
const SAND: Color = [0.86, 0.8, 0.6];
const BROOK: Color = [0.24, 0.56, 0.72];

/** Something that waits for its place in the world to be done. */
interface Waiting {
  /** The share of the work, from 0 to 1, after which that is so. */
  readonly when: number;
}
/** A house, a landmark or a tree. Places go from 0 to 1 from the upper left. */
export interface MapThing extends Waiting {
  /** Its entity. */
  readonly id: string;
  readonly is: "home" | "landmark" | "tree";
  /** Its foot. */
  readonly x: number;
  readonly y: number;
  /** The share of the picture's height that a meter of it takes, with its own scale in it. */
  readonly meter: number;
  /** How it is turned to the one who looks. */
  readonly turn: number;
  /** Its roof and its lit wall, or the shade and the light of its crown. */
  readonly dark: Color;
  readonly light: Color;
}
export interface MapLine extends Waiting {
  readonly is: "way" | "brook";
  readonly points: readonly (readonly [x: number, y: number])[];
  /** As a share of the picture's height. */
  readonly width: number;
  readonly color: Color;
}

export interface FirstMap {
  readonly eye: Eye;
  /** The way toward the sun that lights it. */
  readonly sun: Direction;
  /** The country at the middle of the land, whose air lies over all of it. */
  readonly air: Country;
  /** The land alone. */
  readonly land: LandSeen;
  /** The farthest first. */
  readonly things: readonly MapThing[];
  readonly lines: readonly MapLine[];
  readonly names: readonly (WrittenName & Waiting)[];
}

function mapKindOf(
  kind: string,
  seat?: Plan["placed"][number]["seat"],
): MapThing["is"] | undefined {
  if (kind === "home" || kind === "landmark" || kind === "tree") return kind;
  if (kind === "working" || kind === "civic") {
    return seat === "heart" ? "landmark" : "home";
  }
  return undefined;
}
const isSeen = (x: number, y: number): boolean =>
  Math.min(x, y) > -PAST && Math.max(x, y) < 1 + PAST;

class View {
  readonly #plan: Laid["plan"];
  readonly #land: LaidLand;
  readonly #eye: Eye;
  readonly #see: ReturnType<typeof projection>;
  readonly #seen: Seen;

  constructor(
    { plan, land, eye }: { plan: Laid["plan"]; land: LaidLand; eye: Eye },
    form: number,
    seen: Seen,
  ) {
    this.#plan = plan;
    this.#land = land;
    this.#eye = eye;
    this.#seen = seen;
    this.#see = projection(eye, form);
  }

  things(): MapThing[] {
    return this.#plan.placed
      .flatMap((placed) => {
        const { entity, kind, seat, x, z, scale, turn } = placed;
        const is = mapKindOf(kind, seat);
        if (is === undefined) return [];
        const at = this.#see(x, this.#land.height(x, z), z);
        if (at.deep < 1 || !isSeen(at.u, at.v)) return [];
        const thing: MapThing = {
          id: entity.id,
          is,
          x: at.u,
          y: at.v,
          meter: at.meter * scale,
          turn: turn - this.#eye.yaw,
          ...colorsOf(placed, this.#land.country(x, z)),
          when: this.#land.doneAt(x, z),
        };
        return [{ thing, deep: at.deep }];
      })
      .toSorted((a, b) => b.deep - a.deep)
      .map(({ thing }) => thing);
  }

  lines(): MapLine[] {
    const { ways, ground } = this.#plan;
    const brooks = ground.streams.map(({ points, half }) =>
      this.#line("brook", points, Math.max(...half)),
    );
    const paths = ways.map(({ points, weight }) =>
      this.#line("way", points, wayHalf(weight)),
    );
    return [...brooks, ...paths].filter(
      (line): line is MapLine => line !== undefined,
    );
  }

  #line(
    is: MapLine["is"],
    points: Plan["ways"][number]["points"],
    half: number,
  ): MapLine | undefined {
    const seen = points
      .map(([x, z]) => this.#see(x, this.#land.surface(x, z), z))
      .filter(({ deep }) => deep > 1);
    const middle = seen[seen.length >> 1];
    if (middle === undefined || !seen.some(({ u, v }) => isSeen(u, v))) {
      return undefined;
    }
    const isWay = is === "way";
    return {
      is,
      points: seen.map(({ u, v }) => [u, v]),
      width: 2 * half * middle.meter,
      color: mixed(
        this.#colorAt(middle.u, middle.v),
        isWay ? SAND : BROOK,
        0.5,
      ),
      when: isWay
        ? Math.max(...points.map(([x, z]) => this.#land.doneAt(x, z)))
        : 0,
    };
  }

  names(): (WrittenName & Waiting)[] {
    const byId = new Map(this.#plan.placed.map((p) => [p.entity.id, p]));
    const { width, height, colors } = this.#seen;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      for (let c = 0; c < 3; c++) {
        data[i * 4 + c] = 255 * (colors[i * 3 + c] as number);
      }
    }
    const picture = { width, height, data };
    const heightAt = (x: number, z: number): number => this.#land.height(x, z);
    return placeNames(this.#plan, heightAt, this.#eye, picture).map((name) => {
      const lead = byId.get(name.id);
      const when = lead ? this.#land.doneAt(lead.x, lead.z) : 0;
      return { ...name, when };
    });
  }

  #colorAt(u: number, v: number): Color {
    const { width, height, colors } = this.#seen;
    const x = Math.max(0, Math.min(width - 1, Math.floor(u * width)));
    const y = Math.max(0, Math.min(height - 1, Math.floor(v * height)));
    const at = (y * width + x) * 3;
    return [colors[at], colors[at + 1], colors[at + 2]] as unknown as Color;
  }
}

/** The first map in a form, width by height, or undefined for a world without any building. */
export function firstMap(laid: Laid, form: number): FirstMap | undefined {
  const { plan } = laid;
  const land = new LaidLand(laid);
  const eye = viewpoint(plan, (x, z) => land.height(x, z), form);
  if (eye === undefined) return undefined;
  const spots = SPOTS[form > 1 ? "wide" : "tall"];
  const width = Math.round(Math.sqrt(spots * form));
  const height = Math.round(width / form);
  const seen = landSeen(land, plan, eye, { form, width, height });
  const view = new View({ plan, land, eye }, form, seen);
  return {
    eye,
    sun: SUN,
    air: land.country(0, 0),
    land: seen,
    things: view.things(),
    lines: view.lines(),
    names: view.names(),
  };
}
