// Chooses which block stands for each piece of code.

import { clamp } from "@gaia/numbers";
import {
  type Block,
  IMPORTANCE,
  type Leaning,
  type Near,
  SEATS,
  type Seat,
  type Stature,
  TRAITS,
  type Trait,
} from "./blocks.ts";
import { DOING, type Facts } from "./facts.ts";
import {
  ASKED_IN,
  type Judge,
  type Question,
  type Round,
  decide,
} from "./judge.ts";
import type { CodeModel, Coded } from "./model.ts";
import { dirsOf } from "./model.ts";
import { known, mostOf } from "./numbers.ts";
import type { Stood } from "./remembered.ts";
import { type Seeds, chanceIn } from "./seeds.ts";
import { importanceStep } from "./steps.ts";
import { bornAs } from "./world.ts";

const STEPS = IMPORTANCE.length;

/** What the place asks of whatever stands in it, and what stands there already. */
export interface Surroundings {
  /** What each stature gains here. */
  readonly lean?: Partial<Record<Stature, number>>;
  /** Optional per-block leaning (e.g. village building-mix balance within a district). */
  readonly blockLean?: Readonly<Record<string, number>>;
  /** How many of each block stand beside it, of which there may be no more than a block allows. */
  readonly beside?: ReadonlyMap<string, number>;
  /** Surroundings present at this spot, used to gate blocks that require them (such as waterfront near water). */
  readonly near?: ReadonlySet<Near>;
  /** Settled district architectural & ecological kit context for hero plot and heart decisions. */
  readonly district?: Readonly<Record<string, string>>;
}

interface Offer extends Surroundings, Coded {
  readonly seat: Seat;
  /**
   * How much it weighs among its like, in five steps. Its like are what lies in
   * the same folder, or in the same file, so nothing that happens elsewhere in
   * the project changes it.
   */
  readonly weight: number;
  readonly seed: number;
  /** The block that stood for it here before. Its like may have come to matter more since, and it stays what it is. */
  readonly was: string | undefined;
}

/**
 * The blocks that say they can stand here and bear it. How much a piece of code
 * matters is settled by this alone, before anybody is asked, so a judge is left to
 * choose by character.
 */
function offered(blocks: readonly Block[], offer: Offer): Block[] {
  const among = (offer.weight + 0.5) / STEPS;
  const own = (importanceStep(offer.entity) + 0.5) / STEPS;
  return blocks.filter(
    (b) =>
      b.stands.includes(offer.seat) &&
      (among >= b.rank[0] || b.id === offer.was) &&
      own <= b.rank[1] &&
      (offer.seat !== "plot" ||
        b.id === offer.was ||
        b.requires === undefined ||
        meetsRequires(b.requires, offer.near, offer.seat)),
  );
}

const OFTEN = [
  "nowhere",
  "in a few places",
  "in several places",
  "in many places",
] as const;
const oftenStep = (n: number): number =>
  [1, 3, 12].filter((least) => n >= least).length;
const LENGTH = ["a few lines", "short", "of some length", "long"] as const;
const lengthStep = (lines: number): number =>
  [6, 30, 120].filter((least) => lines >= least).length;

const doesMostly = (f: Facts): Trait =>
  f.test ? "checks" : mostOf(DOING, (trait) => f.traits[trait]);

/** What an answer about a piece of code rests on. Its path is no part of that, so a file can move. */
export const restsOf = (f: Facts): Question["rests"] => ({
  name: f.name,
  of: f.of,
  role: f.role,
  does: doesMostly(f),
  length: lengthStep(f.lines),
  usedBy: oftenStep(f.usedBy),
  uses: oftenStep(f.uses),
  holds: f.holds,
});

/** What whoever judges is told of any piece of code: facts in words, and nothing out of the code itself. */
export function toldOf(f: Facts): Question["told"] {
  return {
    name: f.name,
    path: f.path,
    is: f.of === "definition" || f.of === "file" ? `${f.role} ${f.of}` : f.of,
    "what it does": TRAITS[doesMostly(f)],
    size: LENGTH[lengthStep(f.lines)],
    "used elsewhere": OFTEN[oftenStep(f.usedBy)],
    "uses other code": OFTEN[oftenStep(f.uses)],
    ...(f.holds.length > 0 ? { holds: f.holds } : {}),
    ...(f.test ? { "part of the tests": true } : {}),
  };
}

function guessOf(block: Block, { facts, weight, seed }: Offer): number {
  let guess = Math.log(block.often);
  for (const [name, much] of Object.entries(block.speaks)) {
    const trait = name as Trait;
    guess +=
      much *
      (trait === "weight" ? weight / (STEPS - 1) - 0.5 : facts.traits[trait]);
  }
  // A little chance of its own, so that like things are not all one thing.
  return (
    guess -
    0.7 * Math.log(-Math.log(clamp(chanceIn(seed, block.id), 0.001, 0.999)))
  );
}

const CHOSEN_IN: Readonly<Record<Seat, Round>> = {
  plot: ASKED_IN.grounds,
  heart: ASKED_IN.regions,
  garden: ASKED_IN.company,
  company: ASKED_IN.company,
};

const SECONDARY_BUILDINGS = new Set(["working", "civic"]);

function meetsRequires(
  requires: readonly Near[],
  near: ReadonlySet<Near> | undefined,
  seat: Seat,
): boolean {
  return requires.every(
    (need) =>
      near?.has(need) === true || (need === "garden" && seat === "garden"),
  );
}

function isAtLimit(
  b: Block,
  beside: ReadonlyMap<string, number> | undefined,
): boolean {
  return (beside?.get(b.id) ?? 0) >= (b.most ?? Infinity);
}

const requiresBonus = (requires: readonly Near[]): number => {
  if (requires.includes("water")) return 1.4;
  return requires.includes("path") ? 0.6 : 0;
};

const requiresPenalty = (requires: readonly Near[]): number =>
  requires.includes("water") ? -99 : -7.5;

const baseLeaningOf = (b: Block, offer: Offer): number =>
  (offer.lean?.[b.body.stature] ?? 0) + (offer.blockLean?.[b.id] ?? 0);

function leaningOf(b: Block, offer: Offer): number {
  const { beside, near, seat, was } = offer;
  if (isAtLimit(b, beside)) return -99;
  const kept = b.id === was;
  if (seat === "heart" && SECONDARY_BUILDINGS.has(b.id)) return kept ? 0 : -7.5;
  const base = baseLeaningOf(b, offer);
  if (b.requires === undefined) return base;
  if (meetsRequires(b.requires, near, seat)) {
    return base + requiresBonus(b.requires);
  }
  return kept ? base : requiresPenalty(b.requires);
}

function askForSeat(seat: Seat, can: readonly Block[]): string {
  if (
    seat === "plot" &&
    can.some((b) => b.id === "home" || b.id === "working" || b.id === "civic")
  ) {
    return "What should stand on this plot for this file or folder? Build a lived-in village where cozy homes (`home`) make up roughly half or more of buildings in every district (even in small libraries): choose `home` for everyday domain modules, ops, models, UI components, views, handlers, and substantive helpers; reserve `working` (~15-25%) strictly for heavy engines, compilers, build/render pipelines, runners, stores, and analyzers; reserve `civic` (~10-20%, never dozens in one district) strictly for shared routers, protocols, configs, marketplaces, and cross-cutting adapters; and choose trees, rocks, or flowers for lightweight standalone utilities, constants, or prose.";
  }
  return `What should stand for this piece of code? It stands ${SEATS[seat]}. Whatever is offered already suits how much it matters, so choose by character: whose way of being is most like what this code does?`;
}

function chooseBlock(
  judge: Judge,
  blocks: readonly Block[],
  offer: Offer,
): Block {
  const { seat, facts, district } = offer;
  const { id } = offer.entity;
  const can = offered(blocks, offer);
  if (can.length === 0) {
    throw new Error(`No block says it can stand ${SEATS[seat]} for ${id}`);
  }
  const leaning: Leaning = Object.fromEntries(
    can.map((b) => [b.id, leaningOf(b, offer)]),
  );
  const chosen = decide(
    judge,
    {
      about: id,
      name: `stands.${seat}`,
      round: CHOSEN_IN[seat],
      ask: askForSeat(seat, can),
      options: Object.fromEntries(can.map((b) => [b.id, b.says])),
      told:
        district === undefined
          ? toldOf(facts)
          : { ...toldOf(facts), ...district },
      rests: restsOf(facts),
      guess: Object.fromEntries(can.map((b) => [b.id, guessOf(b, offer)])),
    },
    leaning,
  );
  return can.find((b) => b.id === chosen) as Block;
}

/** Which fifth of its like each of `like` belongs to, by the id of its entity. What lies alone is weighed by its own importance. */
function weighed(like: readonly Coded[]): [string, number][] {
  const [first, ...others] = like;
  if (first === undefined) return [];
  if (others.length === 0) {
    return [[first.entity.id, importanceStep(first.entity)]];
  }
  return like
    .toSorted((a, b) => a.entity.rank - b.entity.rank)
    .map((m, i) => [
      m.entity.id,
      Math.min(STEPS - 1, Math.floor(((i + 1) / like.length) * STEPS)),
    ]);
}

/** The block that stood for something at a seat before, or would have. */
function blockBefore(was: Stood | undefined, seat: Seat): string | undefined {
  if (was?.seat === seat) return was.is;
  return seat === "plot" ? was?.plot : undefined;
}

/** Everything that is asked for in one world: the blocks there are, and who judges. */
export interface Choosing {
  readonly judge: Judge;
  readonly seeds: Seeds;
  /** Which block stands for a piece of code at a seat. */
  readonly block: (one: Coded, seat: Seat, around?: Surroundings) => Block;
}

export function choosingFor(
  model: CodeModel,
  blocks: readonly Block[],
  judge: Judge,
  had: ReadonlyMap<string, Stood> = new Map(),
): Choosing {
  const weights = new Map([
    ...weighed([model.root]),
    ...dirsOf(model.root).flatMap((d) => [
      ...weighed([...d.files, ...d.dirs]),
      ...d.files.flatMap((f) => weighed(f.defs)),
    ]),
  ]);
  const { seeds } = model;
  return {
    judge,
    seeds,
    block: ({ entity, facts }, seat, around = {}): Block => {
      return chooseBlock(judge, blocks, {
        ...around,
        entity,
        facts,
        seat,
        weight: known(weights, entity.id),
        was: blockBefore(had.get(entity.id), seat),
        seed: seeds(`${seat}:${bornAs(entity)}`),
      });
    },
  };
}
