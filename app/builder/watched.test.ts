import { Parts, shrub } from "@gaia/forms";
import { streamOf } from "@gaia/numbers";
import { type Look, factsOf, packLibrary } from "@gaia/pieces";
import type { Placed } from "@gaia/plan";
import { expect, it } from "vitest";
import { type LaidRecord, laid } from "./laid.ts";
import { recordsIn } from "./shelved.ts";
import { type FinishedThing, Watched } from "./watched.ts";
import { lookOf } from "./work/looks.ts";
import type { NewPart } from "./work/site.ts";
import type { Stood } from "./world.ts";

/** A place where a shrub of a build stands for a piece of code. */
const stoodAt = (id: string, build: string): Stood => ({
  thing: {
    entity: { id, quality: 1, importance: 0.5, rank: 0.5 },
    build: `shrub|minor|sound|${build}`,
  } as unknown as Placed,
  footing: { y: 0, lean: 0 },
  stand: { at: [1, 2, 3], yaw: 0, scale: 1, lean: [0, 0] },
});

function shrubOf(): { readonly look: Look; readonly parts: Parts } {
  const parts = new Parts();
  const { paints } = shrub(
    { form: "rose", bloom: "warm", weight: 1, age: 1, rand: streamOf("a") },
    parts,
  );
  const { look } = lookOf(paints, {
    packing: {
      body: "thing",
      seed: 1,
      factsFor: ({ id }) => factsOf(parts.all.get(id) ?? []),
    },
    shaping: {},
  });
  return { look, parts };
}

function recordOf(look: Look): LaidRecord {
  return laid({
    type: "thing",
    build: "a",
    kind: "shrub",
    radius: 1,
    height: 1,
    front: 0,
    isSoftNear: false,
    look,
    solids: [],
    lamps: [],
  });
}

const yardOf = (id: string, look: Look): LaidRecord =>
  laid({ type: "yard", id, x: 1, z: 3, radius: 5, look, solids: [] });

it("a thing comes once, when it is finished or when it is asked for later, with all it is drawn from", () => {
  const told: FinishedThing[] = [];
  const watched = new Watched((thing) => told.push(thing));
  const { look, parts } = shrubOf();
  const partsOf = (names: readonly string[]): readonly NewPart[] =>
    names.map((id) => [id, Float32Array.from(parts.all.get(id) ?? [])]);
  const finish = ({ thing }: Pick<Stood, "thing">): void => {
    const state = thing.build.split("|").with(2, "thriving").join("|");
    watched.finish(state, recordOf(look), partsOf);
  };
  const [one, twin, later, other] = [
    stoodAt("file:one", "a"),
    stoodAt("file:twin", "a"),
    stoodAt("file:later", "b"),
    stoodAt("file:other", "c"),
  ];
  // What was kept is made again at once.
  watched.begin([one, twin, later, other], new Set(), ([first]) =>
    finish(first as Stood),
  );
  watched.want(["file:one", "file:nobody"]);
  for (const stood of [one, later, other]) finish(stood);
  expect(told.map(({ stands }) => stands.map(({ id }) => id))).toEqual([
    ["file:one", "file:twin"],
  ]);
  watched.want(["file:one", "file:twin", "file:later"]);
  expect(told).toHaveLength(2);
  const [thing, library] = recordsIn(told[1]?.file as Uint8Array);
  const { marks, heads } = packLibrary(
    new Map(
      (look.placements?.parts ?? []).map((id) => [id, parts.all.get(id) ?? []]),
    ),
  );
  const ids = look.placements?.parts;
  expect(library).toEqual({ type: "parts", ids, marks, heads });
  expect(thing).toMatchObject({ type: "thing", look: { shapes: look.shapes } });
});

it("a home comes with its yards, whichever is finished first", () => {
  const told: FinishedThing[] = [];
  const watched = new Watched((thing) => told.push(thing));
  const { look, parts } = shrubOf();
  const partsOf = (names: readonly string[]): readonly NewPart[] =>
    names.map((id) => [id, Float32Array.from(parts.all.get(id) ?? [])]);
  const makeAll = (): void => {
    watched.finishYard("file:one", yardOf("file:one", look), partsOf);
    watched.finish("shrub|minor|thriving|a", recordOf(look), partsOf);
    expect(told).toEqual([]);
    // Nothing is drawn of this one.
    watched.finishYard("file:bare", undefined, partsOf);
  };
  const places = ["file:one", "file:bare"].map((id) => stoodAt(id, "a"));
  watched.begin(places, new Set(["file:one", "file:bare"]), makeAll);
  makeAll();
  watched.want(["file:one"]);
  expect(told).toHaveLength(1);
  const [thing, yard, library, ...rest] = recordsIn(
    told[0]?.file as Uint8Array,
  );
  expect(rest).toEqual([]);
  expect(yard).toMatchObject({ type: "yard", id: "file:one" });
  expect(library).toMatchObject({ type: "parts" });
  // Both name the same parts by the same numbers.
  const { look: own } = yard as { readonly look: Look };
  expect(thing).toMatchObject({ look: { placements: own.placements } });
});
