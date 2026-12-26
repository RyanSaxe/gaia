// Water that never stops: brooks, the lake and the sea. Each is one long sound, so the
// few nearest points of it speak for all the others.

import { smooth, totalOf } from "@gaia/numbers";
import { type Places, nearIn } from "./places.ts";
import {
  type Carries,
  type Heard,
  type Listener,
  hear,
  times,
} from "./space.ts";

interface Water {
  readonly carries: Carries;
  /** How far it is heard, in meters. */
  readonly reach: number;
  readonly voices: number;
}
export const WATERS = {
  brook: {
    reach: 70,
    voices: 4,
    carries: {
      home: 2.2,
      falls: 1.25,
      dulls: [6, 55],
      answer: 0.1,
      round: (far): number => 0.3 * (1 - smooth(1, 5, far)),
    },
  },
  lake: {
    reach: 60,
    voices: 2,
    carries: {
      home: 6,
      falls: 1.3,
      dulls: [8, 60],
      answer: 0,
      round: (far): number => 0.45 * (1 - smooth(10, 40, far)),
    },
  },
  sea: {
    reach: 220,
    voices: 2,
    carries: {
      home: 9,
      falls: 1.3,
      dulls: [15, 200],
      answer: 0,
      round: (far): number => 0.3 * (1 - smooth(10, 60, far)),
    },
  },
} as const satisfies Record<string, Water>;
export type WaterKind = keyof typeof WATERS;
export const WATER_KINDS = Object.keys(WATERS) as readonly WaterKind[];
/** How each voice of each water sounds now. */
export type Running = Readonly<
  Record<WaterKind, readonly (Heard | undefined)[]>
>;

/** How long a voice takes to leave one point and come up at another, in seconds. */
const MOVES = 0.5;

/** A point of a water that is in reach. */
interface Near {
  readonly n: number;
  readonly heard: Heard;
}
interface Voice {
  /** Its point, or undefined while it moves. */
  point: number | undefined;
  /** When it may speak again. */
  from: number;
}
const powerOf = (all: readonly Near[]): number =>
  totalOf(all.map(({ heard }) => heard.level ** 2));

/** Follows a water through its points. A voice stays at its point as long as that is among the nearest, and it is silent while it moves to another. The others speak for it meanwhile, so the last one that speaks stays until another does. */
class Flow {
  readonly #points: Float32Array;
  readonly #water: Water;
  readonly #near: (x: number, z: number) => number[];
  readonly #voices: Voice[];

  constructor(points: Float32Array, water: Water) {
    this.#points = points;
    this.#water = water;
    this.#near = nearIn(points, 2, water.reach);
    this.#voices = Array.from({ length: water.voices }, () => ({
      point: undefined,
      from: 0,
    }));
  }

  /** All its points in reach, the loudest first. */
  #heard(listener: Listener): Near[] {
    return this.#near(listener.x, listener.z)
      .map((n) => {
        const x = this.#points[2 * n] as number;
        const z = this.#points[2 * n + 1] as number;
        return { n, heard: hear(listener, x, z, this.#water.carries) };
      })
      .toSorted((a, b) => b.heard.level - a.heard.level);
  }

  /** Whether nobody would speak for the water if this voice moved now. */
  #isAlone(voice: Voice, all: readonly Near[]): boolean {
    const speaks = ({ point }: Voice): boolean =>
      all.some(({ n }) => n === point);
    const others = this.#voices.filter((other) => other !== voice);
    return speaks(voice) && !others.some(speaks);
  }

  #move(all: readonly Near[], now: number): void {
    const { voices } = this.#water;
    const isHeld = (n: number): boolean =>
      this.#voices.some(({ point }) => point === n);
    const first = all.slice(0, voices);
    for (const voice of this.#voices) {
      if (voice.point !== undefined || now < voice.from) continue;
      voice.point = first.find(({ n }) => !isHeld(n))?.n;
    }
    const kept = new Set(all.slice(0, voices + 1).map(({ n }) => n));
    for (const voice of this.#voices) {
      if (voice.point === undefined || kept.has(voice.point)) continue;
      if (this.#isAlone(voice, all)) continue;
      voice.point = undefined;
      voice.from = now + MOVES;
    }
  }

  at(listener: Listener, now: number): (Heard | undefined)[] {
    const all = this.#heard(listener);
    this.#move(all, now);
    const points = this.#voices.map(({ point }) =>
      all.find(({ n }) => n === point),
    );
    const speaks = points.filter((near) => near !== undefined);
    const fill = Math.sqrt(powerOf(all) / (powerOf(speaks) || 1));
    return points.map((near) => near && times(near.heard, fill));
  }
}

/** All waters of a world. */
export class Flows {
  readonly #flows: Readonly<Record<WaterKind, Flow>>;

  constructor({ lists }: Pick<Places, "lists">) {
    this.#flows = {
      brook: new Flow(lists.brooks, WATERS.brook),
      lake: new Flow(lists.shores, WATERS.lake),
      sea: new Flow(lists.coast, WATERS.sea),
    };
  }

  at(listener: Listener, now: number): Running {
    const { brook, lake, sea } = this.#flows;
    return {
      brook: brook.at(listener, now),
      lake: lake.at(listener, now),
      sea: sea.at(listener, now),
    };
  }
}
