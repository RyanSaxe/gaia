// The painter's room as the first page: the worlds that were opened last hang on the
// wall as their finished maps, a bare canvas on the shelf waits for a folder, and on a
// small slate one writes an address. Whoever chooses goes up to it, and there the
// painter's own room takes over.

import type {
  StartChoice,
  StartOffer,
} from "../../../world-service/protocol.ts";
import { clamp, lerp } from "@gaia/numbers";
import exampleTall from "../../../example/map-tall.webp";
import exampleWide from "../../../example/map-wide.webp";
import { EXAMPLE_NAME } from "../../../example/named.ts";
import { askFolder, placeOf } from "../../start/choice.ts";
import { formFor, hangingIn } from "../arrive/room/form.ts";
import { lightAt } from "../arrive/room/hours.ts";
import { wallIn } from "../arrive/room/room.ts";
import type { Lying, StartAsks, StartFoyer } from "../before.ts";
import { AMBER } from "../board/chalk.ts";
import { inked } from "../board/words.ts";
import { type PaintSlate, bringSlate } from "../board/slate.ts";
import { add, contextOf, density, place } from "../board/sheet.ts";
import { Drawing, type Hung, type Lights, type Look } from "./drawing.ts";
import {
  ON_CANVAS,
  colorOnWall,
  markUnder,
  nameFor,
  slateFor,
} from "./lettering.ts";
import {
  type Shine,
  type SurfaceName,
  darkAt,
  lightOn,
  lightThere,
} from "../arrive/room/light.ts";
import {
  type Lamps,
  type Pictures,
  bringLamps,
  bringPictures,
} from "./pictures.ts";
import { type Said, saidOf } from "./said.ts";
import { SlateSheet } from "./slate.ts";
import {
  type Box,
  type View,
  before,
  between,
  boxAt,
  fitted,
  openingOf,
} from "./sights.ts";
import {
  type Framed,
  MOST,
  type MapForm,
  type Wall,
  nameUnder,
  wallFor,
} from "./walls.ts";

type RecentWorld = StartOffer["recent"][number];

/** A world that hangs on the wall. */
interface Painting {
  readonly name: string;
  readonly choice: StartChoice;
  readonly picture?: ImageBitmap;
  /** What takes it off the wall. The example can't be taken off. */
  readonly root?: string;
  /** The address of the full map. */
  readonly map?: string;
}

export interface StartRoomOrder {
  readonly into: HTMLElement;
  readonly asks: StartAsks;
  /** The time of day, 0 to 24. */
  readonly hour: number;
  readonly isCalm: () => boolean;
}

/** Milliseconds of going up to something, and in which one room goes over into the other. */
const GOING = 900;
const NEARER = 700;
const SOFTLY = 260;
/** What one sees of the slate from close by, as shares of its width. */
const CLOSE = { width: 1.24, height: 1.125, up: 0.13 } as const;

const smoothly = (t: number): number => t * t * (3 - 2 * t);
/** On the way from one look to another. The slate from close by comes late and goes early, and so that nobody reads words that move the other way round. */
function lookBetween(from: Look, to: Look, share: number): Look {
  const near = to.near > from.near ? (share - 0.45) / 0.5 : share / 0.55;
  const words = to.words < from.words ? share * 2.5 : (share - 0.6) / 0.4;
  return {
    view: between(from.view, to.view, smoothly(share)),
    near: lerp(from.near, to.near, smoothly(clamp(near))),
    words: lerp(from.words, to.words, clamp(words)),
  };
}
const nextFrame = (): Promise<number> =>
  new Promise((resolve) => requestAnimationFrame(resolve));

async function bitmapAt(url: string): Promise<ImageBitmap> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url} answered with ${answer.status}.`);
  return createImageBitmap(await answer.blob());
}
const formOf = ({ picture }: Painting): MapForm =>
  picture !== undefined && picture.height > picture.width ? "tall" : "wide";

interface Brought {
  readonly pictures: Pictures;
  readonly lamps: Lamps;
  readonly slate: PaintSlate;
}
async function broughtAll(): Promise<Brought> {
  const [pictures, lamps, slate] = await Promise.all([
    bringPictures(),
    bringLamps(),
    bringSlate(),
  ]);
  return { pictures, lamps, slate };
}

/** What hangs there for whoever comes the first time. */
async function exampleFor(form: MapForm): Promise<Painting> {
  const picture = await bitmapAt(form === "wide" ? exampleWide : exampleTall);
  return { name: EXAMPLE_NAME, choice: { example: true }, picture };
}
/** Hangs up a world, with its painting if there is one. */
async function hungOf(world: RecentWorld): Promise<Painting> {
  const { name, root, picture, map } = world;
  const bitmap = picture && (await bitmapAt(picture).catch(() => undefined));
  return {
    name,
    root,
    choice: placeOf(world),
    ...(bitmap && { picture: bitmap }),
    ...(map !== undefined && { map }),
  };
}

const outerOf = ({ x, y, width, height, frame }: Framed): Box => ({
  x: x - width / 2 - frame,
  y,
  width: width + 2 * frame,
  height: height + 2 * frame,
});
const lay = (element: HTMLElement, { x, y, width, height }: Box): void =>
  place(element, { left: x, top: y, width, height });

interface LightPicture extends Shine {
  readonly picture: HTMLCanvasElement;
}

/** Something one can choose on the wall. The keyboard marks it with a stroke under its words, whose middle lies at `x`. */
interface Choice {
  readonly label: string;
  readonly choose: () => void;
  readonly mark: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly color: string;
  };
}

/** What somebody stands before. */
type At = "wall" | "slate";

export class StartRoom implements StartFoyer {
  readonly #order: StartRoomOrder;
  readonly #room = document.createElement("main");
  readonly #layer: HTMLCanvasElement;
  readonly #choices: HTMLElement;
  readonly #line: HTMLElement;
  readonly #sheet: SlateSheet;
  readonly #sized: ResizeObserver;
  readonly #brought = broughtAll();
  #paintings: readonly Painting[] = [];
  #offer: StartOffer | undefined;
  #wall: Wall | undefined;
  /** The color of what stands below a painting. */
  #colorOf: (own: Framed) => string = () => "";
  #drawing: Drawing | undefined;
  #at: At = "wall";
  /** What somebody has chosen and goes up to. */
  #chosen: Framed | undefined;
  /** Counts the ways that were begun. Only the last one goes on. */
  #ways = 0;
  #look: Look = { view: { x: 0, y: 1.4, scale: 300 }, near: 0, words: 1 };

  constructor(order: StartRoomOrder) {
    this.#order = order;
    this.#room.className = "start-room";
    this.#room.setAttribute("aria-label", "Your worlds");
    this.#layer = add(this.#room, "canvas");
    this.#layer.setAttribute("aria-hidden", "true");
    this.#choices = add(this.#room, "div");
    this.#line = add(this.#room, "p", "line");
    this.#line.setAttribute("role", "status");
    this.#sheet = new SlateSheet({
      go: (address): void => this.#choose({ address }, "canvas"),
      takeDown: (root): void => {
        this.#takeDown(root);
        void this.#backToWall();
      },
      back: (): void => void this.#backToWall(),
    });
    this.#room.addEventListener("click", ({ target }) => {
      if (target === this.#layer && this.#at === "slate") {
        void this.#backToWall();
      }
    });
    const [red, green, blue] = wallIn(lightAt(order.hour)).map(Math.round);
    this.#room.style.background = `rgb(${red} ${green} ${blue})`;
    order.into.append(this.#room);
    this.#sized = new ResizeObserver(() => void this.#hangAnew());
    this.#sized.observe(this.#room);
  }

  show(offer: StartOffer): void {
    void this.#show(offer).catch((error: Error) => {
      console.error(`gaia: the start room is not there: ${error.message}`);
    });
  }
  say(line = ""): void {
    this.#line.textContent = line;
  }

  async leave(): Promise<void> {
    this.#sized.disconnect();
    this.#choices.remove();
    this.#sheet.element.remove();
    const { isCalm } = this.#order;
    const chosen = this.#chosen;
    if (chosen && !isCalm()) {
      const view = this.#before(chosen);
      await this.#goTo({ view, near: 0, words: 0 }, GOING);
    }
    this.#ways++;
    await this.#room.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: SOFTLY,
      fill: "forwards",
      easing: "ease-in-out",
    }).finished;
    this.#room.remove();
  }

  async #show(offer: StartOffer): Promise<void> {
    this.#offer = offer;
    const last = offer.recent.slice(0, MOST);
    const paintings = await Promise.all(last.map(hungOf));
    if (offer !== this.#offer) return;
    await this.#hang(paintings);
    // Another offer may have come meanwhile.
    if (offer !== this.#offer) return;
    const said = saidOf(offer);
    if (said) await this.#goToSlate(said);
  }

  /** A wall without a world shows the example. */
  async #hang(paintings: readonly Painting[]): Promise<void> {
    this.#paintings = paintings;
    if (paintings.length === 0) {
      const { clientWidth: width, clientHeight: height } = this.#room;
      const isWide = formFor({ width, height }) === "wide";
      const example = await exampleFor(isWide ? "wide" : "tall");
      if (paintings !== this.#paintings) return;
      this.#paintings = [example];
    }
    await this.#hangAnew();
  }
  /** Hangs what there is now, each in its place. */
  async #hangAnew(): Promise<void> {
    const { pictures, lamps, slate } = await this.#brought;
    const { clientWidth: width, clientHeight: height } = this.#room;
    if (this.#paintings.length === 0 || width === 0 || height === 0) return;
    const wall = wallFor({ width, height }, this.#paintings.map(formOf));
    this.#wall = wall;
    const rest = fitted(wall.sight, { width, height });
    const { hour } = this.#order;
    const window = lamps.windows[wall.daylight];
    const { width: wide, height: high } = window;
    const shines = { window, lantern: lamps.lantern.light };
    const lightFor = (name: SurfaceName): LightPicture => {
      const made = document.createElement("canvas");
      [made.width, made.height] = [wide, high];
      const data = lightOn(name, shines, { hour, lantern: wall.lantern });
      contextOf(made).putImageData(new ImageData(data, wide, high), 0, 0);
      return { picture: made, width: wide, height: high, data };
    };
    const onWall = lightFor("wall");
    const colorOf = (own: Framed): string => {
      const { line: y } = nameUnder(own);
      return colorOnWall(lightThere(onWall, { x: own.x, y }));
    };
    this.#colorOf = colorOf;
    const lights: Lights = {
      wall: onWall.picture,
      picture: lightFor("picture").picture,
      near: lightFor("lit").picture,
      lantern: lamps.lantern,
      dark: darkAt(hour),
    };
    const fine = rest.scale * density();
    const hung = this.#paintings.map(({ name, picture }, i): Hung => {
      const own = wall.paintings[i] as Framed;
      return {
        picture: picture ?? pictures.primed,
        name: nameFor(name, own, { fine, color: colorOf(own), seed: 3 + i }),
      };
    });
    const opening = openingOf(wall.canvas);
    const canvas = inked("Open a folder", {
      size: 0.085 * opening.height * fine,
      color: ON_CANVAS,
      seed: 5,
    });
    const scene = {
      wall,
      pictures,
      lights,
      hung,
      canvas,
      slate: slateFor(slate, wall.slate, fine),
    };
    this.#drawing = new Drawing(contextOf(this.#layer), scene);
    const isAtWall = this.#at === "wall";
    this.#look = isAtWall
      ? { view: rest, near: 0, words: 1 }
      : { view: this.#closeTo(wall), near: 1, words: 0 };
    this.#draw();
    this.#layChoices(wall);
    if (!isAtWall) this.#sheet.lie(this.#slateBox(wall));
  }

  #draw(): void {
    const { clientWidth: width, clientHeight: height } = this.#room;
    const dense = Math.min(2, density());
    const [wide, high] = [
      Math.round(width * dense),
      Math.round(height * dense),
    ];
    if (this.#layer.width !== wide || this.#layer.height !== high) {
      [this.#layer.width, this.#layer.height] = [wide, high];
    }
    const g = contextOf(this.#layer);
    g.setTransform(dense, 0, 0, dense, 0, 0);
    this.#drawing?.draw({ width, height }, this.#look);
  }

  /** Lays a real button of the page over everything one can choose. */
  #layChoices(wall: Wall): void {
    const rows = this.#paintings.map((painting, i) =>
      this.#rowFor(painting, wall.paintings[i] as Framed, i),
    );
    const { canvas, slate } = wall;
    const opening = openingOf(canvas);
    const folder = this.#choice(outerOf(canvas), {
      label: "Open a folder",
      choose: () => void this.#chooseFolder(),
      mark: {
        x: canvas.x,
        y: opening.y + 0.36 * opening.height,
        width: 0.5 * opening.width,
        color: ON_CANVAS,
      },
    });
    const address = this.#choice(outerOf(slate), {
      label: "Write an address on GitHub",
      choose: () =>
        void this.#goToSlate({ is: "address", address: "github.com/" }),
      mark: {
        x: slate.x,
        y: slate.y + slate.frame + 0.28 * slate.height,
        width: 0.8 * slate.width,
        color: AMBER,
      },
    });
    this.#choices.replaceChildren(...rows, folder, address);
    this.#choices.hidden = this.#at !== "wall";
  }
  #boxOf(part: Box): Box {
    const { clientWidth: width, clientHeight: height } = this.#room;
    return boxAt(this.#look.view, { width, height }, part);
  }
  #choice(part: Box, { label, choose, mark }: Choice): HTMLButtonElement {
    const button = document.createElement("button");
    button.className = "choice";
    button.setAttribute("aria-label", label);
    const box = this.#boxOf(part);
    lay(button, box);
    const line = this.#boxOf({ ...mark, height: 0 });
    const stroke = markUnder(line.width, mark.color);
    stroke.classList.add("mark");
    place(stroke, {
      left: line.x - line.width / 2 - box.x,
      top: line.y - box.y,
    });
    button.append(stroke);
    button.addEventListener("click", choose);
    return button;
  }
  #rowFor(
    { name, choice, root }: Painting,
    own: Framed,
    i: number,
  ): HTMLElement {
    const row = document.createElement("div");
    row.className = "painting";
    const { size, line } = nameUnder(own);
    const outer = outerOf(own);
    const below = line - size;
    const part = { ...outer, y: below, height: outer.y + outer.height - below };
    const open = this.#choice(part, {
      label: `Open ${name}`,
      choose: () => this.#choose(choice, i),
      mark: {
        x: own.x,
        y: line - 0.5 * size,
        width: Math.min(own.width, name.length * size),
        color: this.#colorOf(own),
      },
    });
    row.append(open);
    if (root !== undefined) row.append(this.#downFor(name, root, own, i));
    return row;
  }
  /** What takes a painting off the wall: words below its name, for whoever is at the painting. */
  #downFor(
    name: string,
    root: string,
    own: Framed,
    i: number,
  ): HTMLButtonElement {
    const down = document.createElement("button");
    down.className = "down";
    down.setAttribute("aria-label", `Remove ${name}`);
    const { size, line } = nameUnder(own);
    const dense = density();
    const words = inked("Remove", {
      size: 0.62 * size * this.#look.view.scale * dense,
      color: this.#colorOf(own),
      seed: 8 + i,
    });
    const [width, height] = [words.width / dense, (2.6 * words.size) / dense];
    const middle = { x: own.x, y: line - 2 * size, width: 0, height: 0 };
    const { x, y } = this.#boxOf(middle);
    lay(down, { x: x - width / 2, y: y - 0.7 * height, width, height });
    down.append(words.canvas);
    place(words.canvas, {
      left: -words.x / dense,
      top: 0.7 * height - words.y / dense,
      width: words.canvas.width / dense,
    });
    down.addEventListener("click", () => this.#takeDown(root));
    return down;
  }

  async #chooseFolder(): Promise<void> {
    const folder = await askFolder();
    if (folder !== null) this.#choose({ folder }, "canvas");
  }
  #choose(choice: StartChoice, at: number | "canvas"): void {
    const wall = this.#wall;
    if (wall === undefined) return;
    this.#chosen = at === "canvas" ? wall.canvas : wall.paintings[at];
    const painting = at === "canvas" ? undefined : this.#paintings[at];
    this.#order.asks.choose(choice, painting && this.#lying(painting));
  }
  /** The painting for the painter's room, if it has the form of the canvas there. An upright one never has. */
  #lying(painting: Painting): Lying | undefined {
    const { picture, map } = painting;
    const { clientWidth: width, clientHeight: height } = this.#room;
    const isWide = formFor({ width, height }) === "wide";
    if (picture === undefined || !isWide || formOf(painting) !== "wide") {
      return undefined;
    }
    return {
      first: picture,
      ...(map !== undefined && { sharper: bitmapAt(map).catch(() => picture) }),
    };
  }
  #takeDown(root: string): void {
    this.#order.asks.forget(root);
    void this.#hangWithout(root);
  }
  /** The others take their new places while the old wall fades over them. */
  async #hangWithout(root: string): Promise<void> {
    const { width, height } = this.#layer;
    const old = document.createElement("canvas");
    [old.width, old.height] = [width, height];
    contextOf(old).drawImage(this.#layer, 0, 0);
    this.#layer.after(old);
    await this.#hang(this.#paintings.filter((own) => own.root !== root));
    await old.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: SOFTLY,
      easing: "ease-in-out",
    }).finished;
    old.remove();
  }

  /** Stands before something as before the canvas in the painter's room. */
  #before(own: Framed): View {
    const { clientWidth: width, clientHeight: height } = this.#room;
    const window = { width, height };
    const { canvas } = hangingIn(window, formFor(window), density());
    return before(own, canvas, window);
  }

  async #goToSlate(said: Said): Promise<void> {
    const wall = this.#wall;
    if (wall === undefined) return;
    this.#choices.hidden = true;
    this.#at = "slate";
    const view = this.#closeTo(wall);
    if (!(await this.#goTo({ view, near: 1, words: 0 }, NEARER))) return;
    this.#layer.after(this.#sheet.element);
    this.#sheet.lie(this.#slateBox(wall));
    this.#sheet.say(said);
    this.#sheet.focus();
  }
  /** Stands before the slate. */
  #closeTo({ slate: { x, y, width: wide } }: Wall): View {
    const { clientWidth: width, clientHeight: height } = this.#room;
    const sight = {
      x,
      y: y + wide * (CLOSE.height / 2 - CLOSE.up),
      width: wide * CLOSE.width,
      height: wide * CLOSE.height,
    };
    return fitted(sight, { width, height });
  }
  #slateBox({ slate }: Wall): Box {
    const { clientWidth: width, clientHeight: height } = this.#room;
    const part = {
      x: slate.x - slate.width / 2,
      y: slate.y + slate.frame + 0.006,
      width: slate.width,
      height: slate.height,
    };
    return boxAt(this.#look.view, { width, height }, part);
  }
  async #backToWall(): Promise<void> {
    const wall = this.#wall;
    if (wall === undefined || this.#at === "wall") return;
    this.#sheet.element.remove();
    this.#at = "wall";
    const { clientWidth: width, clientHeight: height } = this.#room;
    const view = fitted(wall.sight, { width, height });
    if (!(await this.#goTo({ view, near: 0, words: 1 }, NEARER))) return;
    this.#choices.hidden = false;
    this.#choices.querySelector("button")?.focus({ preventScroll: true });
  }

  /** Goes there, and says whether it came that far. */
  async #goTo(to: Look, lasts: number): Promise<boolean> {
    const way = ++this.#ways;
    const from = this.#look;
    const began = performance.now();
    let share = this.#order.isCalm() ? 1 : 0;
    for (;;) {
      this.#look = lookBetween(from, to, share);
      this.#draw();
      if (share >= 1) return true;
      const now = await nextFrame();
      if (way !== this.#ways) return false;
      share = clamp((now - began) / lasts);
    }
  }
}
