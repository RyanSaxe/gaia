// Writes down where the land of a world lies, for the next time it is laid out.

import type { CodeGraph } from "@gaia/schema";
import type { Choices } from "./choices.ts";
import type { Gathered } from "./companies.ts";
import type { Divided, RegionDir, Stands } from "./divide.ts";
import type { Green } from "./facing.ts";
import { type Focus, scaleOf } from "./focus.ts";
import {
  type HamletKept,
  type Joined,
  type LookKept,
  MEMORY_VERSION,
  type Memory,
  type More,
  type OutskirtsKept,
  type PlaceKept,
  type PlotKept,
  type RegionKept,
  type StandKept,
  type VisionKept,
  freshLineage,
} from "./memory.ts";
import { heldIn, known } from "./numbers.ts";
import { OUTSKIRTS_ABOUT, type OutskirtsChosen } from "./outskirts.ts";
import { GATHERS, ON_PLOT } from "./remembered.ts";
import type { Seeds } from "./seeds.ts";
import type { Standing } from "./thing.ts";
import {
  DISTRICT_KIT,
  VISION_ABOUT,
  type WorldVisionChosen,
} from "./vision.ts";
import type { Relief } from "./waters.ts";
import type { Placed, Region, Way } from "./world.ts";

/** All that is worth remembering of a world that has just been laid out. */
export interface LaidOut {
  readonly graph: CodeGraph;
  readonly seeds: Seeds;
  readonly choices: Choices;
  readonly d: Divided;
  readonly outskirts: OutskirtsChosen;
  readonly vision: WorldVisionChosen;
  readonly relief: Relief;
  readonly greens: readonly Green[];
  readonly regions: readonly Region[];
  readonly ways: readonly Way[];
  readonly joined: readonly Joined[];
  /** What each file and folder would be on ground of its own. */
  readonly stands: Stands;
  /** The middles of all places, and what gathered round each. */
  readonly foci: readonly Focus[];
  readonly gathered: readonly Gathered[];
  readonly placed: readonly Placed[];
}

/** Gives each look a number. Things that look the same share it. */
class Looks {
  readonly all: LookKept[] = [];
  readonly #numbers = new Map<string, number>();

  numberOf(look: LookKept): number {
    return heldIn(
      this.#numbers,
      JSON.stringify(look),
      () => this.all.push(look) - 1,
    );
  }
}

function outskirtsKept(
  chosen: OutskirtsChosen,
  choices: Choices,
): OutskirtsKept {
  const guessed = choices.guessed(
    OUTSKIRTS_ABOUT,
    Object.fromEntries(
      Object.entries(chosen).map(([name, option]) => [
        `outskirts.${name}`,
        option,
      ]),
    ),
  );
  return {
    chosen,
    guessed: guessed.map((name) => name.slice("outskirts.".length)),
  };
}

function visionKept(chosen: WorldVisionChosen, choices: Choices): VisionKept {
  const guessed = choices.guessed(
    VISION_ABOUT,
    Object.fromEntries(
      Object.entries(chosen).map(([name, option]) => [
        `vision.${name}`,
        option,
      ]),
    ),
  );
  return {
    chosen,
    guessed: guessed.map((name) => name.slice("vision.".length)),
  };
}

const regionQuestionName = (name: string): string =>
  name in DISTRICT_KIT ? `district.${name}` : `region.${name}`;

function regionKept(
  { lead, directory, palette, chosen }: Region,
  { key }: RegionDir,
  choices: Choices,
): RegionKept {
  const guessed = choices.guessed(
    `region:${key}`,
    Object.fromEntries(
      Object.entries({ ...chosen, palette }).map(([name, option]) => [
        regionQuestionName(name),
        option,
      ]),
    ),
  );
  return {
    key,
    directory,
    lead,
    palette,
    chosen,
    guessed: guessed.map((name) =>
      name.includes(".") ? name.slice(name.indexOf(".") + 1) : name,
    ),
  };
}

function lookOf(
  { entity, kind, seat, chosen }: Placed,
  choices: Choices,
): LookKept {
  const options = {
    [`stands.${seat}`]: kind,
    ...Object.fromEntries(
      Object.entries(chosen).map(([name, option]) => [
        `${kind}.${name}`,
        option,
      ]),
    ),
  };
  const guessed = choices
    .guessed(entity.id, options)
    .map((name) =>
      name === `stands.${seat}` ? "stands" : name.slice(kind.length + 1),
    );
  return { is: kind, seat, chosen, guessed };
}

export function memoryOf(laid: LaidOut): Memory {
  const { graph, seeds, choices, d, relief, ways, joined } = laid;
  const looks = new Looks();
  const lineages = new Map(graph.nodes.map((n) => [n.id, n.lineage]));
  const placed = new Map(laid.placed.map((p) => [p.entity.id, p]));

  /** `more` is what only a focus has to say. */
  const standKept = (
    s: Standing,
    isLent: boolean,
    more: More = {},
  ): StandKept => {
    const { entity, x, z, turn, scale, block } = s;
    const { id, born } = entity;
    const lineage = lineages.get(id);
    const all: More = {
      ...(lineage === undefined || lineage === freshLineage(id)
        ? {}
        : { lineage }),
      ...(born === undefined ? {} : { born }),
      ...(isLent ? { lent: true } : {}),
      ...(scale === scaleOf(entity, block, seeds) ? {} : { scale }),
      ...more,
    };
    const look = looks.numberOf(lookOf(known(placed, id), choices));
    return Object.keys(all).length === 0
      ? [x, z, turn, look]
      : [x, z, turn, look, all];
  };
  const placeKept = (
    { focus, around, lent }: Gathered,
    middle: Focus,
  ): PlaceKept => {
    const { id } = focus.entity;
    const { keeper, file, gathering } = focus;
    const hasMoved = focus.x !== middle.x || focus.z !== middle.z;
    const plot = focus.seat === "plot" ? undefined : known(laid.stands, id).id;
    const guessed = choices.guessed(id, {
      ...(file === undefined ? {} : { [GATHERS]: gathering }),
      ...(plot === undefined ? {} : { [ON_PLOT]: plot }),
    });
    return {
      id,
      at: standKept(focus, lent.has(id), {
        ...(hasMoved ? { from: [middle.x, middle.z] } : {}),
        ...(keeper === undefined ? {} : { keeper }),
        ...(plot === undefined ? {} : { plot }),
        ...(guessed.length === 0 ? {} : { guessed }),
      }),
      ...(file === undefined ? {} : { gathering }),
      holds: around.map((s) => [
        s.entity.id.slice(s.entity.id.indexOf("#") + 1),
        ...standKept(s, lent.has(s.entity.id)),
      ]),
    };
  };
  const places = laid.gathered.map((g, i) =>
    placeKept(g, laid.foci[i] as Focus),
  );
  return {
    version: MEMORY_VERSION,
    project: graph.projectId,
    size: d.size,
    drawn: d.drawn,
    step: d.step,
    n: d.n,
    outskirts: outskirtsKept(laid.outskirts, choices),
    vision: visionKept(laid.vision, choices),
    regions: laid.regions.map((r, i) =>
      regionKept(r, d.regions[i] as RegionDir, choices),
    ),
    hamlets: d.hamlets.map(({ region, first }, i): HamletKept => ({
      region,
      first,
      green: laid.greens[i] as Green,
    })),
    plots: d.plots.map(({ id, region, yard, sites }): PlotKept => ({
      id,
      region,
      ...(yard < 0 ? {} : { hamlet: yard }),
      sites,
    })),
    waters: relief.waters,
    streams: relief.streams,
    ways,
    joined,
    looks: looks.all,
    places,
  };
}
