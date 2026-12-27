// The sound of a painted world on the page. Nothing is heard before a person has
// entered the world, while the window can't be seen, or once somebody has silenced it.

import { drawsFrom } from "@gaia/numbers";
import { Ear } from "./ear.ts";
import type { Gusts } from "./gust.ts";
import type { Moment } from "./moment.ts";
import type { Places } from "./places.ts";
import { Player } from "./player.ts";
import { RECORDED, loadRecordings } from "./recordings.ts";

export interface SoundOf {
  readonly places: Places;
  readonly gusts: Gusts;
  /** The seed of the world. */
  readonly seed: number;
}

/** Where a person's choice is kept for the next visit. */
const KEPT = "gaia.painted.silence";
/** Where an earlier page kept how loud its music and its world were, each from 0 to 1. */
const LEVELS_BEFORE = "gaia.sound";
function wasSilent(): boolean {
  const kept = localStorage.getItem(KEPT);
  if (kept !== null) return kept === "true";
  try {
    const before = JSON.parse(
      localStorage.getItem(LEVELS_BEFORE) ?? "null",
    ) as { music?: unknown; world?: unknown } | null;
    return before?.music === 0 && before.world === 0;
  } catch {
    return false;
  }
}
const keep = (isSilent: boolean): void =>
  localStorage.setItem(KEPT, String(isSilent));

/** The sound comes in over so many seconds when a person enters, and goes and comes back over so many later. */
const ENTERS = 3;
const TURNS = 0.25;
/** The device is let go a little after the last sound, in milliseconds. */
const RESTS = 100;

/** Make it while the world is still loading: making an audio context stops the page for almost a tenth of a second. */
export class Sound {
  readonly #ctx = new AudioContext({ latencyHint: "interactive" });
  readonly #master = new GainNode(this.#ctx, { gain: 0 });
  readonly #earIn: (places: Places) => Ear;
  #ear: Ear;
  readonly #player: Promise<Player>;
  #plays: Player | undefined;
  #isSilent = wasSilent();
  #rest: ReturnType<typeof setTimeout> | undefined;

  constructor({ places, gusts, seed }: SoundOf) {
    this.#master.connect(this.#ctx.destination);
    // Electron would let it run at once.
    void this.#ctx.suspend();
    const world = { gusts, recorded: RECORDED, random: drawsFrom(seed) };
    this.#earIn = (own): Ear => new Ear({ ...world, places: own });
    this.#ear = this.#earIn(places);
    this.#player = loadRecordings().then(
      (recordings) => new Player(this.#ctx, recordings, this.#master),
    );
    // Whoever enters is told if it fails. Until then nobody waits for it.
    this.#player.catch(() => {});
    document.addEventListener("visibilitychange", () => this.#settle(TURNS));
  }

  /** A person stands in the world. The sound comes in with whatever is true at that moment. */
  async enter(): Promise<void> {
    this.#plays = await this.#player;
    this.#settle(ENTERS);
  }

  /** Call it once a frame. */
  frame(moment: Moment): void {
    if (this.#plays === undefined || !this.#isOn) return;
    if (this.#ctx.state === "running") this.#ear.hear(moment, this.#plays);
  }

  /** The land becomes another. The player stays, so whatever sounds glides over to what the new ear hears. */
  turnTo(places: Places): void {
    this.#ear = this.#earIn(places);
  }

  /** Turns the sound off, and on again. */
  silence(): void {
    this.#isSilent = !this.#isSilent;
    keep(this.#isSilent);
    this.#settle(TURNS);
  }

  get #isOn(): boolean {
    return this.#plays !== undefined && !this.#isSilent && !document.hidden;
  }

  /** The one place that decides whether anything is heard. */
  #settle(seconds: number): void {
    const { currentTime } = this.#ctx;
    const isOn = this.#isOn;
    clearTimeout(this.#rest);
    this.#master.gain.setTargetAtTime(isOn ? 1 : 0, currentTime, seconds / 3);
    if (isOn) {
      void this.#ctx.resume();
      return;
    }
    this.#rest = setTimeout(
      () => void this.#ctx.suspend(),
      seconds * 1000 + RESTS,
    );
  }
}
