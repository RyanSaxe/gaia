// Chooses which block stands for each piece of code.

import { clamp } from "@gaia/numbers";
import {
  type Block,
  IMPORTANCE,
  type Leaning,
  SEATS,
  type Seat,
  type Stature,
  TRAITS,
  type Trait,
} from "./blocks.ts";
import { DOING, type Facts } from "./facts.ts";
import { type Judge, decide } from "./judge.ts";
import type { CodeModel, Coded } from "./model.ts";
import { dirsOf } from "./model.ts";
import { known, mostOf } from "./numbers.ts";
import { type Seeds, chanceIn } from "./seeds.ts";
import { importanceStep } from "./steps.ts";

const STEPS = IMPORTANCE.length;

/** What the place asks of whatever stands in it, and what stands there already. */
export interface Surroundings {
  /** What each stature gains here. */
  readonly lean?: Partial<Record<Stature, number>>;
  /** How many of each block stand beside it, of which there may be no more than a block allows. */
  readonly beside?: ReadonlyMap<string, number>;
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
      b.stands.includes(offer.seat) && among >= b.rank[0] && own <= b.rank[1],
  );
}

function oftenIn(n: number): string {
  if (n === 0) return "nowhere";
  if (n < 3) return "in a few places";
  return n < 12 ? "in several places" : "in many places";
}
function lengthOf(lines: number): string {
  if (lines < 6) return "a few lines";
  if (lines < 30) return "short";
  return lines < 120 ? "of some length" : "long";
}

/** What whoever judges is told of any piece of code: facts in words, and nothing out of the code itself. */
export function toldOf(f: Facts): Record<string, unknown> {
  const most = mostOf(DOING, (trait) => f.traits[trait]);
  return {
    name: f.name,
    path: f.path,
    is: f.of === "definition" || f.of === "file" ? `${f.role} ${f.of}` : f.of,
    "what it does": TRAITS[f.test ? "checks" : most],
    size: lengthOf(f.lines),
    "used elsewhere": oftenIn(f.usedBy),
    "uses other code": oftenIn(f.uses),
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

function chooseBlock(
  judge: Judge,
  blocks: readonly Block[],
  offer: Offer,
): Block {
  const { seat, facts, lean, beside } = offer;
  const { id } = offer.entity;
  const can = offered(blocks, offer);
  if (can.length === 0) {
    throw new Error(`No block says it can stand ${SEATS[seat]} for ${id}`);
  }
  const leaning: Leaning = Object.fromEntries(
    can.map((b) => {
      const full = (beside?.get(b.id) ?? 0) >= (b.most ?? Infinity);
      return [b.id, full ? -99 : (lean?.[b.body.stature] ?? 0)];
    }),
  );
  const chosen = decide(
    judge,
    {
      about: id,
      ask: `What should stand for this piece of code? It stands ${SEATS[seat]}. Whatever is offered already suits how much it matters, so choose by character: whose way of being is most like what this code does?`,
      options: Object.fromEntries(can.map((b) => [b.id, b.says])),
      told: toldOf(facts),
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
    block: ({ entity, facts }, seat, around = {}): Block =>
      chooseBlock(judge, blocks, {
        ...around,
        entity,
        facts,
        seat,
        weight: known(weights, entity.id),
        seed: seeds(`${seat}:${entity.id}`),
      }),
  };
}
