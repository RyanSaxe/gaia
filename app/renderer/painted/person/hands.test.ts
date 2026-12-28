import { afterEach, describe, expect, it } from "vitest";
import type { Seen } from "../arrive/seen.ts";
import { type Ground, LEVEL } from "../easel/furniture.ts";
import { HeldKeys } from "../easel/held.ts";
import {
  type Cover,
  type HourLight,
  type Land,
  type OwnEasel,
  Owner,
  type Place,
} from "../easel/owner.ts";
import type { CodeView, Entry, Piece } from "../easel/piece.ts";
import { Chart } from "../go/chart.ts";
import type { Target } from "../go/pick.ts";
import { Trip } from "../go/trip.ts";
import { DRAG_DEADZONE, listen } from "./hands.ts";
import { Person, type PersonGround } from "./person.ts";

class TargetBus {
  readonly #listeners = new Map<string, ((event: unknown) => void)[]>();
  addEventListener(type: string, listener: (event: unknown) => void): void {
    const own = this.#listeners.get(type) ?? [];
    own.push(listener);
    this.#listeners.set(type, own);
  }
  emit(type: string, event: unknown): void {
    for (const listener of this.#listeners.get(type) ?? []) listener(event);
  }
  setPointerCapture(): void {}
}

const FLAT_GROUND: PersonGround = {
  floor: () => 0,
  water: () => undefined,
  adrift: () => -1,
  beyond: () => -1,
  clear: (x, z) => ({ x, z, lift: 0 }),
  wall: (x, z) => ({ x, z }),
  isWalled: () => false,
  prepare: () => {},
  ready: () => {},
};

const TREE_ID = "def:tree";
const TREE: Target = {
  id: TREE_ID,
  kind: "tree",
  stature: "crown",
  x: 10,
  z: -15,
  turn: 0,
  scale: 1,
  radius: 1.5,
  height: 7,
  solids: [],
};

const NOTHING_SEEN: Seen = {
  width: 0,
  height: 0,
  colors: new Float32Array(),
  kinds: new Uint8Array(),
  distances: new Float32Array(),
};

const pointer = (
  clientX: number,
  clientY: number,
  pointerId = 1,
): PointerEvent =>
  ({
    isPrimary: true,
    button: 0,
    pointerId,
    clientX,
    clientY,
    pointerType: "mouse",
    target: { style: {} },
  }) as unknown as PointerEvent;

const originalWindow = globalThis.window;

afterEach(() => {
  if (originalWindow === undefined) {
    Reflect.deleteProperty(globalThis, "window");
  } else {
    Object.defineProperty(globalThis, "window", {
      value: originalWindow,
      configurable: true,
      writable: true,
    });
  }
});

function installWindow(): TargetBus {
  const win = new TargetBus();
  Object.assign(win, { innerWidth: 1000, innerHeight: 1000 });
  Object.defineProperty(globalThis, "window", {
    value: win,
    configurable: true,
    writable: true,
  });
  return win;
}

describe("pointer drag deadzone and double-click stability", () => {
  it("does not call drag() for pointer movement under 6 px", () => {
    const win = installWindow();
    const canvas = new TargetBus();
    const drags: [number, number][] = [];
    const holds: boolean[] = [];
    const owner = {
      is: "walking" as const,
      key: (): boolean => false,
      release: (): void => {},
      forget: (): void => {},
      pointer: (): boolean => false,
    };
    const person = {
      hold: (down: boolean): void => void holds.push(down),
      drag: (dx: number, dy: number): void => void drags.push([dx, dy]),
    } as unknown as Person;

    listen({
      canvas: canvas as unknown as HTMLCanvasElement,
      owner,
      person,
      keys: new HeldKeys(),
    });

    canvas.emit("pointerdown", pointer(200, 300));
    canvas.emit("pointermove", pointer(203, 302));
    canvas.emit("pointermove", pointer(204, 303));
    canvas.emit("pointermove", pointer(196, 303));
    win.emit("pointerup", pointer(201, 299));

    expect(drags).toEqual([]);
    expect(holds).toEqual([]);

    // Moving >= 6 px engages dragging and rotates the view.
    canvas.emit("pointerdown", pointer(200, 300));
    canvas.emit("pointermove", pointer(200 + DRAG_DEADZONE, 300));
    canvas.emit("pointermove", pointer(200 + DRAG_DEADZONE + 5, 304));
    win.emit("pointerup", pointer(200 + DRAG_DEADZONE + 5, 304));

    expect(holds).toEqual([true, false]);
    expect(drags).toEqual([
      [DRAG_DEADZONE, 0],
      [5, 4],
    ]);
  });

  it("double-clicking a building/tree with tremor opens code with 0 rad yaw change and 0 m walk displacement", () => {
    const win = installWindow();
    const canvas = new TargetBus();
    const keys = new HeldKeys();
    const person = new Person(
      FLAT_GROUND,
      { x: 0, z: 0, yaw: 0 },
      { keys, isCalm: (): boolean => true },
    );
    const chart = new Chart(FLAT_GROUND, () => true);
    let now = 0;
    const landSurroundings = {
      chart,
      targets: [TREE],
      doors: new Map(),
      floor: (): number => 0,
    };
    const opened: CodeView[] = [];
    const codePiece: Piece<"code"> = {
      view: undefined,
      open(view): void {
        opened.push(view);
      },
      close(): void {},
      shot: () => undefined,
      back: () => false,
      key: () => false,
      pointer: () => false,
    };
    const easel = {
      board: { form: 1.7, small: 1.7, frame: 20 },
      isStale: false,
      size: () => ({ width: 1000, height: 1000 }),
      opening: () => ({ left: 0.2, right: 0.8, top: 0.1, bottom: 0.9 }),
      besideOpening: () => undefined,
      hang: () => {},
      keep: () => {},
      stand: () => {},
      beside: () => {},
      focus: () => {},
      rest: () => {},
    } as unknown as OwnEasel;
    const treeEntry: Entry = {
      is: "code",
      view: { path: "src/tree.ts", thing: TREE_ID },
    };
    const land: Land = {
      hold: (isStill) => {
        if (isStill) person.halt();
      },
      pick: () => treeEntry,
      touch: () => {
        person.trip = new Trip(person, TREE, {
          land: landSurroundings,
          clock: (): number => now,
        });
        return treeEntry;
      },
      hurry: () => {},
      hover: () => {},
      find: (): Iterator<void, Place | undefined> => ({
        next: (): IteratorResult<void, Place | undefined> => ({
          done: true,
          value: undefined,
        }),
      }),
      mayStay: () => true,
      prepare: (place: Place) => place,
      tend: () => true,
      draw: () => {},
      look: async () => NOTHING_SEEN,
      arrive: () => {},
      ground: (): Ground => LEVEL,
      light: (): HourLight => [1, 1, 1],
      isCalm: () => true,
      silence: () => {},
    };
    const owner = new Owner({
      land,
      easel,
      clock: (): number => now,
      cover: (): Cover => ({}) as Cover,
    });
    owner.plug("code", codePiece);
    listen({
      canvas: canvas as unknown as HTMLCanvasElement,
      owner,
      person,
      keys,
    });

    const startYaw = person.yaw;
    const startPos = { x: person.walker.x, z: person.walker.z };

    // Click 1 with a 3 px hand tremor while button is down.
    canvas.emit("pointerdown", pointer(400, 400));
    now += 20;
    canvas.emit("pointermove", pointer(403, 401));
    now += 20;
    win.emit("pointerup", pointer(403, 401));

    // Simulate 110 ms of real walking frames between click 1 and click 2.
    for (let i = 0; i < 7; i++) {
      now += 16;
      owner.frame(now);
      person.goOn(1 / 60);
    }

    // Click 2 with a 2 px hand tremor.
    canvas.emit("pointerdown", pointer(402, 401));
    now += 20;
    canvas.emit("pointermove", pointer(404, 400));
    now += 20;
    win.emit("pointerup", pointer(404, 400));

    expect(owner.is).toBe("code");
    expect(opened).toEqual([{ path: "src/tree.ts", thing: TREE_ID }]);
    expect(person.yaw - startYaw).toBe(0);
    expect(
      Math.hypot(person.walker.x - startPos.x, person.walker.z - startPos.z),
    ).toBe(0);
  });
});
