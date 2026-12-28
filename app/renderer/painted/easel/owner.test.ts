import { describe, expect, it } from "vitest";
import type { Seen } from "../arrive/seen.ts";
import { type Ground, LEVEL } from "./furniture.ts";
import {
  type Cover,
  type HourLight,
  type Land,
  type OwnEasel,
  Owner,
  type Pieces,
  type Place,
} from "./owner.ts";
import type {
  CodeView,
  ComingPiece,
  Entry,
  Hand,
  Light,
  MapPiece,
  MapView,
  Piece,
  PieceName,
  SearchPiece,
  SearchView,
  Views,
} from "./piece.ts";

/** Pictures are only told apart by their names here. */
const picture = (name: string): HTMLCanvasElement =>
  ({ name }) as unknown as HTMLCanvasElement;
const HOME: Place = { x: 0, y: 1.7, z: 0, yaw: 0, pitch: 0 };
const THERE: Place = { ...HOME, x: 5, z: 5 };
const WINDOW = { width: 1000, height: 1000 };
const NOTHING_SEEN: Seen = {
  width: 0,
  height: 0,
  colors: new Float32Array(),
  kinds: new Uint8Array(),
  distances: new Float32Array(),
};

/** A page that remembers what it shows. */
class Page<P extends PieceName> implements Piece<P> {
  view: Views[P] | undefined;
  hand: Hand | undefined;
  /** Steps back that stay within it, and keys that it uses. */
  own = 0;
  uses: (key: string) => boolean = () => false;
  readonly clicked: [number, number][] = [];

  open(view: Views[P], hand: Hand): void {
    this.view = view;
    this.hand = hand;
  }
  close(): void {
    this.view = undefined;
  }
  shot(): HTMLCanvasElement | undefined {
    return undefined;
  }
  back(): boolean {
    return this.own-- > 0;
  }
  key(event: KeyboardEvent): boolean {
    return this.uses(event.key);
  }
  pointer(...[gesture, { u, v }]: Parameters<Piece<P>["pointer"]>): boolean {
    if (gesture === "click") this.clicked.push([u, v]);
    return false;
  }
}
class MapPage extends Page<"map"> implements MapPiece {
  lit: readonly Light[] = [];
  readonly #easel: FakeEasel;
  constructor(easel: FakeEasel) {
    super();
    this.#easel = easel;
  }
  lean(): ReturnType<MapPiece["lean"]> {
    this.#easel.beside(picture("the map"));
    return {
      light: (lights): void => void (this.lit = lights),
      frame: (): void => {},
    };
  }
}
class ComingPage extends Page<"map"> implements ComingPiece {
  readonly log: string[] = [];
  giveWay(): void {
    this.log.push("gives way");
  }
  frame(): void {
    this.log.push("goes on");
  }
}
class CodePage extends Page<"code"> {
  prepare?: (view: CodeView) => Promise<void>;
  override shot(): HTMLCanvasElement {
    return picture(`the board of ${this.view?.path}`);
  }
}
/** Every single letter belongs to its field. */
class SearchPage extends Page<"search"> implements SearchPiece {
  override key({ key }: KeyboardEvent): boolean {
    if (key.length > 1) return false;
    this.view = { word: `${this.view?.word ?? ""}${key}` };
    return true;
  }
  override shot(): HTMLCanvasElement | undefined {
    return this.view?.word ? picture("the board of the search") : undefined;
  }
  empty(): HTMLCanvasElement {
    return picture("an empty board");
  }
}

class FakeEasel implements OwnEasel {
  readonly board = { form: 1.7, small: 1.7, frame: 20 };
  isStale = true;
  isKept = false;
  stands = 0;
  /** How far the land had stepped back when it was drawn last. */
  quiet = 0;
  focused = 0;
  small: string | undefined;

  size(): { width: number; height: number } {
    return WINDOW;
  }
  opening(): ReturnType<OwnEasel["opening"]> {
    return { left: 0.2, right: 0.8, top: 0.1, bottom: 0.9 };
  }
  besideOpening(): ReturnType<OwnEasel["besideOpening"]> {
    if (this.small === undefined) return undefined;
    return { left: 0.02, right: 0.18, top: 0.8, bottom: 0.98 };
  }
  hang(): void {
    this.isStale = true;
  }
  keep(): void {
    this.isKept = true;
  }
  stand(_light: HourLight, quiet: number): void {
    this.quiet = quiet;
    this.stands++;
    this.isStale = false;
  }
  beside(small?: HTMLCanvasElement): void {
    this.small = (small as unknown as { name: string } | undefined)?.name;
  }
  focus(share: number): void {
    this.focused = share;
  }
  rest(): void {
    this.isKept = false;
  }
}

interface Options {
  /** Where one stands before anything, or null if nobody can stand there. */
  readonly found?: Place | null;
  /** Frames until a place can be seen, and steps of the search for it, of two milliseconds each. */
  readonly loads?: number;
  readonly steps?: number;
}

/** A painter who needs a tenth of a second for the stroke in hand, and a canvas that is away after half a second, or sooner for somebody in a hurry. */
class FakeCover implements Cover {
  readonly log: string[] = [];
  readonly #now: () => number;
  #readyAt = Infinity;
  constructor(now: () => number) {
    this.#now = now;
  }
  get isDry(): boolean {
    return this.#now() - this.#readyAt >= 100;
  }
  ready(): void {
    this.#readyAt = this.#now();
    this.log.push("ready");
  }
  hurry(): void {
    this.log.push("hurry");
  }
  drop(): void {
    this.log.push("drop");
  }
  leave({
    isHurried,
  }: Parameters<Cover["leave"]>[0]): ReturnType<Cover["leave"]> {
    this.log.push("leave");
    return this.#away(isHurried);
  }
  melt({ isHurried }: Parameters<Cover["melt"]>[0]): ReturnType<Cover["melt"]> {
    this.log.push("melt");
    return this.#away(isHurried);
  }
  #away(isHurried: boolean): ReturnType<Cover["leave"]> {
    const [now, left] = [this.#now, this.#now()];
    let long = isHurried ? 200 : 500;
    return {
      get isAway(): boolean {
        return now() - left >= long;
      },
      hurry: (): void => void (long = 200),
      finish: (): void => void (long = 0),
    };
  }
}

/** A small world with an easel that draws nothing. A house stands at the left, and a signpost at the right edge. */
class World {
  time = 0;
  readonly easel = new FakeEasel();
  readonly pages = {
    map: new MapPage(this.easel),
    code: new CodePage(),
    search: new SearchPage(),
  };
  readonly covers: FakeCover[] = [];
  readonly owner: Owner;
  /** What happened to the land. */
  isHeld = false;
  isLit = true;
  isQuiet = false;
  /** Whether the land became another when somebody set out. */
  isOther = false;
  drawn = 0;
  at = HOME;
  hurried = 0;
  keys: string[] = [];
  readonly gone: [number, number][] = [];
  pick: Land["pick"] = (x) => {
    if (x < 0.5) return { is: "code", view: { path: "a.ts", line: 1 } };
    return x > 0.95 ? { is: "map", view: { lights: [] } } : undefined;
  };

  readonly land: Land;

  constructor(options: Options = {}) {
    this.land = this.#landWith(options);
    this.owner = this.newOwner();
    for (const name of ["map", "code", "search"] as const) this.plug(name);
  }
  /** Another owner of the same easel, with nothing to open yet. */
  newOwner(): Owner {
    return new Owner({
      land: this.land,
      easel: this.easel,
      clock: () => this.time,
      cover: (look): Cover => {
        void look(this.easel.opening());
        const cover = new FakeCover(() => this.time);
        this.covers.push(cover);
        return cover;
      },
    });
  }
  #landWith({ found = THERE, loads = 3, steps = 0 }: Options): Land {
    let left = loads;
    return {
      hold: (isStill, held = []): void => {
        this.isHeld = isStill;
        this.keys = held.map(({ key }) => key);
      },
      pick: (x, y) => this.pick(x, y),
      touch: (x, y): Entry | undefined => {
        this.gone.push([x, y]);
        return this.pick(x, y);
      },
      hurry: () => void this.hurried++,
      hover: (): void => {},
      find: () => this.#search(steps, found ?? undefined),
      mayStay: () => !this.isOther,
      prepare: (place) => (left-- <= 0 ? place : undefined),
      tend: () => this.isLit,
      draw: () => void this.drawn++,
      look: async (): Promise<Seen> => NOTHING_SEEN,
      arrive: (place) => void (this.at = place),
      ground: (): Ground => LEVEL,
      light: (): HourLight => [1, 1, 1],
      isCalm: (): boolean => false,
      silence: () => void (this.isQuiet = !this.isQuiet),
    };
  }
  *#search(
    steps: number,
    found: Place | undefined,
  ): Generator<void, Place | undefined> {
    for (let i = 0; i < steps; i++) {
      this.time += 2;
      yield;
    }
    return found;
  }

  plug(name: keyof Pieces): void {
    if (name === "map") this.owner.plug("map", this.pages.map);
    else if (name === "code") this.owner.plug("code", this.pages.code);
    else this.owner.plug("search", this.pages.search);
  }
  /** The pages that are open. */
  get showing(): string[] {
    return Object.entries(this.pages)
      .filter(([, page]) => page.view !== undefined)
      .map(([name]) => name);
  }
  press(key: string, more: Partial<KeyboardEvent> = {}): boolean {
    return this.owner.key(event({ key, code: "", ...more }));
  }
  pressAll(...keys: readonly string[]): void {
    for (const key of keys) this.press(key);
  }
  point(
    gesture: "down" | "move" | "up",
    x: number,
    y: number,
    pointerType = "mouse",
  ): boolean {
    const target = { style: {} };
    return this.owner.pointer(
      gesture,
      { target, pointerType } as unknown as PointerEvent,
      { x, y, ...WINDOW },
    );
  }
  click(x: number, y: number): boolean {
    this.point("down", x, y);
    this.time += 50;
    return this.point("up", x, y);
  }
  clickTwice(x: number, y: number): boolean {
    this.click(x, y);
    this.time += 100;
    return this.click(x, y);
  }
  frames(milliseconds: number): void {
    const end = this.time + milliseconds;
    while (this.time < end) {
      this.time += 16;
      this.owner.frame(this.time);
    }
  }
  /** Lets time pass until a canvas has done something. */
  framesUntil(what: string): void {
    for (let i = 0; i < 200; i++) {
      if (this.covers.at(-1)?.log.includes(what) === true) return;
      this.frames(16);
    }
    throw new Error(`The canvas never came to "${what}".`);
  }
}
const event = (of: Partial<KeyboardEvent>): KeyboardEvent =>
  ({
    repeat: false,
    isComposing: false,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    preventDefault: () => {},
    ...of,
  }) as unknown as KeyboardEvent;

const code = (path: string, line = 1): CodeView => ({ path, line });
const mouseButtonEvent = (button: number): PointerEvent =>
  ({
    button,
    pointerType: "mouse",
    preventDefault: () => {},
    target: { style: {} },
  }) as unknown as PointerEvent;

describe("while one walks", () => {
  it("keys and frames belong to the land", () => {
    const world = new World();
    expect(world.press("w")).toBe(false);
    expect(world.owner.frame(16)).toBe(false);
    expect(world.easel.stands).toBe(0);
  });

  it("space and Enter open what stands in the middle, or nothing", () => {
    for (const key of [" ", "Enter"]) {
      const world = new World();
      expect(world.press(key, { code: key })).toBe(true);
      expect(world.pages.code.view?.path).toBe("a.ts");
      const used: string[] = [];
      world.pages.code.uses = (k): boolean => used.push(k) > 0;
      // Held on, it does nothing in the page that it opened.
      world.press(key, { code: key, repeat: true });
      expect(used).toEqual([]);
      world.press(key, { code: key });
      expect(used).toEqual([key]);
    }
    const empty = new World();
    empty.pick = (): undefined => undefined;
    expect(empty.press(" ")).toBe(true);
    expect(empty.owner.is).toBe("walking");
  });

  it("one click goes there and never opens anything, however many come one after another", () => {
    const world = new World();
    for (const x of [0.3, 0.9, 0.3, 0.97]) {
      expect(world.click(x, 0.5)).toBe(false);
      world.frames(250);
      world.time += 150;
    }
    // Two quick ones on two places: the second supersedes the first pending thing-click.
    world.click(0.3, 0.5);
    world.click(0.36, 0.5);
    world.frames(250);
    expect(world.owner.is).toBe("walking");
    expect(world.gone).toHaveLength(5);
  });

  it("single-clicking open ground walks immediately with 0 ms delay", () => {
    const world = new World();
    expect(world.click(0.8, 0.5)).toBe(false);
    expect(world.gone).toEqual([[0.8, 0.5]]);
    expect(world.owner.is).toBe("walking");
  });

  it("single-clicking a building waits 220 ms before starting to walk", () => {
    const world = new World();
    expect(world.click(0.3, 0.5)).toBe(false);
    expect(world.gone).toEqual([]);
    world.frames(200);
    expect(world.gone).toEqual([]);
    world.frames(32);
    expect(world.gone).toEqual([[0.3, 0.5]]);
    expect(world.owner.is).toBe("walking");
  });

  it("double-clicking a building opens code without starting a walk or turning", () => {
    const world = new World();
    world.click(0.3, 0.5);
    world.frames(120);
    world.pick = (): undefined => undefined;
    world.click(0.305, 0.504);
    expect(world.owner.is).toBe("code");
    expect(world.pages.code.view?.path).toBe("a.ts");
    expect(world.gone).toEqual([]);
  });

  it("two clicks open what the first one met, though the picture has moved since", () => {
    const world = new World();
    world.click(0.3, 0.5);
    world.time += 250;
    world.pick = (): undefined => undefined;
    world.click(0.32, 0.515);
    expect(world.owner.is).toBe("code");
    expect(world.gone).toEqual([]);
  });

  it("two clicks on bare ground hurry there", () => {
    const world = new World();
    world.clickTwice(0.8, 0.5);
    expect(world.hurried).toBe(1);
    expect(world.owner.is).toBe("walking");
  });

  it("a drag, or a finger held down, is no click", () => {
    const world = new World();
    world.point("down", 0.3, 0.5);
    world.point("up", 0.4, 0.5);
    world.point("down", 0.3, 0.5, "touch");
    world.time += 600;
    world.point("up", 0.3, 0.5, "touch");
    expect(world.gone).toEqual([]);
  });
});

describe("while something is open", () => {
  it("the land is held, and once it has stepped back nothing more is drawn", () => {
    const world = new World();
    world.press("m");
    expect(world.owner.is).toBe("map");
    expect(world.isHeld && world.easel.isKept).toBe(true);
    expect(world.press("w")).toBe(true);
    world.frames(400);
    const { stands } = world.easel;
    world.frames(1000);
    expect(world.easel.stands).toBe(stands);
    expect(world.drawn).toBe(1);
    world.press("Escape");
    expect(world.isHeld || world.easel.isKept).toBe(false);
    expect(world.showing).toEqual([]);
  });

  it("the land steps back all the way, even if frames are left out meanwhile", () => {
    const world = new World();
    world.press("m");
    world.frames(32);
    world.time += 1000;
    world.frames(32);
    expect(world.easel.quiet).toBe(1);
  });

  it("the hour goes on behind the page, a picture now and then, once its light is there", () => {
    const world = new World();
    world.pressAll("/", "x");
    world.isLit = false;
    world.frames(30_000);
    expect(world.drawn).toBe(1);
    world.isLit = true;
    world.frames(100);
    expect(world.drawn).toBe(2);
    world.frames(60_000);
    expect(world.drawn).toBeLessThanOrEqual(5);
    expect(world.pages.search.view?.word).toBe("x");
  });

  it("every letter belongs to the field of a search, and Tab still turns to the map", () => {
    const world = new World();
    world.pressAll("/", "m", "n", "/");
    expect(world.pages.search.view?.word).toBe("mn/");
    expect(world.isQuiet).toBe(false);
    world.press("Tab");
    expect(world.owner.is).toBe("map");
    world.press("Tab");
    expect(world.pages.search.view?.word).toBe("mn/");
  });

  it("the keys that look for a word in a browser begin a search", () => {
    for (const held of [{ metaKey: true }, { ctrlKey: true }]) {
      const world = new World();
      world.press("f", held);
      expect(world.owner.is).toBe("search");
    }
    expect(new World().press("f")).toBe(false);
  });

  it("a new window size keeps it as one left it", () => {
    const world = new World();
    world.owner.show("code", code("a.ts"));
    world.pages.code.view = code("a.ts", 40);
    world.owner.resize();
    expect(world.pages.code.view).toEqual(code("a.ts", 40));
    expect(world.drawn).toBe(2);
  });

  it("refuses what may not follow, and changes nothing", () => {
    const world = new World();
    world.press("m");
    expect(() => world.owner.show("map", { lights: [] })).toThrow("map");
    expect(world.owner.is).toBe("map");
  });
});

describe("the way back", () => {
  it("is the way one came, one step at a time, to what one left", () => {
    const world = new World();
    world.pressAll("m", "/", "x");
    const { owner, pages } = world;
    owner.show("code", code("a.ts"));
    owner.show("code", code("b.ts"));
    pages.code.view = code("b.ts", 40);
    owner.show("code", code("a.ts", 9));
    world.press("m");
    const passed: unknown[] = [];
    while (world.press("Escape")) {
      passed.push(owner.is === "code" ? pages.code.view : owner.is);
    }
    expect(passed).toEqual([
      code("a.ts", 9),
      code("b.ts", 40),
      code("a.ts"),
      "search",
      "map",
      "walking",
    ]);
  });

  it("leads into the land at once if Escape is held down", () => {
    const world = new World();
    world.pressAll("m", "/");
    world.press("Escape", { repeat: true });
    expect(world.owner.is).toBe("walking");
    expect(world.showing).toEqual([]);
  });

  it("goes through the steps of a page first, also by a click beside the easel", () => {
    const world = new World();
    world.owner.show("code", code("a.ts"));
    world.pages.code.own = 2;
    world.press("Escape");
    world.click(0.05, 0.5);
    expect(world.owner.is).toBe("code");
    world.click(0.05, 0.5);
    expect(world.owner.is).toBe("walking");
  });

  it("leaves Escape to a word that is being composed", () => {
    const world = new World();
    world.press("/");
    world.press("Escape", { isComposing: true });
    expect(world.owner.is).toBe("search");
  });

  it("finds the old words where a new search begins, but not the place one left", () => {
    const world = new World();
    world.press("/");
    world.pages.search.view = {
      word: "x",
      left: { chosen: "line a.ts 3", opened: [] },
    } satisfies SearchView;
    world.owner.show("code", code("a.ts"));
    world.press("/");
    expect(world.pages.search.view).toEqual({ word: "x" });
  });
});

const pair = ({ owner, easel }: World): unknown[] => [owner.is, easel.small];

const lightOf = (id: string): Light[] => [{ id, strength: 1 }];

const after = (...keys: readonly string[]): string => {
  const world = new World();
  const owner = world.newOwner();
  owner.plug("search", world.pages.search);
  for (const key of keys) owner.key(event({ key, code: "" }));
  expect(owner.is).not.toBe("map");
  owner.plug("map", world.pages.map);
  return owner.is;
};

describe("the map and the board", () => {
  it("stand beside each other, and a click on the small one swaps them", () => {
    const world = new World();
    world.pressAll("/", "x");
    // The small map leans synchronously on open so it rises smoothly with the easel.
    expect(pair(world)).toEqual(["search", "the map"]);
    world.frames(16);
    expect(pair(world)).toEqual(["search", "the map"]);
    world.click(0.1, 0.9);
    expect(pair(world)).toEqual(["map", "the board of the search"]);
    world.click(0.1, 0.9);
    expect(pair(world)).toEqual(["search", "the map"]);
  });

  it("show the coming map until there is one, and that in its place", () => {
    const world = new World();
    const owner = world.newOwner();
    const coming = new ComingPage();
    owner.wait(coming);
    owner.key(event({ key: "m", code: "" }));
    expect([owner.is, coming.view]).toEqual(["map", { lights: [] }]);
    owner.plug("map", world.pages.map);
    expect(world.pages.map.view).toEqual({ lights: [] });
    expect(coming.log).toEqual(["gives way"]);
    owner.frame(100);
    expect(coming.log).toEqual(["gives way", "goes on"]);
    // Whoever closes the map meanwhile sees no more of it.
    owner.key(event({ key: "Escape", code: "" }));
    expect([owner.is, coming.view]).toEqual(["walking", undefined]);
  });

  it("keep the old map until nothing is open, when that of a newer world comes", () => {
    const world = new World();
    world.press("m");
    const [old, newer] = [world.pages.map, new MapPage(world.easel)];
    world.owner.renew(newer);
    world.press("/");
    world.press("Tab");
    expect([old.view, newer.view]).toEqual([{ lights: [] }, undefined]);
    while (world.owner.is !== "walking") world.press("Escape");
    world.press("m");
    expect([old.view, newer.view]).toEqual([undefined, { lights: [] }]);
  });

  it("show what one read last, as one left it, and an empty search before that", () => {
    const world = new World();
    world.press("m");
    expect(world.easel.small).toBe("an empty board");
    world.click(0.1, 0.9);
    expect(world.owner.is).toBe("search");
    world.press("Escape");
    expect(world.easel.small).toBe("an empty board");
    world.press("Escape");
    world.owner.show("code", code("a.ts"));
    world.pages.code.view = code("a.ts", 40);
    world.pressAll("Escape", "m");
    expect(world.easel.small).toBe("the board of a.ts");
    world.click(0.1, 0.9);
    expect(world.pages.code.view).toEqual(code("a.ts", 40));
  });

  it("share the light of what one chose, also on the way back", () => {
    const world = new World();
    const { owner, pages } = world;
    world.press("/");
    owner.light(lightOf("a"));
    world.frames(16);
    expect(pages.map.lit).toEqual(lightOf("a"));
    owner.show("code", code("b.ts"));
    owner.light(lightOf("b"));
    world.press("m");
    expect(pages.map.view).toEqual({ lights: lightOf("b") } satisfies MapView);
    world.press("Escape");
    expect(pages.map.lit).toEqual(lightOf("b"));
    world.press("Escape");
    expect(pages.map.lit).toEqual(lightOf("a"));
  });

  it("warmly highlights the small one under a pointer without lifting it, and clears the cursor on leave", () => {
    const world = new World();
    world.press("m");
    world.frames(400);
    world.point("move", 0.1, 0.9);
    world.frames(100);
    expect(world.easel.focused).toBeGreaterThan(0.2);
    expect(world.easel.focused).toBeLessThan(1);
    world.frames(1000);
    expect(world.easel.focused).toBe(1);
    world.point("move", 0.5, 0.5);
    world.frames(1000);
    expect(world.easel.focused).toBe(0);
    // A finger only points while it is down.
    world.point("down", 0.1, 0.9, "touch");
    world.frames(180);
    expect(world.easel.focused).toBeGreaterThan(0.5);
    world.point("move", 0.1, 0.5, "touch");
    world.point("up", 0.1, 0.5, "touch");
    world.frames(1000);
    expect(world.easel.focused).toBe(0);
    expect(world.owner.is).toBe("map");
  });

  it("wait for a map that is still to come, unless one asks again or goes on to something else", () => {
    expect(after("m")).toBe("map");
    expect(after("m", "m")).toBe("walking");
    expect(after("m", "/")).toBe("search");
    expect(after("/", "Tab")).toBe("map");
    expect(after()).toBe("walking");
  });
});

const goTo = (world: World): void => {
  world.press("m");
  world.owner.go({ x: 1, z: 2 });
};

describe("going into a painting", () => {
  it("lets it be painted over what hangs there, carries it aside, and one stands there with everything closed", () => {
    const world = new World();
    goTo(world);
    world.framesUntil("ready");
    expect(world.at).toBe(HOME);
    world.framesUntil("leave");
    expect(world.at).toBe(THERE);
    // Once the place shows, one is on the way.
    world.press("Escape");
    world.frames(400);
    expect(world.owner.is).toBe("stepping");
    world.frames(300);
    expect(world.owner.is).toBe("walking");
    expect(world.isHeld || world.easel.isKept).toBe(false);
    expect(world.showing).toEqual([]);
  });

  it("never looks for the place so long that a frame is late", () => {
    const world = new World({ steps: 60 });
    goTo(world);
    while (world.covers.length === 0) {
      const before = world.time;
      world.owner.frame(world.time);
      expect(world.time - before).toBeLessThanOrEqual(14);
    }
  });

  it("goes faster once somebody can't wait, and a key still held on arriving walks on", () => {
    const world = new World();
    goTo(world);
    world.frames(100);
    world.press("w", { code: "KeyW" });
    world.press("d", { code: "KeyD" });
    world.owner.release(event({ key: "d", code: "KeyD" }));
    world.point("down", 0.5, 0.5);
    const hurries = world.covers[0]?.log.filter((what) => what === "hurry");
    expect(hurries).toHaveLength(1);
    world.frames(500);
    expect(world.owner.is).toBe("walking");
    expect(world.keys).toEqual(["w"]);
  });

  it("forgets the keys that were held when somebody leaves the window", () => {
    const world = new World();
    goTo(world);
    world.frames(100);
    world.press("w", { code: "KeyW" });
    world.owner.forget();
    world.frames(500);
    expect(world.owner.is).toBe("walking");
    expect(world.keys).toEqual([]);
  });

  it("is given up by Escape until the place shows, and by itself where nobody can stand", () => {
    const world = new World({ loads: Infinity });
    goTo(world);
    world.frames(500);
    world.press("Escape");
    expect(world.owner.is).toBe("map");
    expect(world.covers[0]?.log).toEqual(["drop"]);
    expect(world.at).toBe(HOME);
    const nowhere = new World({ found: null });
    goTo(nowhere);
    nowhere.frames(100);
    expect(nowhere.owner.is).toBe("map");
  });

  it("only ends sooner by Escape once the land behind the easel has become another", () => {
    for (const repeat of [false, true]) {
      const seeking = new World({ steps: 60 });
      goTo(seeking);
      const painting = new World({ loads: 30 });
      goTo(painting);
      painting.frames(100);
      for (const world of [seeking, painting]) {
        world.isOther = true;
        world.press("Escape", { repeat });
        expect(world.owner.is).toBe("stepping");
        world.frames(3000);
        expect(world.owner.is).toBe("walking");
        expect(world.at).toBe(THERE);
        expect(world.covers[0]?.log).toContain("hurry");
      }
    }
  });

  it("begins on a new canvas in a window of another size, or is over if the canvas is on its way", () => {
    const world = new World({ loads: 30 });
    goTo(world);
    world.frames(100);
    world.owner.resize();
    expect(world.covers[0]?.log).toEqual(["drop"]);
    // Another map may come with the new size. The one that was open is closed.
    const first = world.pages.map;
    world.owner.plug("map", new MapPage(world.easel));
    world.frames(3000);
    expect(world.covers).toHaveLength(2);
    expect(world.owner.is).toBe("walking");
    expect(first.view).toBeUndefined();

    const late = new World();
    goTo(late);
    late.framesUntil("leave");
    late.owner.resize();
    late.frames(32);
    expect(late.owner.is).toBe("walking");
  });

  it("settles an active leaving overlay immediately when settle() is called", () => {
    const world = new World();
    goTo(world);
    world.framesUntil("leave");
    expect(world.owner.is).toBe("stepping");
    world.owner.settle();
    expect(world.owner.is).toBe("walking");
    expect(world.at).toBe(THERE);
  });

  it("renders the live eye during leaving and arrives before drawing the handoff frame", () => {
    const world = new World();
    const events: string[] = [];
    world.land.drawEye = (): void => {
      events.push(`drawEye:${world.owner.is}`);
    };
    world.land.draw = (place): void => {
      events.push(`draw:${place === undefined ? "none" : "place"}`);
      world.drawn++;
    };
    goTo(world);
    world.framesUntil("leave");
    events.length = 0;
    world.frames(600);
    expect(world.owner.is).toBe("walking");
    expect(events.some((e) => e.startsWith("draw:"))).toBe(false);
    expect(events.at(-1)).toBe("drawEye:walking");
  });
});

describe("staging and history navigation", () => {
  it("stages code opens via prepare() and cancels stale opens if interrupted", async () => {
    const world = new World();
    let releaseA: (() => void) | undefined;
    world.pages.code.prepare = (): Promise<void> =>
      new Promise((resolve) => {
        releaseA = resolve;
      });
    world.owner.show("code", code("a.ts"));
    // Land is not held and easel is not opened until prepare() settles.
    expect(world.owner.is).toBe("walking");
    expect(world.isHeld).toBe(false);
    // Interrupting with map cancels the pending staged code open.
    world.press("m");
    expect(world.owner.is).toBe("map");
    releaseA?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(world.owner.is).toBe("map");
    // A normal staged code open completes as soon as prepare() resolves.
    world.pages.code.prepare = (): Promise<void> => Promise.resolve();
    world.owner.show("code", code("b.ts"));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(world.owner.is).toBe("code");
    expect(world.pages.code.view?.path).toBe("b.ts");
  });

  it("supports back and forward history via Alt+Arrow keys, mouse buttons 3/4, and forward()", () => {
    const world = new World();
    const { owner, pages } = world;
    owner.show("code", code("a.ts"));
    owner.show("code", code("b.ts"));
    pages.code.view = code("b.ts", 25);
    owner.show("code", code("c.ts"));
    expect(world.press("ArrowLeft", { altKey: true })).toBe(true);
    expect(pages.code.view).toEqual(code("b.ts", 25));
    expect(world.press("ArrowRight", { altKey: true })).toBe(true);
    expect(pages.code.view?.path).toBe("c.ts");
    // Mouse button 3 = back, button 4 = forward.
    owner.pointer("down", mouseButtonEvent(3), { x: 0.5, y: 0.5, ...WINDOW });
    expect(pages.code.view?.path).toBe("b.ts");
    owner.pointer("down", mouseButtonEvent(4), { x: 0.5, y: 0.5, ...WINDOW });
    expect(pages.code.view?.path).toBe("c.ts");
    // Going back then opening a new file clears forward history.
    owner.back(1);
    owner.show("code", code("d.ts"));
    owner.forward();
    expect(pages.code.view?.path).toBe("d.ts");
  });
});
