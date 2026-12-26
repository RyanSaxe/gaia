import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { WorldRecord } from "../../builder/records.ts";
import { type Heard, heardIn, placesIn } from "./heard.ts";
import type { Moment, Walks } from "./sound/moment.ts";
import type { Places } from "./sound/places.ts";

/** What goes wrong with the loudspeaker. */
let fails: "enter" | "frame" | "making" | undefined;
const failAt = (step: typeof fails): void => {
  if (fails === step) throw new Error(`no ${step}`);
};
vi.mock("./sound/sound.ts", () => ({
  Sound: class {
    constructor() {
      failAt("making");
    }
    async enter(): Promise<void> {
      failAt("enter");
    }
    frame(): void {
      failAt("frame");
    }
    silence(): void {}
  },
}));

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
const MOMENT: Moment = {
  was: STANDS,
  now: STANDS,
  yaw: 0,
  time: 0,
  hour: 10,
  dt: 0.016,
  deep: () => 0,
};

let says: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  says = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

const PLACES = { type: "earshot" } as WorldRecord & Places;
const heard = (places?: Places): Heard => heardIn(places, new Uint8Array(), 7);

it.each(["making", "enter", "frame"] as const)(
  "a walk goes on when the sound fails at %s, which is said once",
  async (step) => {
    fails = step;
    const sound = heard(PLACES);
    sound.enter();
    for (let beat = 0; beat < 3; beat++) sound.frame(MOMENT);
    sound.silence();
    await Promise.resolve();
    expect(says).toHaveBeenCalledOnce();
    expect(says).toHaveBeenCalledWith(expect.stringContaining(`no ${step}`));
  },
);

it("a world says what is heard where in a file of its own", async () => {
  const asked: string[] = [];
  const read = async (file: string): Promise<readonly WorldRecord[]> => {
    asked.push(file);
    return [PLACES];
  };
  const files = ["w/land.0.bin.gz", "w/earshot.0.bin.gz"];
  expect(await placesIn(files, read)).toBe(PLACES);
  expect(asked).toEqual(["w/earshot.0.bin.gz"]);
});

it("a walk goes on in a world whose file for the ear can't be read", async () => {
  fails = undefined;
  const places = await placesIn(["w/earshot.0.bin.gz"], () =>
    Promise.reject(new Error("no file")),
  );
  const sound = heard(places);
  sound.enter();
  sound.frame(MOMENT);
  expect(says).toHaveBeenCalledOnce();
});
