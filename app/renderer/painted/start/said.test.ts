import { describe, expect, it } from "vitest";
import type { StartChoice } from "../../../world-service/protocol.ts";
import { REFUSALS, UNBUILT } from "../../start/choice.ts";
import { type Said, saidOf } from "./said.ts";

const recent = [
  { root: "/code/harbor", name: "harbor", at: 2 },
  { root: "/data/gin", name: "gin", github: "gin-gonic/gin", at: 1 },
];

const failedAt = (place: StartChoice): Said | undefined =>
  saidOf({ recent, failed: { place, why: "empty" } });

describe("what the start room says", () => {
  it("is nothing as long as nothing went wrong", () => {
    expect(saidOf({ recent })).toBeUndefined();
  });

  it("is why an address led nowhere, with the address to be changed", () => {
    const address = "github.com/gin-gonic/jin";
    const refused = { address, why: "missing" } as const;
    const why = REFUSALS.missing;
    expect(saidOf({ recent, refused })).toEqual({
      is: "address",
      address,
      why,
    });
  });

  it("is why no world came of a painting, of a new folder and of an address", () => {
    const why = UNBUILT.empty;
    const about = (name: string): Said => ({
      is: "sentence",
      about: name,
      why,
    });
    expect(failedAt({ folder: "/code/harbor" })).toEqual(about("harbor"));
    expect(failedAt({ folder: "/some/where/else/" })).toEqual(about("else"));
    const address = "github.com/gin-gonic/gin";
    expect(failedAt({ address })).toEqual({ is: "address", address, why });
  });

  it("offers to take down a painting whose folder is gone", () => {
    expect(saidOf({ recent, gone: "/code/harbor" })).toMatchObject({
      about: "harbor",
      root: "/code/harbor",
    });
  });
});
