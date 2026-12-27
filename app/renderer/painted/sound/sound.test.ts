import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Sheet } from "../../../builder/earshot.ts";
import { GUSTS } from "./gust.ts";
import type { Moment, Walks } from "./moment.ts";
import type { Places } from "./places.ts";
import { Sound } from "./sound.ts";

const EMPTY: Sheet = { step: 40, side: 2, data: new Uint8Array(4) };
const NONE = new Float32Array();
/** Plain grass, on which nothing stands. */
const LAND: Places = {
  half: 20,
  under: EMPTY,
  crowns: EMPTY,
  health: EMPTY,
  weight: EMPTY,
  open: EMPTY,
  toward: EMPTY,
  lists: {
    houses: NONE,
    trees: NONE,
    brooks: NONE,
    shores: NONE,
    coast: NONE,
    gates: NONE,
  },
};
const STANDS: Walks = {
  x: 0,
  z: 0,
  pace: [0, 0],
  rise: 0,
  steps: 0,
  strokes: 0,
  floats: 0,
  swims: 0,
  on: 0,
  time: 0,
};

/** What reaches the loudspeaker, and what the page has kept. */
let master = 0;
let state = "running";
let isHidden = false;
let onVisibility: (() => void) | undefined;
const kept = new Map<string, string>();
const started: number[] = [];

class Param {
  value = 0;
  setValueAtTime(): void {}
  setTargetAtTime(): void {}
}
class Node {
  readonly gain = new Param();
  readonly pan = new Param();
  readonly frequency = new Param();
  connect(to: unknown): void {
    if (to !== "loudspeaker") return;
    this.gain.setTargetAtTime = (value?: number): void => {
      master = value ?? 0;
    };
  }
  disconnect(): void {}
  addEventListener(): void {}
  start(when = 0): void {
    started.push(when);
  }
}
class Context {
  readonly currentTime = 0;
  readonly sampleRate = 24_000;
  readonly destination = "loudspeaker";
  get state(): string {
    return state;
  }
  async suspend(): Promise<void> {
    state = "suspended";
  }
  async resume(): Promise<void> {
    state = "running";
  }
  async decodeAudioData(): Promise<unknown> {
    return new Sample();
  }
}
class Sample {
  readonly sampleRate = 24_000;
  readonly length = 200_000;
  readonly #data = new Float32Array(this.length);
  getChannelData(): Float32Array {
    return this.#data;
  }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  master = 0;
  state = "running";
  isHidden = false;
  kept.clear();
  started.length = 0;
  for (const name of [
    "GainNode",
    "StereoPannerNode",
    "BiquadFilterNode",
    "ConvolverNode",
    "AudioBufferSourceNode",
  ]) {
    vi.stubGlobal(name, Node);
  }
  vi.stubGlobal("AudioBuffer", Sample);
  vi.stubGlobal("AudioContext", Context);
  vi.stubGlobal("OfflineAudioContext", Context);
  vi.stubGlobal("fetch", async () => new Response(new Uint8Array(1)));
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
  });
  vi.stubGlobal("document", {
    get hidden() {
      return isHidden;
    },
    addEventListener: (_: string, listener: () => void) => {
      onVisibility = listener;
    },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const sound = (): Sound =>
  new Sound({ places: LAND, gusts: new Uint8Array(GUSTS * GUSTS), seed: 1 });
const step: Moment = {
  was: { ...STANDS, steps: 0.9 },
  now: { ...STANDS, steps: 1.1 },
  yaw: 0,
  time: 0,
  hour: 12,
  dt: 1 / 60,
  deep: () => 0,
};
/** How many recordings a step on the page begins. */
const stepsHeard = (own: Sound): number => {
  const before = started.length;
  own.frame(step);
  return started.length - before;
};
const isHeard = (): boolean => master === 1 && state === "running";

it("is silent until somebody has entered the world", async () => {
  const own = sound();
  expect(state).toBe("suspended");
  expect(stepsHeard(own)).toBe(0);
  expect(isHeard()).toBe(false);
  await own.enter();
  expect(isHeard()).toBe(true);
  expect(stepsHeard(own)).toBeGreaterThan(0);
});

it("is silent while nobody can see the window", async () => {
  const own = sound();
  await own.enter();
  isHidden = true;
  onVisibility?.();
  vi.runAllTimers();
  expect(master).toBe(0);
  expect(state).toBe("suspended");
  expect(stepsHeard(own)).toBe(0);
  isHidden = false;
  onVisibility?.();
  expect(isHeard()).toBe(true);
});

it("fades out whole when it is turned off, on and off again quickly", async () => {
  const own = sound();
  await own.enter();
  own.silence();
  vi.advanceTimersByTime(150);
  own.silence();
  vi.advanceTimersByTime(180);
  own.silence();
  // The first rest would have come now.
  vi.advanceTimersByTime(100);
  expect(state).toBe("running");
  vi.advanceTimersByTime(300);
  expect(state).toBe("suspended");
});

it("goes on without a break when the land becomes another", async () => {
  const own = sound();
  await own.enter();
  own.frame({ ...step, was: STANDS, now: STANDS });
  const running = started.length;
  own.turnTo({ ...LAND, half: 40 });
  for (let beat = 0; beat < 60; beat++) {
    own.frame({ ...step, was: STANDS, now: STANDS });
  }
  expect(started).toHaveLength(running);
  expect(isHeard()).toBe(true);
  expect(stepsHeard(own)).toBeGreaterThan(0);
});

it("stays silent on the next visit once somebody has silenced it", async () => {
  const first = sound();
  await first.enter();
  first.silence();
  expect(master).toBe(0);
  const next = sound();
  await next.enter();
  expect(isHeard()).toBe(false);
  expect(stepsHeard(next)).toBe(0);
  next.silence();
  expect(isHeard()).toBe(true);
});

it("stays silent for somebody who had turned an earlier Gaia all the way down, until they want to hear it", async () => {
  kept.set("gaia.sound", JSON.stringify({ music: 0, world: 0 }));
  const own = sound();
  await own.enter();
  expect(isHeard()).toBe(false);
  own.silence();
  const next = sound();
  await next.enter();
  expect(isHeard()).toBe(true);
});

it("is heard by somebody who had turned only the music down", async () => {
  kept.set("gaia.sound", JSON.stringify({ music: 0, world: 1 }));
  const own = sound();
  await own.enter();
  expect(isHeard()).toBe(true);
});

it("ignores malformed or null sound settings from an earlier Gaia", async () => {
  for (const raw of ["null", "{broken"]) {
    kept.set("gaia.sound", raw);
    const own = sound();
    await own.enter();
    expect(isHeard()).toBe(true);
  }
});
