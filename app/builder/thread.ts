// One worker thread of the builder. It makes one piece for each order.

import { getHeapStatistics, setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { parentPort, workerData } from "node:worker_threads";
import type { Answer } from "./pool.ts";
import { type CellOrder, makeCell } from "./work/afar.ts";
import {
  type CoverOrder,
  type WoodsOrder,
  makeCover,
  makeWoods,
} from "./work/cover.ts";
import { type CloudOrder, makeCloud } from "./work/cloud.ts";
import { type EarshotOrder, makeEarshot } from "./work/earshot/index.ts";
import {
  type HillsOrder,
  type SquareOrder,
  type WaterOrder,
  makeHills,
  makeSquare,
  makeWater,
} from "./work/ground.ts";
import { memoryOf } from "./work/memory.ts";
import { Site } from "./work/site.ts";
import {
  type PlanOrder,
  type SurveyOrder,
  planned,
  survey,
} from "./work/survey.ts";
import type { ThingOrder } from "./work/form.ts";
import { makeThing } from "./work/thing.ts";
import { type YardOrder, makeYard } from "./work/yard.ts";
import { hurry } from "./haste.ts";
import { Keep, type KeepOptions } from "./keep.ts";
import type { WorldData } from "./world.ts";

/** What every thread is given when it starts. */
export interface ThreadData {
  readonly keep: KeepOptions;
  /** The library by which it asks for speed (`haste.ts`), if somebody waits for the world. */
  readonly haste?: string | undefined;
  /** The world whose pieces it makes. It isn't there before the land is measured. */
  readonly world?: WorldData;
}

/** What a thread can be asked for. */
type Order =
  | CellOrder
  | CloudOrder
  | CoverOrder
  | EarshotOrder
  | HillsOrder
  | PlanOrder
  | SquareOrder
  | SurveyOrder
  | ThingOrder
  | WaterOrder
  | WoodsOrder
  | YardOrder;

const data = workerData as ThreadData;
if (data.haste !== undefined) hurry(data.haste);
const keep = new Keep(data.keep);
let site: Site | undefined;
/** The world that all threads of a run share. */
function here(): Site {
  if (data.world === undefined) throw new Error("There is no world yet.");
  return (site ??= new Site(data.world, keep));
}

/** A piece of the world that all threads share. */
function pieceOf(
  order: Exclude<Order, CloudOrder | PlanOrder | SurveyOrder>,
): unknown {
  switch (order.type) {
    case "cell":
      return makeCell(order, here());
    case "cover":
      return makeCover(order, here());
    case "earshot":
      return makeEarshot(order, here());
    case "hills":
      return makeHills(order, here());
    case "square":
      return makeSquare(order, here());
    case "thing":
      return makeThing(order, here());
    case "water":
      return makeWater(order, here());
    case "woods":
      return makeWoods(order, here());
    case "yard":
      return makeYard(order, here());
    default:
      return order satisfies never;
  }
}

function make(order: Order): unknown {
  if (order.type === "cloud") return makeCloud(order, keep);
  if (order.type === "plan") return planned(order);
  if (order.type === "survey") return survey(order);
  const piece = pieceOf(order);
  // They would come to light with the thread's next piece, whichever that is, and be numbered another way each time.
  if (here().justUsed().length > 0) {
    throw new Error("It uses shared parts and doesn't tell of them.");
  }
  return piece;
}

setFlagsFromString("--expose-gc");
const collect = runInNewContext("gc") as () => void;
/** A thread keeps some 80 MB and holds twice that for them. V8 would let garbage pile up to 400 MB more in every thread before it looked. */
const UNTIDY = 240 * 2 ** 20;

if (parentPort === null) {
  throw new Error("The builder's thread runs in a worker only.");
}
const port = parentPort;
port.on("message", (order: Order) => {
  let answer: Answer<unknown>;
  try {
    answer = { result: make(order) };
  } catch (error) {
    answer = { error: `${order.type}: ${(error as Error).message}` };
  }
  const memory = "result" in answer ? memoryOf(answer.result) : [];
  port.postMessage(answer, memory);
  if (getHeapStatistics().total_heap_size > UNTIDY) collect();
});
