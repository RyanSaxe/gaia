import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type {
  FromRenderer,
  StartOffer,
  ToRenderer,
} from "../../world-service/protocol.ts";
import { Before, type StartAsks, type StartFoyer } from "./before.ts";

/** What stands on the page, and what is said there. */
let stands: string[] = [];
let line: string | undefined;
let offers: StartOffer[] = [];
let asks: StartAsks | undefined;
let sent: FromRenderer[] = [];
let hear: (message: ToRenderer) => void = () => {};

const room = (
  name: string,
): {
  readonly say: (said: string | undefined) => void;
  readonly leave: () => void;
} => {
  stands.push(name);
  return {
    say: (said): void => void (line = said),
    leave: (): void => void stands.splice(stands.indexOf(name), 1),
  };
};
const page = (): Before =>
  new Before({
    service: {
      send: (message) => void sent.push(message),
      on: (listener) => {
        hear = listener;
        return (): void => void (hear = (): void => {});
      },
    },
    waitingRoom: () => room("painter's room"),
    startRoom: (own): StartFoyer => {
      asks = own;
      return {
        ...room("start room"),
        show: (offer): void => void offers.push(offer),
      };
    },
  });
const start = (offer: Partial<StartOffer> = {}): void =>
  hear({ type: "world.start", offer: { recent: [], ...offer } });
const engine = (state: "connected" | "restarting"): void =>
  hear({
    type: "engine.status",
    status: { state, version: "1", attempt: 1 } as Extract<
      ToRenderer,
      { type: "engine.status" }
    >["status"],
  });

beforeEach(() => {
  vi.useFakeTimers();
  [stands, offers, sent, line, asks] = [[], [], [], undefined, undefined];
});
afterEach(() => {
  vi.useRealTimers();
});

it("whoever has a world already chosen never sees the start room", () => {
  const before = page();
  expect(stands).toEqual(["painter's room"]);
  before.over();
  expect(stands).toEqual([]);
});

it("whoever chooses a world waits for it, and chooses again when it can't be reached", () => {
  page();
  start();
  expect(stands).toEqual(["start room"]);
  const place = { address: "github.com/a/b" };
  asks?.choose(place);
  expect(sent).toEqual([{ type: "world.choose", place }]);
  expect(stands).toEqual(["painter's room"]);
  const refused = { address: "github.com/a/b", why: "missing" } as const;
  start({ refused });
  expect(stands).toEqual(["start room"]);
  expect(offers.at(-1)?.refused).toEqual(refused);
});

it("only the first choice counts while the start room leaves", () => {
  page();
  start();
  asks?.choose({ address: "github.com/a/b" });
  asks?.choose({ address: "github.com/a/c" });
  expect(sent).toHaveLength(1);
  expect(stands).toEqual(["painter's room"]);
});

it("the start room stays while its offer changes", () => {
  page();
  start();
  start({ gone: "/code" });
  expect(stands).toEqual(["start room"]);
  expect(offers).toHaveLength(2);
});

it("whoever waits is told when the engine stays away, but not of a short break", () => {
  page();
  engine("restarting");
  vi.advanceTimersByTime(500);
  engine("connected");
  vi.advanceTimersByTime(30_000);
  expect(line).toBeUndefined();
  engine("restarting");
  vi.advanceTimersByTime(1500);
  engine("restarting");
  vi.advanceTimersByTime(600);
  expect(line).toMatch(/still starting/);
  line = undefined;
  start();
  expect(line).toMatch(/still starting/);
  vi.advanceTimersByTime(18_000);
  expect(line).toMatch(/longer/);
  engine("connected");
  expect(line).toBeUndefined();
});

it("nothing is said to somebody who walks", () => {
  const before = page();
  engine("restarting");
  before.over();
  vi.advanceTimersByTime(30_000);
  expect(line).toBeUndefined();
  start();
  expect(stands).toEqual([]);
});
