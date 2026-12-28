// The walk through an opened world: a person who goes on with every beat of the screen,
// and pictures of what they see as fast as the graphics chip keeps up.

import {
  type Camera,
  type Eye,
  type Dyes,
  type Lens,
  type Part,
  RINGS,
  cameraOf,
} from "@gaia/draw";
import { Day } from "@gaia/palettes";
import { Arrival } from "./arrival.ts";
import type { Frame } from "./arrive/last/view.ts";
import { Line } from "./beat/line.ts";
import { rest } from "./beat/rest.ts";
import { Screen, sizeOf } from "./beat/screen.ts";
import type { DayOrder, DyedGlimpse, Painter, Rings } from "./painter.ts";
import type { HeldKeys } from "./easel/held.ts";
import type { Owner } from "./easel/owner.ts";
import { Person, type Place } from "./person/person.ts";
import type { Moment, Walks } from "./sound/moment.ts";
import type { Ring } from "./walk/rings.ts";
import type { Underfoot } from "./walk/underfoot.ts";

/** What the eye sees through: the upright angle of the lens, and how near and far it reaches in meters. */
export const LENS: Pick<Lens, "far" | "near" | "upright"> = {
  upright: (34 * Math.PI) / 180,
  near: 0.08,
  far: 20_000,
};
/** The longest moment of a walk in seconds, however late a beat comes. */
const LONGEST = 0.05;
/** Milliseconds in which near things may be put on the chip: in a picture of a walk, and between two pictures while somebody waits to be set down. */
const LOADING = { walking: 2, waiting: 20 } as const;

/** The time of day on a clock, 0 to 24. */
export const hourOf = (now: Date): number =>
  now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;

/** The last rings that a person made in the water, the newest first. */
class Wake {
  readonly #at = new Float32Array(RINGS * 4);
  #count = 0;

  add({ x, z, strength }: Ring, time: number): void {
    this.#at.copyWithin(4, 0);
    this.#at.set([x, z, time, strength]);
    this.#count = Math.min(RINGS, this.#count + 1);
  }

  get rings(): Rings {
    return { uRing: this.#at, uRings: this.#count };
  }
}

export interface StrollOptions {
  readonly gl: WebGL2RenderingContext;
  readonly canvas: HTMLCanvasElement;
  readonly painter: Painter;
  readonly ground: Underfoot;
  readonly keys: HeldKeys;
  /** Asks whether the person wants an eye that never sways. */
  readonly isCalm: () => boolean;
  /** Is told of every beat, for the ear. */
  readonly heard: (moment: Moment) => void;
}

export class Stroll {
  readonly person: Person;
  readonly #canvas: HTMLCanvasElement;
  readonly #painter: Painter;
  readonly #screen: Screen;
  readonly #line: Line;
  readonly #ground: Underfoot;
  readonly #heard: (moment: Moment) => void;
  readonly #wake = new Wake();
  #owner: Pick<Owner, "frame" | "is" | "resize"> | undefined;
  readonly #day = new Day(hourOf(new Date()));
  /** The hour at which the clock is held, for a picture that has to come out the same. */
  #hour: number | undefined;
  /** Seconds that leaves and water have moved, and those by the last picture. */
  #time = 0;
  #paintedAt = 0;
  /** The next beat, and when the last one was. */
  #beat = 0;
  #last = 0;
  #painted = 0;
  /** True while the opening painting slides aside and the person leaps in: time and rendering go on, but walking physics wait. */
  #isEntering = false;

  constructor(options: StrollOptions) {
    const { gl, canvas, painter, ground, keys, isCalm, heard } = options;
    this.#canvas = canvas;
    this.#painter = painter;
    this.#ground = ground;
    this.#heard = heard;
    this.#screen = new Screen(sizeOf(canvas));
    this.#line = new Line(gl);
    const { start } = painter.world.land;
    this.person = new Person(ground, start, { keys, isCalm });
    this.#fit();
  }

  #fit(): void {
    const { width, height, fine } = this.#screen.size;
    this.#canvas.width = Math.max(1, Math.round(width * fine));
    this.#canvas.height = Math.max(1, Math.round(height * fine));
  }

  /** What the person sees through now. */
  get camera(): Camera {
    return this.cameraFrom(this.person.eye);
  }

  /** What somebody would see through with such an eye. */
  cameraFrom(eye: Eye, upright = LENS.upright): Camera {
    const { width, height } = this.#canvas;
    const { fine } = this.#screen.size;
    const lens = { ...LENS, upright, width, height, fine };
    return cameraOf(eye, lens, this.#painter.film.isTurned);
  }

  /** How many pictures were painted so far. */
  get painted(): number {
    return this.#painted;
  }

  /** Gets a place ready for somebody who comes there from afar. */
  arrivalAt(place: Place): Arrival {
    const { x, z } = place;
    const { width, height } = this.#canvas;
    return new Arrival({
      eye: this.person.eyeAt(place),
      load: () => this.#painter.world.ready({ x, z }, LOADING.waiting),
      shade: (eye) => this.#painter.approach(eye.at, this.#day),
      rehearse: (eye, { upright }): void => {
        this.#show(this.cameraFrom(eye, upright), 0);
      },
      lens: { ...LENS, width, height },
    });
  }

  /** Sets the person down at a place once all is ready there, and walks on. False when another place was asked for meanwhile. */
  async arrive(place: Place): Promise<boolean> {
    this.leave();
    const { style } = this.#canvas;
    style.visibility = "hidden";
    const arrival = this.arrivalAt(place);
    let isReady = arrival.step();
    while (isReady === undefined) {
      await rest();
      isReady = arrival.step();
    }
    if (!isReady) return false;
    this.person.standAt(place);
    style.visibility = "";
    this.begin();
    return true;
  }

  /** Stays where one is. A place that is still being made ready is given up. */
  stay(): void {
    this.#painter.world.stay();
  }

  /** Walks on until `leave`. */
  begin(): void {
    this.leave();
    this.#last = performance.now();
    this.#beat = requestAnimationFrame(this.#goOn);
  }

  leave(): void {
    cancelAnimationFrame(this.#beat);
  }

  /** Holds the clock at an hour, or lets it follow that of this computer again. */
  holdAt(hour: number | undefined): void {
    this.#hour = hour;
    this.#day.set(hour ?? hourOf(new Date()));
  }

  /** Holds walking physics during initial arrival while live rendering and world animation continue. */
  setEntering(active: boolean): void {
    this.#isEntering = active;
  }

  /** Whatever hangs on the easel. While something does, the land rests. */
  open(owner: Pick<Owner, "frame" | "is" | "resize">): void {
    this.#owner = owner;
  }

  get isWalking(): boolean {
    return this.#owner === undefined || this.#owner.is === "walking";
  }

  /** The hour of the day, 0 to 24. */
  get hour(): number {
    return this.#day.clock;
  }

  /** Paints the land from somewhere, while nobody walks. */
  paintFrom(eye: Eye): void {
    this.#show(this.cameraFrom(eye), 0);
  }

  /** Reads back a part of what one sees from somewhere, about so many spots of it. */
  async glimpseFrom(
    eye: Eye,
    part: Part,
    spots: number,
    dyes: Dyes,
  ): Promise<{ readonly glimpse: DyedGlimpse; readonly form: number }> {
    const { width, height } = this.#canvas;
    const [wide, high] = [part.right - part.left, part.bottom - part.top];
    const form = (wide * width) / (high * height);
    const across = Math.round(Math.sqrt(spots * form));
    const size = { width: across, height: Math.round(across / form) };
    const film = {
      width: Math.round((2 * size.width) / wide),
      height: Math.round((2 * size.height) / high),
      fine: 1,
    };
    const { isTurned } = this.#painter.film;
    const camera = cameraOf(eye, { ...LENS, ...film }, isTurned);
    const shot = { camera, moment: this.#day, time: this.#time };
    const spotted = { part, ...size };
    const glimpse = await this.#painter.glimpse(shot, spotted, dyes);
    return { glimpse, form: film.width / film.height };
  }

  /** The same at several hours, for the middle of the view that has such a frame. It rests after every step, so that no picture of the walk is late for it. */
  glimpsesAt(
    { eye, frame, spots }: { eye: Eye; frame: Frame; spots: number },
    day: Omit<DayOrder, "now">,
  ): Promise<DyedGlimpse[]> {
    const { upright, form } = frame;
    const width = Math.round(Math.sqrt(spots * form));
    const order = {
      eye,
      lens: { near: LENS.near, upright },
      width,
      height: Math.round(width / form),
      fine: 2,
    };
    return this.#painter.surveyDay(order, { ...day, now: this.#day });
  }

  /** Goes on with what comes near, and says whether the shadows are those of the hour. */
  tend(): boolean {
    const { camera } = this;
    this.#painter.world.follow(camera, LOADING.walking);
    return this.#painter.approach(camera.eye.at, this.#day);
  }

  readonly #goOn = (now: number): void => {
    // The first beat may be dated before the walk began.
    const passed = Math.max(0, (now - this.#last) / 1000);
    const seconds = Math.min(LONGEST, passed);
    this.#last = now;
    // The hour goes on behind the easel too.
    this.#day.advance(seconds);
    this.#day.set(this.#hour ?? hourOf(new Date()));
    if (this.isWalking) {
      this.#owner?.frame(now);
      const was = this.person.walker;
      this.#walk(now, seconds);
      this.#listen(was, this.person.walker, seconds);
    } else {
      this.#rest(now);
      const stands = { ...this.person.walker, pace: [0, 0], rise: 0 } as const;
      this.#listen(stands, stands, seconds);
    }
    this.#beat = requestAnimationFrame(this.#goOn);
  };

  /** The land is heard behind the easel too, by somebody who stands still. */
  #listen(was: Walks, now: Walks, seconds: number): void {
    const { yaw } = this.person;
    const { x, z } = now;
    this.#heard({
      was,
      now,
      yaw,
      time: this.#time,
      hour: this.#day.clock,
      dt: seconds,
      deep: () => {
        const floor = this.#ground.floor(x, z);
        const level = this.#ground.water(x, z, floor) ?? floor;
        return Math.max(0, level - floor);
      },
    });
  }

  #rest(now: number): void {
    if (!this.#line.hasRoom(now, false)) return;
    if (this.#screen.hasChanged(now)) {
      this.#fit();
      this.#owner?.resize();
    }
    this.#owner?.frame(now);
    this.#line.sent(now);
  }

  #walk(now: number, seconds: number): void {
    this.#time += seconds;
    if (!this.#isEntering) {
      const ring = this.person.goOn(seconds);
      if (ring) this.#wake.add(ring, this.#time);
    }
    // The walk goes on by the clock. Only its picture is left out where the chip is behind.
    if (this.#line.hasRoom(now)) this.#paint(now);
  }

  #paint(now: number): void {
    if (this.#screen.hasChanged(now)) this.#fit();
    const { camera } = this;
    this.#painter.world.follow(camera, LOADING.walking);
    this.#show(camera, this.#time - this.#paintedAt);
    this.#paintedAt = this.#time;
    this.#painted++;
    this.#line.sent(now);
  }

  #show(camera: Camera, seconds: number): void {
    const { width, height } = this.#canvas;
    this.#painter.paint(
      {
        camera,
        moment: this.#day,
        time: this.#time,
        rings: this.#wake.rings,
      },
      seconds,
      { target: null, width, height },
    );
  }
}
