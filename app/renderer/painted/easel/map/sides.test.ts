import { expect, it } from "vitest";
import { Sides } from "./sides.ts";

const SEEN = { yaw: 1.5, pitch: -0.52 };

/** What a project keeps from one visit to the next. */
class Project {
  readonly kept: Record<string, string> = {};
  readonly written: string[] = [];
  visit(): Sides {
    return new Sides({
      kept: { ...this.kept },
      keep: (name, bytes): void => {
        const text = new TextDecoder().decode(bytes);
        this.kept[name] = `data:,${encodeURIComponent(text)}`;
        this.written.push(name);
      },
    });
  }
}

it("knows in the next visit from where the last map of each form was painted", async () => {
  const project = new Project();
  const first = project.visit();
  expect(await first.of("wide")).toBeUndefined();
  await first.learn("wide", SEEN);
  expect(await first.of("wide")).toEqual(SEEN);
  const next = project.visit();
  expect(await next.of("wide")).toEqual(SEEN);
  expect(await next.of("tall")).toBeUndefined();
});

it("writes a side down only when it is another one", async () => {
  const project = new Project();
  const sides = project.visit();
  await sides.learn("tall", SEEN);
  await sides.learn("tall", { ...SEEN });
  await project.visit().learn("tall", SEEN);
  expect(project.written).toEqual(["sidetall"]);
});

it("goes on without a side that can't be read", async () => {
  const project = new Project();
  project.kept["sidewide"] = "data:,{";
  expect(await project.visit().of("wide")).toBeUndefined();
});
