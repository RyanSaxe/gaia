// A start room of bare words, until the painted one is there: the worlds that were
// opened last, the example, a folder, or an address.

import type { StartOffer } from "../../../world-service/protocol.ts";
import {
  REFUSALS,
  UNBUILT,
  askFolder,
  nameOf,
  placeOf,
} from "../../start/choice.ts";
import type { StartAsks, StartFoyer } from "../before.ts";

const GONE = "The folder of this world isn't on this computer any more.";

const button = (says: string, press: () => void): HTMLButtonElement => {
  const made = document.createElement("button");
  made.textContent = says;
  made.addEventListener("click", press);
  return made;
};
const words = (says: string): HTMLParagraphElement => {
  const made = document.createElement("p");
  made.textContent = says;
  return made;
};

export class PlainStart implements StartFoyer {
  readonly #asks: StartAsks;
  readonly #room = document.createElement("main");
  readonly #offer = document.createElement("div");
  readonly #line = words("");

  constructor(into: HTMLElement, asks: StartAsks) {
    this.#asks = asks;
    this.#room.style.cssText =
      "position:absolute;z-index:1;inset:0;padding:3rem;overflow:auto;background:#e9e2cf;color:#3b3527";
    this.#room.append(this.#offer, this.#line);
    into.append(this.#room);
  }

  show({ recent, refused, gone, failed }: StartOffer): void {
    const { choose, forget } = this.#asks;
    const field = document.createElement("input");
    field.placeholder = "github.com/someone/something";
    field.value = refused?.address ?? "";
    const go = (): void => choose({ address: field.value });
    field.addEventListener("keydown", ({ key }) => {
      if (key === "Enter") go();
    });
    const folder = async (): Promise<void> => {
      const chosen = await askFolder();
      if (chosen !== null) choose({ folder: chosen });
    };
    this.#offer.replaceChildren(
      ...recent.map((world) => {
        const own = document.createElement("div");
        own.append(button(world.name, () => choose(placeOf(world))));
        if (world.root !== gone) return own;
        const takeDown = (): void => {
          forget(world.root);
          own.remove();
        };
        own.append(words(GONE), button("Take it off", takeDown));
        return own;
      }),
      button("Open the example", () => choose({ example: true })),
      button("Open a folder", () => void folder()),
      field,
      button("Open", go),
      ...(refused ? [words(REFUSALS[refused.why])] : []),
      ...(failed
        ? [words(`${nameOf(failed.place)}: ${UNBUILT[failed.why]}`)]
        : []),
    );
  }

  say(line = ""): void {
    this.#line.textContent = line;
  }

  leave(): void {
    this.#room.remove();
  }
}
