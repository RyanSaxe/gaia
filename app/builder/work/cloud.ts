import {
  type Body,
  type StoredBody,
  bodiesOf,
  brushes,
  storeBody,
} from "@gaia/sky";

/** Paints one cloud body of a sky. */
export interface CloudOrder {
  readonly type: "cloud";
  readonly sky: number;
  readonly body: string;
}

let of: ReturnType<typeof brushes> | undefined;
const skies = new Map<number, ReadonlyMap<string, Body>>();

export function makeCloud({ sky, body: key }: CloudOrder): StoredBody {
  let bodies = skies.get(sky);
  if (bodies === undefined) {
    bodies = new Map(bodiesOf(sky).map((body) => [body.key, body]));
    skies.set(sky, bodies);
  }
  const body = bodies.get(key);
  if (body === undefined) {
    throw new Error(`The sky ${sky} has no cloud ${key}.`);
  }
  return storeBody(body, (of ??= brushes()));
}
