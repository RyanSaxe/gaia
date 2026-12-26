// What a thing of the world is called: the same on its sign, on the map, on a board
// and wherever one goes back to it.

import { unscoped, villageNames } from "@gaia/land";

export type NameOf = (id: string) => string;

/** A village goes by the name on its sign, anything else by its own, and a definition by its file. */
export function namesIn({
  regions,
  placed,
}: {
  readonly regions: Parameters<typeof villageNames>[0];
  readonly placed: readonly {
    readonly entity: { readonly id: string; readonly name: string };
  }[];
}): NameOf {
  const villages = villageNames(regions);
  const own = new Map(
    placed.map(({ entity }) => [entity.id, unscoped(entity.name)]),
  );
  return (id) => {
    const thing = id.startsWith("def:")
      ? `file:${id.slice(4).split("#", 1)[0]}`
      : id;
    return (
      villages.get(thing) ??
      own.get(thing) ??
      thing.slice(Math.max(thing.lastIndexOf("/"), thing.indexOf(":")) + 1)
    );
  };
}

/** What stands beside a name, so that one knows the whole path: the folders above it, or all of the path where it doesn't end with the name. */
export function besideName(path: string, name: string): string {
  const whole = path.replace(/\/$/, "");
  if (whole === name) return "";
  return whole.endsWith(`/${name}`) ? whole.slice(0, -name.length - 1) : whole;
}

/** The ID of what lies at a path. */
export function idAt(path: string): string {
  if (!path.endsWith("/")) return `file:${path}`;
  return `dir:${path.slice(0, -1)}`;
}

/** A path as what stands beside a name and the end that is as long as the name. */
export function besideCut(
  path: string,
  name: string,
): [beside: string, end: string] {
  const at = Math.max(0, path.length - name.length);
  return [path.slice(0, Math.max(0, at - 1)), path.slice(at)];
}
