// All that a click can lead to: what is made of code, and the posts where ways part.

import type { YardShape } from "@gaia/land";
import type {
  LandRecord,
  ThingRecord,
  WorldRecord,
} from "../../../builder/records.ts";
import type { Flat } from "../walk/ground.ts";
import type { Target } from "./pick.ts";

type Size = Pick<Target, "height" | "radius" | "solids">;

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
    if (record.type !== "thing") return;
    const { build, radius, height, solids }: ThingRecord = record;
    this.#sizes.set(build, { radius, height, solids });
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
    return [...placed, ...yards.flatMap(postOf)];
  }
}

export const doorsOf = ({ yards }: LandRecord): ReadonlyMap<string, Flat> =>
  new Map(
    yards.flatMap(({ id, door }) =>
      door ? [[id, { x: door[0], z: door[1] }] as const] : [],
    ),
  );
