// Walks through an open painted world in the app's hidden window, for `pnpm app-opens
// --painted`. It finds what tests without a graphics chip can't see: pictures that are
// empty or black, things that vanish or jump from one step to the next, and keys and
// clicks that do nothing. It runs in Electron's main process, beside the app's own.

import { type BrowserWindow, nativeImage } from "electron";
import type { Squares } from "../../app/renderer/painted/checks.ts";
import type { Place } from "../../app/renderer/painted/person/person.ts";
import {
  FLICKER,
  JUMP,
  SAME,
  type Spot,
  type Tones,
  changeAt,
  difference,
  flickers,
  jumps,
  tonesOf,
} from "./judge.ts";

/** The film of the pictures that are compared: a small window on a usual screen, which has two pixels each way for one. On a coarser film things change their form where one sees it more. */
const FILM = { width: 1280, height: 800, fine: 2 } as const;
/** Meters from the ground to the eye. */
const EYE = 1.7;
/** Meters of a step, and how far each walk goes at the most. */
const STEP = 0.05;
const LONG = 20;
/** A chip that takes longer than these milliseconds for a walk is let off the rest of it after so many steps. */
const MOST = 75_000;
const LEAST = 100;
/** So many steps that stand out are looked at closer, each halved so many times. */
const LOOKS = 12;
const HALVES = 6;
/** Meters that somebody goes away before they come back. */
const FAR = 60;
/** How many buildings are walked up to, how near to their middle, from how many sides that is tried, and how many meters before the stop keys and clicks begin. */
const BUILDINGS = 3;
const NEAR = 14;
const SIDES = 12;
const ROOM = 6;
/** The hours of the pictures by day and at night, and by how much the day has to be brighter. */
const DAY = 11;
const NIGHT = 23;
const BRIGHTER = 1.3;
/** Of 255, how far the squares of a picture lie from their mean at the least. */
const SPREAD = 8;
/** The largest share of squares that may be black by day. */
const BLACK = 0.02;
/** So far down the window the ground is seen some meters ahead. */
const GROUND = 0.65;
/** Milliseconds for something to happen after a key or a click. The map is painted first, which takes a while on a slow chip. */
const SOON = 30_000;
const MAP = 240_000;
/** How long the first picture of the window may take without a chip. */
const SLOWLY = 900_000;

/** The canvas as so many squares, and by how much one of them changes at the least when something opens. */
const SHEET = { columns: 40, rows: 25 } as const;
const SEEN = 40;

interface Pose extends Place {
  readonly pitch: number;
  readonly hour: number;
}

/** A straight walk. */
interface Way {
  readonly name: string;
  readonly from: Place;
  /** Meters until something stands in the way. */
  readonly long: number;
}

/** A picture to look at when something went wrong. */
export interface Kept {
  readonly name: string;
  readonly png: Buffer;
}

export interface Walked {
  /** What was done, and how it came out. */
  readonly log: readonly string[];
  readonly problems: readonly string[];
  readonly pictures: readonly Kept[];
}

/** A place from which a walk ends before a building, and the way toward it. */
const facing = ({ x, z }: Pick<Place, "x" | "z">, yaw: number): Place => ({
  x: x + Math.sin(yaw) * (NEAR + LONG),
  z: z + Math.cos(yaw) * (NEAR + LONG),
  yaw,
});
const ahead = ({ x, z, yaw }: Place, meters: number): Place => ({
  x: x - Math.sin(yaw) * meters,
  z: z - Math.cos(yaw) * meters,
  yaw,
});

const worstOf = (spots: readonly Spot[]): Spot =>
  spots.reduce((a, b) => (b.by > a.by ? b : a));
const told = ({ at, column, row, by }: Spot): string =>
  `by ${by.toFixed(1)} of 255 in step ${at}, square ${column}, ${row}`;

const pngOf = (address: string): Buffer =>
  Buffer.from(address.slice(address.indexOf(",") + 1), "base64");

class Walk {
  readonly #window: BrowserWindow;
  readonly log: string[] = [];
  readonly problems: string[] = [];
  readonly pictures: Kept[] = [];

  constructor(window: BrowserWindow) {
    this.#window = window;
  }

  /** Runs a call of the page's `__painted`. */
  async #ask<Answer>(call: string): Promise<Answer> {
    return (await this.#window.webContents.executeJavaScript(
      `window.__painted.${call}`,
    )) as Answer;
  }

  /** The person's eye at a place. */
  async #seen(place: Place, hour = DAY): Promise<Squares> {
    const pose: Pose = { ...place, pitch: -0.04, hour };
    return this.#window.webContents.executeJavaScript(
      `window.__painted.floor(${place.x}, ${place.z}).then((floor) => window.__painted.stepped({ ...${JSON.stringify({ ...pose, ...FILM, wind: 0, time: 5 })}, y: floor + ${EYE} }))`,
    ) as Promise<Squares>;
  }

  async #keep(name: string): Promise<void> {
    const png = pngOf(await this.#ask<string>("picture()"));
    this.pictures.push({ name, png });
  }

  /** Where the walks begin: where one arrives, and before some buildings, each from the side where most of the way is free. */
  async walks(): Promise<readonly Way[]> {
    const { start, buildings } = await this.#ask<{
      start: Place;
      buildings: Pick<Place, "x" | "z">[];
    }>("places()");
    const every = Math.max(1, Math.floor(buildings.length / BUILDINGS));
    const some = buildings
      .filter((_, i) => i % every === 0)
      .slice(0, BUILDINGS);
    const ways = [await this.#way("start", start)];
    for (const [i, building] of some.entries()) {
      const tried: Way[] = [];
      for (let side = 0; side < SIDES; side++) {
        const from = facing(building, (side / SIDES) * 2 * Math.PI);
        tried.push(await this.#way(`building-${i}`, from));
      }
      ways.push(tried.reduce((a, b) => (b.long > a.long ? b : a)));
    }
    return ways;
  }
  async #way(name: string, from: Place): Promise<Way> {
    const call = `free(${JSON.stringify(from)}, ${LONG})`;
    return { name, from, long: await this.#ask<number>(call) };
  }

  /** Whether a picture by day shows a world. */
  #isWorld(name: string, { spread, black }: Tones): boolean {
    const wrong = [
      ...(spread < SPREAD ? ["the picture is empty"] : []),
      ...(black > BLACK
        ? [`${Math.round(black * 100)} % of the picture is black by day`]
        : []),
    ];
    this.problems.push(...wrong.map((what) => `${name}: ${what}`));
    return wrong.length === 0;
  }

  /** The window as it is by day, once somebody can walk. */
  async window(): Promise<void> {
    await this.#ask(`holdAt(${DAY})`);
    const painted = async (): Promise<number> =>
      (await this.#ask<{ painted: number }>("where()")).painted;
    const before = await painted();
    const isPainted = async (): Promise<boolean> => (await painted()) > before;
    await this.#until("the window is painted anew", isPainted, SLOWLY);
    const day = tonesOf(await this.#canvas());
    this.#isWorld("window", day);
    await this.#keep("window");
    this.log.push(
      `window: light ${day.light.toFixed(0)}, spread ${day.spread.toFixed(0)}, black ${(day.black * 100).toFixed(1)} %`,
    );
  }

  /** Pictures by day and at night. */
  async tones({ name, from: place }: Way): Promise<void> {
    const day = tonesOf(await this.#seen(place, DAY));
    if (!this.#isWorld(name, day)) await this.#keep(`${name}-day`);
    const night = tonesOf(await this.#seen(place, NIGHT));
    if (night.light * BRIGHTER > day.light) {
      this.problems.push(`${name}: the night is as bright as the day`);
      await this.#keep(`${name}-night`);
    }
    this.log.push(
      `${name}: light ${day.light.toFixed(0)} by day and ${night.light.toFixed(0)} at night, spread ${day.spread.toFixed(0)}, black ${(day.black * 100).toFixed(1)} %`,
    );
  }

  /** Goes on in small steps, and then comes back from elsewhere. */
  async steps({ name, from: place, long }: Way): Promise<void> {
    const since = Date.now();
    const pictures: Squares[] = [];
    for (let i = 0; i * STEP <= long; i++) {
      if (i >= LEAST && Date.now() - since > MOST) break;
      pictures.push(await this.#seen(ahead(place, i * STEP)));
    }
    const pace = (Date.now() - since) / pictures.length;
    const jump = await this.#jump(name, place, jumps(pictures));
    const flicker = worstOf(flickers(pictures));
    if (flicker.by >= FLICKER) {
      this.problems.push(`${name}: something flickers ${told(flicker)}`);
      for (const step of [-1, 0, 1]) {
        await this.#keepAt(ahead(place, (flicker.at + step) * STEP), name);
      }
    }
    await this.#seen(ahead(place, -FAR));
    const back = difference(pictures[0] as Squares, await this.#seen(place));
    if (back.by > SAME) {
      this.problems.push(
        `${name}: whoever comes back finds something changed ${told(back)}`,
      );
      await this.#keep(`${name}-again`);
    }
    this.log.push(
      `${name}: ${pictures.length} pictures of ${pace.toFixed(0)} ms, the largest jump ${jump.toFixed(1)}, flicker ${flicker.by.toFixed(1)}, back again ${back.by.toFixed(1)}`,
    );
  }

  /** Looks closer at the steps that stand out. What passes close by changes much in a step, but little in a small part of it. Something that jumps does so within the smallest one. Gives the largest jump. */
  async #jump(
    name: string,
    place: Place,
    spots: readonly Spot[],
  ): Promise<number> {
    let largest = 0;
    const some = spots
      .filter(({ by }) => by >= JUMP / 2)
      .toSorted((a, b) => b.by - a.by)
      .slice(0, LOOKS);
    for (const spot of some) {
      let [from, to] = [spot.at, spot.at + 1];
      let before = await this.#seen(ahead(place, from * STEP));
      let after = await this.#seen(ahead(place, to * STEP));
      for (let i = 0; i < HALVES; i++) {
        const middle = (from + to) / 2;
        const between = await this.#seen(ahead(place, middle * STEP));
        const isFirst =
          changeAt(before, between, spot) > changeAt(between, after, spot);
        if (isFirst) [to, after] = [middle, between];
        else [from, before] = [middle, between];
      }
      const by = changeAt(before, after, spot);
      largest = Math.max(largest, by);
      if (by < JUMP) continue;
      this.problems.push(
        `${name}: something jumps ${told({ ...spot, by })}, ${(from * STEP).toFixed(3)} m on`,
      );
      for (const at of [from, to]) {
        await this.#keepAt(ahead(place, at * STEP), name);
      }
    }
    return largest;
  }

  async #keepAt(place: Place, name: string): Promise<void> {
    await this.#seen(place);
    const count = String(this.pictures.length).padStart(2, "0");
    await this.#keep(`${count}-${name}`);
  }

  /** Waits until something holds, and says how it went. */
  async #until(
    what: string,
    holds: () => Promise<boolean>,
    most = SOON,
  ): Promise<boolean> {
    const since = Date.now();
    while (Date.now() - since < most) {
      if (await holds()) {
        const seconds = ((Date.now() - since) / 1000).toFixed(1);
        this.log.push(`${what} after ${seconds} s`);
        return true;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    this.problems.push(`not after ${most / 1000} s: ${what}`);
    await this.#keep(what.replaceAll(/\W+/g, "-"));
    return false;
  }

  /** A key as somebody presses it, or lets go of it. */
  async #key(type: "keyDown" | "keyUp", key: string): Promise<void> {
    await this.#window.webContents.debugger.sendCommand(
      "Input.dispatchKeyEvent",
      {
        type,
        key,
        ...(type === "keyDown" && key.length === 1 ? { text: key } : {}),
      },
    );
  }
  async #press(key: string): Promise<void> {
    await this.#key("keyDown", key);
    await this.#key("keyUp", key);
  }
  /** The first or second click on a spot of the window, in its middle and so far down. */
  async #click(count: number, down = 0.5): Promise<void> {
    const [width = 0, height = 0] = this.#window.getContentSize();
    for (const type of ["mousePressed", "mouseReleased"]) {
      await this.#window.webContents.debugger.sendCommand(
        "Input.dispatchMouseEvent",
        {
          type,
          x: width / 2,
          y: height * down,
          button: "left",
          clickCount: count,
        },
      );
    }
  }

  #state(): Promise<string> {
    return this.#ask<string>("state()");
  }
  /** What is on the canvas while something is open, or while somebody walks. */
  async #canvas(): Promise<Squares> {
    const { columns, rows } = SHEET;
    const small = nativeImage
      .createFromBuffer(pngOf(await this.#ask<string>("picture()")))
      .resize({ width: columns, height: rows, quality: "best" })
      .toBitmap();
    const colors = Array.from(small).filter((_, i) => i % 4 !== 3);
    return { columns, rows, colors };
  }

  /** Opens something and leaves it again, and looks each time whether that can be seen. */
  async #opens(
    what: string,
    state: string,
    open: () => Promise<void>,
    most = SOON,
  ): Promise<void> {
    const shows = async (is: string, before: Squares): Promise<boolean> =>
      (await this.#state()) === is &&
      difference(before, await this.#canvas()).by > SEEN;
    const land = await this.#canvas();
    await open();
    await this.#until(`${what} opens`, () => shows(state, land), most);
    const opened = await this.#canvas();
    await this.#press("Escape");
    await this.#until(`one walks on after ${what}`, () =>
      shows("walking", opened),
    );
  }

  /** What somebody does with keys and clicks, before a building. */
  async hands(way: Way): Promise<void> {
    const { debugger: hand } = this.#window.webContents;
    hand.attach();
    // A hidden window has no focus, and would hear no key.
    await hand.sendCommand("Emulation.setFocusEmulationEnabled", {
      enabled: true,
    });
    const open = ahead(way.from, Math.max(0, way.long - ROOM));
    const before = ahead(way.from, way.long);
    await this.#ask(`holdAt(${DAY})`);
    await this.#ask(`arrive(${JSON.stringify(open)})`);
    const far = async (from: Place): Promise<number> => {
      const { x, z } = await this.#ask<Place>("where()");
      return Math.hypot(x - from.x, z - from.z);
    };
    await this.#key("keyDown", "w");
    await this.#until("a key walks on", async () => (await far(open)) > 1);
    await this.#key("keyUp", "w");

    await this.#ask(`arrive(${JSON.stringify(open)})`);
    await this.#click(1, GROUND);
    await this.#until(
      "a click on the ground walks there",
      async () => (await far(open)) > 1,
    );
    await this.#ask(`arrive(${JSON.stringify(before)})`);
    await this.#opens("the code of a building", "code", async () => {
      await this.#click(1);
      await this.#click(2);
    });
    await this.#opens("the search", "search", () => this.#press("/"));
    await this.#opens("the map", "map", () => this.#press("m"), MAP);
  }
}

/** Looks at the open world of a window once, where a program draws and a walk would take hours. */
export async function lookOnce(window: BrowserWindow): Promise<Walked> {
  const walk = new Walk(window);
  await walk.window();
  return walk;
}

/** Walks through the open world of a window. */
export async function walkThrough(window: BrowserWindow): Promise<Walked> {
  const walk = new Walk(window);
  const ways = await walk.walks();
  for (const way of ways) {
    const { x, z, yaw } = way.from;
    const [px, pz, toward] = [x, z, yaw].map((v) => v.toFixed(2));
    walk.log.push(
      `${way.name}: ${way.long} m from ${px}, ${pz}, toward ${toward}`,
    );
    await walk.tones(way);
    await walk.steps(way);
  }
  const toBuilding = ways.at(1);
  if (toBuilding === undefined) throw new Error("This world has no building.");
  await walk.hands(toBuilding);
  return walk;
}
