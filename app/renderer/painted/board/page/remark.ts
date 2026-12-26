// What a part of the file was judged, written on the board beside its first line
// for as long as somebody points at it.

import { AMBER, wiped } from "../chalk.ts";
import { POOR, type Part, of100 } from "../code/judged.ts";
import { add, density, place } from "../sheet.ts";
import { INK, write } from "../words.ts";
import type { Sizes } from "./sizes.ts";
import type { PageText } from "./text.ts";
import type { Travel } from "./travel.ts";

const NAME = "#c5c9b8";
/** Pixels between the code and what is written beside it. */
const AIR = 18;

interface Say {
  readonly name: string;
  readonly how: string;
  readonly color: string;
}
/** What there is to say of a part. Only what was judged is told. */
function saysOf({ quality, importance, low }: Part): Say[] {
  const says: Say[] = [];
  if (quality !== null) {
    const color = quality < POOR ? AMBER : INK;
    says.push({ name: "quality", how: `${of100(quality)}`, color });
  }
  if (importance !== null) {
    says.push({ name: "importance", how: `${of100(importance)}`, color: INK });
  }
  if (says.length === 0) {
    says.push({ name: "not judged", how: "", color: INK });
  }
  // Coupling is the one quality of which one wants little.
  const lacks = low.map((name) => ({
    name,
    how: name === "coupling" ? "high" : "low",
    color: AMBER,
  }));
  return [...says, ...lacks];
}

/** A few words that stand together. */
interface Phrase {
  readonly element: HTMLElement;
  readonly width: number;
}
type Line = readonly Phrase[];
/** One way to divide everything into lines. */
type Way = readonly Line[];

export class Remark {
  readonly part: Part;
  readonly #element: HTMLElement;
  readonly #sizes: Sizes;
  readonly #text: PageText;
  readonly #travel: Travel;
  /** The right end of the room for writing. */
  readonly #room: number;
  /** The height of an x. */
  readonly #size: number;
  readonly #gap: number;

  constructor(
    part: Part,
    {
      roll,
      sizes,
      text,
      travel,
      room,
    }: {
      readonly roll: HTMLElement;
      readonly sizes: Sizes;
      readonly text: PageText;
      readonly travel: Travel;
      readonly room: number;
    },
  ) {
    this.part = part;
    this.#sizes = sizes;
    this.#text = text;
    this.#travel = travel;
    this.#room = room;
    this.#size = sizes.isNarrow ? 7.4 : 9 * Math.sqrt(sizes.scale);
    this.#gap = this.#size * 2.3;
    this.#element = add(roll, "div", "said");
    const says = saysOf(part);
    const label = says.map(({ name, how }) => `${name} ${how}`.trim());
    this.#element.setAttribute("aria-label", label.join(", "));
    const scores = says.length - part.low.length;
    // Each is written once out of sight, so that one knows how much room it takes.
    const phrases = says.map((say, i) => this.#phrase(say, i));
    this.#stand(phrases.slice(0, scores), phrases.slice(scores));
  }

  /** Wipes it away. */
  end(): void {
    this.#element.removeAttribute("aria-label");
    const going = this.#element.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 120,
      easing: "ease-out",
      fill: "forwards",
    });
    going.addEventListener("finish", () => this.#element.remove());
  }

  #phrase({ name, how, color }: Say, i: number): Phrase {
    const element = add(this.#element, "div", "said");
    const size = this.#size;
    const at = { size, y: 0 };
    const first = write(element, name, {
      ...at,
      x: 0,
      color: NAME,
      seed: 3 + i,
    });
    if (how === "") return { element, width: first.width };
    const x = first.width + size * 0.95;
    const second = write(element, how, { ...at, x, color, seed: 8 + i });
    return { element, width: x + second.width };
  }

  /** Finds a place: beside the code, as near to the first line as there is room, or else one that is wiped for it. */
  #stand(scores: Line, lacks: Line): void {
    const alone = (line: Line): Way => line.map((phrase) => [phrase]);
    const isFilled = (way: Way): boolean => way.every((l) => l.length > 0);
    const together = [[[...scores, ...lacks]], [scores, lacks]];
    const apart = [[scores, ...alone(lacks)], alone([...scores, ...lacks])];
    const first = this.#text.rows.first(this.part.line - 1);
    for (const ways of [together, apart]) {
      for (const row of [first, first + 1, first - 1, first + 2, first + 3]) {
        const way = ways.filter(isFilled).find((w) => this.#fits(w, row));
        if (way !== undefined) {
          this.#standBeside(way, row);
          return;
        }
      }
    }
    const widest = this.#room - this.#sizes.code - 8;
    const all = [...together, ...apart].filter(isFilled);
    this.#standInstead(
      all.find((way) => this.#widthOf(way) <= widest) ?? (all.at(-1) as Way),
    );
  }

  #lineWidth(line: Line): number {
    const gaps = this.#gap * (line.length - 1);
    return line.reduce((sum, { width }) => sum + width, gaps);
  }
  #widthOf(way: Way): number {
    return Math.max(...way.map((line) => this.#lineWidth(line)));
  }
  #fits(way: Way, from: number): boolean {
    const { rows } = this.#text;
    const end = rows.first(this.part.end);
    return way.every((line, i) => {
      const row = from + i;
      // Below the part a row has to be free, or the words would belong to what stands there.
      const isIts = row < end || this.#text.reach(row) <= this.#sizes.code;
      const right = this.#text.reach(row) + AIR + this.#lineWidth(line);
      return this.#travel.isInSight(row) && isIts && right <= this.#room;
    });
  }

  #standBeside(way: Way, from: number): void {
    const after = way.map((_, i) => this.#text.reach(from + i) + AIR);
    const common = Math.max(...after);
    const isAligned = common + this.#widthOf(way) <= this.#room;
    way.forEach((line, i) => {
      const x = isAligned ? common : (after[i] as number);
      const y = (from + i + 0.5) * this.#sizes.lead + this.#size * 0.5;
      this.#write(line, x, y, i);
    });
  }
  /** Wipes a place for it, above the first line if one sees it there. */
  #standInstead(way: Way): void {
    const { lead, code } = this.#sizes;
    const { rows } = this.#text;
    const { line } = this.part;
    const first = rows.first(line - 1);
    const height = Math.max(1.55, way.length * 1.12 + 0.35) * lead;
    const isAbove = this.#travel.isInSight(first - Math.ceil(height / lead));
    const top = isAbove
      ? first * lead - height - 3
      : rows.first(line) * lead + 3;
    const x = code + 6;
    const clear = wiped(this.#widthOf(way) + 14, height, line, density());
    this.#element.prepend(clear.element);
    place(clear.element, { left: x - 7 - clear.x, top: top - clear.y });
    clear.element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 110 });
    way.forEach((words, i) => {
      const off = (i - (way.length - 1) / 2) * lead * 1.12;
      const y = top + height * 0.5 + off + this.#size * 0.5;
      this.#write(words, x, y, i + 1);
    });
  }

  /** Lets the words appear one after the other, as a hand writes them. */
  #write(line: Line, from: number, y: number, nth: number): void {
    let x = from;
    for (const [i, { element, width }] of line.entries()) {
      element.style.transform = `translate(${x}px,${y}px)`;
      element.animate(
        [
          { clipPath: "inset(-40px 100% -40px -8px)" },
          { clipPath: "inset(-40px -8px -40px -8px)" },
        ],
        { duration: 150, delay: (nth + i) * 45, fill: "backwards" },
      );
      x += width + this.#gap;
    }
  }
}
