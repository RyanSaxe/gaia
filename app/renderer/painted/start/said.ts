// What the start room has to say once a choice led nowhere: which words stand on the
// slate, and what one can do about it.

import type { StartOffer } from "../../../world-service/protocol.ts";
import { REFUSALS, UNBUILT, nameOf } from "../../start/choice.ts";

/** What stands on the slate. */
export type Said =
  /** Here one writes an address. `why` says why the last one led nowhere. */
  | { readonly is: "address"; readonly address: string; readonly why?: string }
  /** `root` is that of a painting which one may take off the wall. */
  | {
      readonly is: "sentence";
      readonly about: string;
      readonly why: string;
      readonly root?: string;
    };

const GONE = "This folder is no longer on this computer.";

/** The last part of a path. */
const lastOf = (path: string): string =>
  path.split(/[/\\]/).findLast(Boolean) ?? path;

/** What an offer has to say, if anything. An address that led nowhere stands there again, to be changed. */
export function saidOf({
  recent,
  refused,
  gone,
  failed,
}: StartOffer): Said | undefined {
  if (refused) {
    const { address, why } = refused;
    return { is: "address", address, why: REFUSALS[why] };
  }
  if (failed) {
    const { place, why } = failed;
    if ("address" in place) {
      return { is: "address", address: place.address, why: UNBUILT[why] };
    }
    const folder = nameOf(place);
    const known = recent.find(({ root }) => root === folder);
    const about = known?.name ?? lastOf(folder);
    return { is: "sentence", about, why: UNBUILT[why] };
  }
  const lost = recent.find(({ root }) => root === gone);
  if (lost === undefined) return undefined;
  const { name: about, root } = lost;
  return { is: "sentence", about, why: GONE, root };
}
