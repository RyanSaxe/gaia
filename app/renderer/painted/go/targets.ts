// All that a click can lead to: what is made of code, the boards with its name, and the
// posts where ways part.

import type { YardShape } from "@gaia/land";
import { lerp } from "@gaia/numbers";
import type {
  LandRecord,
  ThingRecord,
  WorldRecord,
} from "../../../builder/records.ts";
import type { Flat } from "../walk/ground.ts";
import { Outline } from "./outline.ts";
import type { Target } from "./pick.ts";

/** How high the middle of the plank with a name hangs, from the smallest to the greatest, and how far the board reaches above it, in meters. */
const BOARD = { low: 1.38, high: 1.95, over: 0.3 } as const;

/** The board with the name of a house. */
function boardOf(house: Target, { signs }: YardShape): Target[] {
  if (!signs) return [];
  const { x, z, turn, half, big } = signs.board;
  const middle = lerp(BOARD.low, BOARD.high, big);
  const plank = {
    at: [0, middle / 2, 0],
    half: [half, middle / 2, 0.1],
  } as const;
  return [
    {
      names: house,
      kind: "board",
      stature: "walls",
      x,
      z,
      turn,
      scale: 1,
      radius: half,
      height: middle + BOARD.over,
      solids: [{ ...plank, turn: 0 }],
    },
  ];
}

type Size = Pick<Target, "height" | "outline" | "radius" | "solids">;

/** Half the reach of the arms of a post, its height without them, and what each adds, in meters. */
const POST = { radius: 0.9, height: 2.05, arm: 0.38 } as const;

function postOf({ signs }: YardShape): Target[] {
  if (!signs?.post) return [];
  const { x, z, arms } = signs.post;
  return [
    {
      kind: "sign",
      stature: "hard",
      x,
      z,
      turn: 0,
      scale: 1,
      radius: POST.radius,
      height: POST.height + arms.length * POST.arm,
      solids: [],
    },
  ];
}

/** Gathers how large everything is while a world is loaded. */
export class Targets {
  readonly #sizes = new Map<string, Size>();

  take(record: WorldRecord): void {
    const taking = this.taking(record);
    while (taking.next().done !== true);
  }

  /** The same in small steps, for a world that comes while somebody walks. */
  *taking(record: WorldRecord): Generator<void, void> {
    if (record.type !== "thing") return;
    const { build, kind, radius, height, solids, look }: ThingRecord = record;
    const outline = kind === "landmark" ? yield* Outline.of(look) : undefined;
    this.#sizes.set(build, {
      radius,
      height,
      solids,
      ...(outline && { outline }),
    });
  }

  /** The same for a record that another world has as well. Nothing that was drawn is left in it, so it is measured as there. */
  carry(record: WorldRecord, last: Targets): void {
    if (record.type !== "thing") return;
    const size = last.#sizes.get(record.build);
    if (size) this.#sizes.set(record.build, size);
  }

  /** Everything where it stands, once all of it is known. */
  all({ plan, things, yards }: LandRecord): Target[] {
    const placed = plan.placed.map((thing, i): Target => {
      const { entity, kind, stature, x, z, turn, scale } = thing;
      const build = things[i]?.build ?? "";
      const size = this.#sizes.get(build);
      if (size === undefined) throw new Error(`Nothing is built for ${build}.`);
      return { id: entity.id, kind, stature, x, z, turn, scale, ...size };
    });
    const houses = new Map(placed.map((house) => [house.id, house]));
    const boards = yards.flatMap((yard) => {
      const house = houses.get(yard.id);
      return house ? boardOf(house, yard) : [];
    });
    return [...placed, ...boards, ...yards.flatMap(postOf)];
  }
}

export const doorsOf = ({ yards }: LandRecord): ReadonlyMap<string, Flat> =>
  new Map(
    yards.flatMap(({ id, door }) =>
      door ? [[id, { x: door[0], z: door[1] }] as const] : [],
    ),
  );
