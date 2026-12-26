// The sides from which somebody knows the maps of a project. They outlive its worlds, so
// that places stay where one looks for them after a commit, and in a later visit.

import type { MapForm } from "../furniture.ts";
import { type Side, isSameSide } from "./viewpoint.ts";

const nameOf = (form: MapForm): string => `side${form}`;

export interface SidesOptions {
  /** The addresses of what was kept before, by its names. */
  readonly kept: Readonly<Record<string, string>>;
  readonly keep: (name: string, bytes: Uint8Array) => void;
}

/** A map and that for an upright window have a side each. */
export class Sides {
  readonly #options: SidesOptions;
  readonly #known = new Map<MapForm, Promise<Side | undefined>>();

  constructor(options: SidesOptions) {
    this.#options = options;
  }

  /** From where the last map of a form was painted, if there was one. */
  of(form: MapForm): Promise<Side | undefined> {
    const known = this.#known.get(form) ?? this.#read(form);
    this.#known.set(form, known);
    return known;
  }

  /** The map of a form shows the land from there now. */
  async learn(form: MapForm, { yaw, pitch }: Side): Promise<void> {
    const last = await this.of(form);
    const side: Side = { yaw, pitch };
    if (last !== undefined && isSameSide(last, side)) return;
    this.#known.set(form, Promise.resolve(side));
    const bytes = new TextEncoder().encode(JSON.stringify(side));
    this.#options.keep(nameOf(form), bytes);
  }

  async #read(form: MapForm): Promise<Side | undefined> {
    const address = this.#options.kept[nameOf(form)];
    if (address === undefined) return undefined;
    try {
      const answer = await fetch(address);
      return (await answer.json()) as Side;
    } catch (error) {
      console.warn(
        `gaia: the side of a map can't be read: ${(error as Error).message}`,
      );
      return undefined;
    }
  }
}
