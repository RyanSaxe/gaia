// The painter at work, on a thread of his own, so that his brush goes on while the
// page unpacks a world. He looks at a small picture, thinks out some strokes ahead
// and lays them at the pace of `tempo.ts`.

import { drawsFrom } from "@gaia/numbers";
import type { Grid } from "../hand/raster.ts";
import { plan } from "../hand/plan.ts";
import type { Color, Step } from "../hand/stroke.ts";
import type { Seen } from "../seen.ts";
import { Notes } from "./notes.ts";
import { Rhythm } from "./rhythm.ts";
import type { Glow } from "../room/form.ts";
import { type Onto, Sheet, type Size } from "./sheet.ts";
import { type Going, Tempo } from "./tempo.ts";
import { WaitCourse } from "../wait/course.ts";
import type { Posed } from "../wait/portrait.ts";
import type { ReadyMap } from "../wait/ready.ts";
import { Turns } from "../wait/turns.ts";

interface AnyOrder {
  /** The size of the canvas in the pixels that strokes are given in. */
  readonly canvas: Grid;
  readonly onto: Onto;
  /** The light of the room he stands in. The picture itself has its own light already. */
  readonly tint: Color;
  readonly glow?: Glow;
}
/** A place as one will see it. The canvas has some pixels for each of its spots. */
export interface PlaceOrder extends AnyOrder {
  readonly is: "place";
  readonly seen: Seen;
  /** Whether to pace as a full balanced study rather than stopping at the brief load beat. Defaults to `onto !== "linen"`. */
  readonly isStudy?: boolean;
}
/** The map of a world that is just being built. What is known of it comes later. */
export interface MapOrder extends AnyOrder {
  readonly is: "map";
}
export type PaintOrder = PlaceOrder | MapOrder;
/** What he is told while he paints. */
export type Told = Partial<Omit<Going, "since" | "loadEnd">>;

export type ToPainter =
  | { readonly type: "canvas"; readonly canvas: OffscreenCanvas }
  | { readonly type: "size"; readonly size: Size }
  /** Begins a picture. It takes the place of the one before. */
  | { readonly type: "paint"; readonly id: number; readonly order: PaintOrder }
  /** The land whose map he paints. */
  | {
      readonly type: "map";
      readonly id: number;
      readonly map: ReadyMap;
      /** The large things of which pictures will come. */
      readonly awaited: readonly string[];
    }
  /** How a large thing of the map really looks, or that nobody can say. */
  | {
      readonly type: "portrait";
      readonly id: number;
      readonly thing: string;
      readonly portrait?: Posed;
    }
  | { readonly type: "told"; readonly told: Told }
  /** Puts the canvas away. */
  | { readonly type: "rest" };
type ForPicture = Extract<ToPainter, { type: "map" | "portrait" }>;
export type FromPainter =
  /** The first strokes lie on the canvas. */
  | { readonly type: "begun"; readonly id: number }
  /** The place is ready, and the stroke in hand is finished. */
  | { readonly type: "dry"; readonly id: number }
  | { readonly type: "failed"; readonly reason: string };

export interface Port {
  postMessage(message: FromPainter): void;
  addEventListener(
    type: "message",
    listener: (event: { readonly data: ToPainter }) => void,
  ): void;
}

/** Seconds that the plan should be ahead of the brush at least and at most, and the milliseconds a frame may spend on it, in a hurry and otherwise. */
const AHEAD = [1.2, 7.2] as const;
const THINKING = [11, 7] as const;
/** Strokes that are planned before the first one is laid. */
const FIRST = { over: 8, empty: 52 } as const;
/** Milliseconds between two pictures of him while one waits in his room: 60 fps keeps strokes fluid without pausing. */
const CALM = 16;
/** The longest step of the brush, in seconds, however long a frame took. */
const LONGEST = 0.05;
/** How fast at least the strokes in hand are finished once the brush is dry. */
const FINISHING = 5;
const SEED = 9;

/** One picture, however it is painted. */
interface Painting {
  /** Goes on by so many seconds. Says whether the brush is still in his hand. */
  step(passed: number, told: Required<Told>): boolean;
  bring?(map: ReadyMap, awaited: readonly string[]): void;
  portray?(thing: string, portrait: Posed | undefined): void;
}

/** A map, for as long as its world is built. It has no end of its own. */
class MapPainting implements Painting {
  readonly #sheet: Sheet;
  readonly #course: WaitCourse;
  readonly #turns: Turns;
  readonly #notes = new Notes();
  #clock = 0;

  constructor(sheet: Sheet, order: MapOrder) {
    const { canvas, tint } = order;
    sheet.stretch(order);
    this.#sheet = sheet;
    this.#course = new WaitCourse(canvas, tint);
    const rhythm = new Rhythm(canvas.width, true, drawsFrom(SEED));
    this.#turns = new Turns(this.#course, rhythm, canvas);
  }
  bring(map: ReadyMap, awaited: readonly string[]): void {
    this.#course.bring(map, awaited);
  }
  portray(thing: string, portrait: Posed | undefined): void {
    this.#course.portray(thing, portrait);
  }
  step(passed: number, { share }: Required<Told>): boolean {
    this.#course.share = share;
    const until = performance.now() + THINKING[0];
    this.#turns.think(() => performance.now() < until);
    for (const placed of this.#turns.place(this.#clock, passed, share)) {
      this.#notes.add(placed.stroke, placed.moment);
    }
    this.#sheet.take(this.#notes);
    const [from, to] = [this.#clock, this.#clock + passed];
    this.#sheet.lay(this.#notes.between(from, to, this.#notes.count), from, to);
    this.#sheet.show();
    this.#clock = to;
    return true;
  }
}

/** A place, from the first stroke to the last. */
class PlacePainting implements Painting {
  readonly #sheet: Sheet;
  readonly #steps: Iterator<Step>;
  readonly #rhythm: Rhythm;
  readonly #tempo: Tempo;
  readonly #notes = new Notes();
  readonly #since = performance.now();
  readonly #isStudy: boolean;
  #isPlanned = false;
  /** Up to where the strokes are laid, in seconds of the clock. */
  #clock = 0;
  /** The number of strokes that are still finished once the brush is dry. */
  #most: number | undefined;

  constructor(sheet: Sheet, order: PlaceOrder) {
    const { canvas, seen, onto } = order;
    const isOver = onto !== "linen";
    const isStudy = order.isStudy ?? isOver;
    const draw = drawsFrom(SEED);
    this.#sheet = sheet;
    this.#isStudy = isStudy;
    this.#rhythm = new Rhythm(canvas.width, isOver, draw);
    this.#tempo = new Tempo(this.#rhythm, isStudy);
    sheet.stretch(order);
    this.#steps = plan(seen, { canvas, isOver });
    const first = this.#notes.count + (isOver ? FIRST.over : FIRST.empty);
    while (!this.#isPlanned && this.#notes.count < first) this.#think(20);
  }

  #think(milliseconds: number): void {
    const until = performance.now() + milliseconds;
    while (!this.#isPlanned && performance.now() < until) {
      const next = this.#steps.next();
      if (next.done === true) this.#isPlanned = true;
      else if (next.value.is === "reached") {
        this.#rhythm.reach(next.value.stage);
      } else {
        const { stroke } = next.value;
        this.#notes.add(stroke, this.#rhythm.place(stroke));
      }
    }
    this.#sheet.take(this.#notes);
  }
  #lay(from: number, to: number, turn = 0): void {
    const most = this.#most ?? this.#notes.count;
    const strokes = this.#notes.between(from, to, most);
    this.#sheet.lay(strokes, from, to, turn);
  }

  /** Goes on by so many seconds. Says whether the brush is still in his hand. */
  step(passed: number, told: Required<Told>): boolean {
    const [soon, far] = AHEAD;
    const ahead = this.#rhythm.time - this.#clock;
    if (ahead < far) this.#think(ahead < soon ? THINKING[0] : THINKING[1]);
    const tempo = this.#tempo;
    if (this.#most === undefined) this.#advance(passed, told);
    else tempo.clock += Math.max(FINISHING, tempo.rate) * passed;
    if (tempo.clock > this.#clock) {
      this.#lay(this.#clock, tempo.clock);
      this.#clock = tempo.clock;
    }
    const { again } = tempo;
    if (again !== undefined) this.#lay(again.from, again.to, again.turn);
    this.#sheet.show();
    if (tempo.isDry && told.isEager) return false;
    return this.#most === undefined || this.#clock < this.#lastEnd(this.#most);
  }
  #advance(passed: number, told: Required<Told>): void {
    const tempo = this.#tempo;
    const since = (performance.now() - this.#since) / 1000;
    const loadEnd = this.#loadEnd(told);
    tempo.step(passed, {
      since,
      ...told,
      ...(loadEnd !== undefined && { loadEnd }),
    });
    // Never past what is planned.
    if (!this.#isPlanned) {
      tempo.clock = Math.min(tempo.clock, this.#rhythm.time);
    }
    if (tempo.isDry) this.#most = this.#begunBy(this.#clock);
  }
  /** End on the stroke clock of the brush load currently in hand, so a ready transition does not cut off half a roof or corner. */
  #loadEnd({ isReady, isEager }: Required<Told>): number | undefined {
    if (!isReady || isEager || this.#isStudy) return undefined;
    const begun = this.#begunBy(this.#clock);
    const dip = begun > 0 ? this.#notes.dip(begun - 1) : 0;
    if (dip <= 0) return undefined;
    this.#planDip(dip);
    let end = begun;
    while (end < this.#notes.count && this.#notes.dip(end) === dip) end++;
    return this.#lastEnd(end);
  }
  #planDip(dip: number): void {
    while (
      !this.#isPlanned &&
      this.#notes.count > 0 &&
      this.#notes.dip(this.#notes.count - 1) === dip
    ) {
      this.#think(5);
    }
  }
  #lastEnd(most: number): number {
    return Math.max(0, this.#notes.ends(most - 1));
  }
  /** How many strokes had begun before a moment. */
  #begunBy(moment: number): number {
    let count = this.#notes.count;
    while (count > 0 && this.#notes.begins(count - 1) >= moment) count--;
    return count;
  }
}

class Painter {
  readonly #port: Port;
  #sheet: Promise<Sheet> | undefined;
  #size: Size = { width: 1, height: 1, density: 1 };
  #told: Required<Told> = { share: 0, isReady: false, isEager: false };
  #painting: Painting | undefined;
  /** The picture that was asked for last. */
  #id = 0;
  #framed = 0;
  /** Whether nobody can go anywhere before the world is there. */
  #isInRoom = false;

  constructor(port: Port) {
    this.#port = port;
  }

  async hear(message: ToPainter): Promise<void> {
    switch (message.type) {
      case "canvas":
        this.#sheet = Sheet.open(message.canvas, () =>
          this.fail(new Error("The painter lost his canvas.")),
        );
        await this.#sheet;
        break;
      case "size":
        await this.#resize(message.size);
        break;
      case "told":
        this.#told = { ...this.#told, ...message.told };
        break;
      case "map":
      case "portrait":
        await this.#sheet;
        if (message.id === this.#id) this.#show(message);
        break;
      case "paint":
        await this.#begin(message.id, message.order);
        break;
      case "rest":
        await this.#rest();
        break;
    }
  }
  /** Gives him something for the picture he is at. */
  #show(message: ForPicture): void {
    if (message.type === "map") {
      this.#painting?.bring?.(message.map, message.awaited);
    } else this.#painting?.portray?.(message.thing, message.portrait);
  }
  #say(message: FromPainter): void {
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- A worker's postMessage takes no target origin.
    this.#port.postMessage(message);
  }
  fail(error: Error): void {
    this.#painting = undefined;
    this.#say({ type: "failed", reason: error.message });
  }

  get #isCalm(): boolean {
    return this.#isInRoom && !this.#told.isReady;
  }
  async #resize(size: Size): Promise<void> {
    this.#size = size;
    const sheet = await this.#sheet;
    if (sheet === undefined || size !== this.#size) return;
    sheet.size = size;
    if (this.#painting !== undefined) sheet.show();
  }
  async #begin(id: number, order: PaintOrder): Promise<void> {
    this.#id = id;
    this.#painting = undefined;
    this.#told = { share: 0, isReady: false, isEager: false };
    this.#isInRoom = order.onto !== "picture";
    const sheet = await this.#sheet;
    if (sheet === undefined || id !== this.#id) return;
    sheet.size = this.#size;
    this.#painting =
      order.is === "map"
        ? new MapPainting(sheet, order)
        : new PlacePainting(sheet, order);
    this.#framed = performance.now();
    this.#say({ type: "begun", id });
    this.#frame(id, this.#framed + CALM);
  }
  async #rest(): Promise<void> {
    this.#id = 0;
    this.#painting = undefined;
    (await this.#sheet)?.putAway();
  }
  #frame(id: number, now: number): void {
    if (id !== this.#id || this.#painting === undefined) return;
    if (this.#isCalm && now - this.#framed < CALM) {
      requestAnimationFrame((next) => this.#frame(id, next));
      return;
    }
    const passed = Math.max(0, Math.min(LONGEST, (now - this.#framed) / 1000));
    this.#framed = now;
    if (this.#painting.step(passed, this.#told)) {
      requestAnimationFrame((next) => this.#frame(id, next));
    } else this.#say({ type: "dry", id });
  }
}

/** Paints whatever comes in through a port. */
export function servePainter(port: Port): void {
  const painter = new Painter(port);
  port.addEventListener("message", ({ data }) => {
    painter.hear(data).catch((error: Error) => painter.fail(error));
  });
}
