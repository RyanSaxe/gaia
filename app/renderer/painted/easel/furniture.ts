// Where everything stands in a window of any shape: the easel, the picture on it,
// the small picture that leans beside it, and the note on its leg. The rules:
//
// - The easel stands in one place. Its ledge, its legs and its width follow from
//   the window alone. A picture narrower or lower than the board stands on the same
//   ledge.
// - The small picture leans in the grass at the left if the board keeps about as
//   much room as it would have without that. If not, it leans between the easel's
//   legs, under the ledge. Either way there is air around it, and it is always as
//   large as a fingertip.
// - The board takes all the width that is left.

/** Meters from the eye to the picture. */
export const AHEAD = 2;
/** Pieces of wood in meters: the frame, from the picture down to the lower edge of the ledge, and from the picture up to the end of the posts. */
export const WOOD = { frame: 0.027, ledge: 0.064, head: 0.112 } as const;
/** The forms in which the world's map is painted, width by height. */
export const MAPS = { wide: 16 / 9, tall: 1280 / 1338 } as const;
export type MapForm = keyof typeof MAPS;

/** No board is wider than this, since its lines would get too long to read. */
const WIDEST = 16 / 9;
/** Pixels that a finger can touch, from which on one can read the note, and of a board that holds forty letters one can read. */
const SMALLEST = 44;
const LEGIBLE = 62;
const READABLE = 320;
/** Pixels over the frame for the edge of the board one came from. */
const STRIP = 34;
/** Meters that the small picture comes up when one points at it. */
const LIFT = { beside: 0.02, between: 0.01 } as const;
/** How far behind the picture the small one leans, and how far it is turned. */
const LEANS = { behind: 0.12, turn: 0.16 } as const;

/** A rectangle in pixels of the page. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
export interface Room {
  /** Whether the small picture leans beside the easel, and not between its legs. */
  readonly isBeside: boolean;
  readonly board: Rect;
  /** The middle, width and height that the small picture may have. */
  readonly small: Pick<Rect, "x" | "width" | "height">;
  /** How wide the frame is. */
  readonly frame: number;
}
/** A window in pixels of the page, and the tangent of half the camera's upright angle. */
export interface Window {
  readonly width: number;
  readonly height: number;
  readonly lens: number;
}

/** The largest rectangle of a form in a room, on its floor and in its middle. */
export function fit({ x, y, width, height }: Rect, form: number): Rect {
  const wide = Math.min(width, height * form);
  const high = wide / form;
  return {
    x: x + (width - wide) / 2,
    y: y + height - high,
    width: wide,
    height: high,
  };
}
const areaOf = ({ width, height }: Rect): number => width * height;

/** Pixels of one meter at the picture. */
const meterIn = ({ height, lens }: Window): number =>
  height / (2 * AHEAD * lens);

type Divided = Omit<Room, "frame">;
/** What both ways to divide a window start from: a meter, and where the board begins. */
interface Common {
  readonly meter: number;
  readonly frame: number;
  readonly top: number;
}

function besideRoom(
  { width, height }: Window,
  { frame, top }: Common,
): Divided {
  const small = Math.max(84, 0.186 * width);
  const x = Math.max(0.1075 * width, small / 2 + 8);
  const left = x + small / 2 + Math.max(12, 0.018 * width) + frame;
  const right = 0.9925 * width - frame;
  const high = height * 0.784 - top;
  const wide = Math.min(right - left, high * WIDEST);
  return {
    isBeside: true,
    board: {
      x: Math.min(right - wide, Math.max(left, 0.6 * width - wide / 2)),
      y: top,
      width: wide,
      height: high,
    },
    small: { x, width: small, height: 0.3 * height },
  };
}

function betweenRoom(
  { width, height }: Window,
  { meter, frame, top }: Common,
): Divided {
  const foot = 0.94 * height;
  const ledge = WOOD.ledge * meter;
  // What it comes up, its frame and the grass under it, and some air.
  const gap = (LIFT.between + 0.022) * meter + 4;
  const floor = Math.min(0.708 * height, foot - 1.1 * SMALLEST - gap - ledge);
  const high = floor - top;
  const beside = 2 * Math.max(4, 0.01 * width);
  const wide = Math.min(width - 2 * frame - beside, high * WIDEST);
  return {
    isBeside: false,
    board: { x: (width - wide) / 2, y: top, width: wide, height: high },
    small: {
      x: width / 2,
      // The legs come apart downwards, and it stands where they leave the least room: right under the ledge.
      width: 2 * (0.5 * (wide / 2) - 0.03 * meter - 6),
      height: 0.94 * (foot - floor - ledge - gap),
    },
  };
}

/** Divides a window. */
export function roomFor(window: Window): Room {
  const meter = meterIn(window);
  const frame = WOOD.frame * meter;
  const top = Math.max(
    0.0944 * window.height,
    frame + STRIP,
    WOOD.head * meter + 2,
  );
  const common = { meter, frame, top };
  const beside = besideRoom(window, common);
  const between = betweenRoom(window, common);
  const isReadable =
    beside.board.width >= Math.min(READABLE, between.board.width);
  const isLarge = areaOf(beside.board) >= 0.9 * areaOf(between.board);
  return { ...(isReadable && isLarge ? beside : between), frame };
}

/** The map that fills the board best. */
export function mapFor({ board }: Pick<Room, "board">): MapForm {
  const { wide, tall } = MAPS;
  return areaOf(fit(board, tall)) > areaOf(fit(board, wide)) ? "tall" : "wide";
}

/** How the land lies before the eye. Lengths are in meters from it, aside and ahead. */
export interface Ground {
  /** How far the eye looks up. */
  readonly pitch: number;
  /** How far below the eye the ground is, or the water over it. */
  readonly drop: (aside: number, ahead: number) => number;
  readonly isWet: (aside: number, ahead: number) => boolean;
}
export const LEVEL: Ground = { pitch: 0, drop: () => 1.7, isWet: () => false };

/** A place in meters: to the right and up from the middle of the window at the distance of the picture, and behind it. */
export type Spot = readonly [x: number, y: number, z: number];
/** Where something stands on the ground, or in water. */
export interface Foot {
  readonly at: Spot;
  readonly isWet: boolean;
}
/** A straight piece of wood. */
export interface Plank {
  readonly from: Spot;
  readonly to: Spot;
  /** Half its thickness. */
  readonly half: number;
  /** Which grain it has. No two pieces are alike. */
  readonly grain: number;
  /** Whether it ends in the grass. */
  readonly stands: boolean;
}
/** The corners of a flat thing, from the upper left round. */
export type Corners = readonly [Spot, Spot, Spot, Spot];
export interface Leaning extends Foot {
  readonly corners: Corners;
}
/** The picture on the easel in meters: its middle, half its width, and its edges. */
export interface Hung {
  readonly x: number;
  readonly half: number;
  readonly top: number;
  readonly bottom: number;
}
export interface Furniture {
  readonly room: Room;
  readonly hung: Hung;
  /** How far the small picture comes up when one points at it. */
  readonly rise: number;
  /** The two legs in front, and the one behind. */
  readonly feet: readonly [Foot, Foot, Foot];
  /** The wood behind the picture and that before it. */
  readonly behind: readonly Plank[];
  readonly before: readonly Plank[];
  readonly small?: Leaning;
  /** The corners of the note, if there is room for one that can be read. */
  readonly note?: Corners;
}

export interface FurnitureOrder {
  readonly window: Window;
  readonly ground: Ground;
  /** The form of the picture on the easel, and of the small one and the note if they are there. */
  readonly form: number;
  readonly small?: number;
  readonly note?: number;
}

const leg = (
  from: Spot,
  { at: to }: Foot,
  thick: number,
  grain: number,
): Plank => ({ from, to, half: thick, grain, stands: true });

/** Everything in one window with one picture on the easel. */
class Arrangement {
  readonly #order: FurnitureOrder;
  readonly #room: Room;
  /** Half the window's height, and half the width of the easel, in meters. */
  readonly #half: number;
  readonly #easel: number;
  readonly #hung: Hung;
  /** The lower edge of the ledge. */
  readonly #shelf: number;

  constructor(order: FurnitureOrder) {
    this.#order = order;
    const { window, form } = order;
    this.#room = roomFor(window);
    this.#half = AHEAD * window.lens;
    const meter = meterIn(window);
    const { x, y, width, height } = fit(this.#room.board, form);
    const up = (pixels: number): number => (window.height / 2 - pixels) / meter;
    this.#hung = {
      x: this.#across(x + width / 2),
      half: width / 2 / meter,
      top: up(y),
      bottom: up(y + height),
    };
    this.#easel = this.#room.board.width / 2 / meter;
    this.#shelf = this.#hung.bottom - WOOD.ledge;
  }

  furniture(): Furniture {
    const { x } = this.#hung;
    const feet = [
      this.#standing(x - 0.66 * this.#easel, 0),
      this.#standing(x + 0.66 * this.#easel, 0),
      this.#standing(x * 1.21, 0.42),
    ] as const;
    const { small: form, note: noteForm } = this.#order;
    const small = form === undefined ? undefined : this.#lean(form);
    const note =
      noteForm === undefined
        ? undefined
        : this.#nailed(noteForm, feet[1], small);
    const { isBeside } = this.#room;
    return {
      room: this.#room,
      hung: this.#hung,
      rise: isBeside ? LIFT.beside : LIFT.between,
      feet,
      behind: this.#behind(feet),
      before: this.#before(),
      ...(small !== undefined && { small }),
      ...(note !== undefined && { note }),
    };
  }

  #across(pixels: number): number {
    const { window } = this.#order;
    return (pixels - window.width / 2) / meterIn(window);
  }

  /** Where a foot stands on the screen: as far off as the ground shows a little above the lower edge, and there exactly as high or low as the land is. */
  #standing(x: number, z: number): Foot {
    const { ground, window } = this.#order;
    const low = -0.9;
    const down = Math.max(0.05, Math.atan(-low * window.lens) - ground.pitch);
    const flat = ground.drop(0, 6) / Math.tan(down);
    const far = Math.min(16, Math.max(2.2, flat));
    const aside = (x * far) / AHEAD;
    const ahead = (far * (AHEAD + z)) / AHEAD;
    const drop = ground.drop(aside, ahead);
    const [cos, sin] = [Math.cos(ground.pitch), Math.sin(ground.pitch)];
    // -1 is the lower edge of the screen, for something at the distance of the picture.
    const at =
      (-drop * cos - ahead * sin) / (ahead * cos - drop * sin) / window.lens;
    // Between the legs the small picture needs all the room there is.
    const highest = this.#room.isBeside
      ? (this.#shelf - 0.05) / this.#half
      : low + 0.02;
    const y = Math.min(highest, Math.max(-0.955, at));
    return {
      at: [x, (y * this.#half * (AHEAD + z)) / AHEAD, z],
      isWet: ground.isWet(aside, ahead),
    };
  }

  /** The small picture: its foot in the grass, leaning back a little and turned toward the eye. */
  #lean(form: number): Leaning {
    const { small, isBeside } = this.#room;
    const { behind, turn } = LEANS;
    const near = (AHEAD + behind) / AHEAD;
    const wide = Math.min(small.width, small.height * form);
    const half = ((wide / meterIn(this.#order.window)) * near) / 2;
    const tall = (2 * half) / form;
    const x = this.#across(small.x) * near;
    const side = half * 0.72;
    const spots = [-side, 0, side].map((d) => this.#standing(x + d, behind));
    const isWet = spots.some((s) => s.isWet);
    const middle = spots[1] as Foot;
    // In water it stands on stakes, over the highest wave.
    const y = isWet ? Math.max(...spots.map((s) => s.at[1])) : middle.at[1];
    const back = isWet ? 0.05 : 0.14;
    const lift = isWet && isBeside ? 0.062 : 0.012;
    const corner = (toRight: -1 | 1, up: 0 | 1): Spot => [
      x + toRight * half * Math.cos(turn),
      y + lift + up * tall * Math.cos(back),
      behind - toRight * half * Math.sin(turn) + up * tall * Math.sin(back),
    ];
    return {
      corners: [corner(-1, 1), corner(1, 1), corner(1, 0), corner(-1, 0)],
      at: [x, y, behind],
      isWet,
    };
  }

  /** The note hangs on the right leg under the ledge. Nothing is ever in front of a picture, and where little of the leg is seen, or nobody could read it, there is none. */
  #nailed(
    form: number,
    { at: [footX, footY] }: Foot,
    small: Leaning | undefined,
  ): Corners | undefined {
    const { window } = this.#order;
    const high = 0.22 * this.#half;
    const top = this.#shelf - 0.035 * this.#half;
    const half = (high * form) / 2;
    const legX = this.#hung.x + 0.23 * this.#easel;
    const legY = this.#hung.top + 0.102;
    const x = legX + ((footX - legX) * (legY - top)) / (legY - footY);
    const isLegible = high * meterIn(window) >= LEGIBLE;
    const isInside =
      top - high >= -0.985 * this.#half &&
      x + half <= this.#across(window.width / 2 + 0.495 * window.width);
    if (!isLegible || !isInside) return undefined;
    if (small !== undefined && !this.#room.isBeside) {
      const reach = Math.max(...small.corners.map(([cx]) => cx));
      if (x - half - 0.02 < reach) return undefined;
    }
    const turn = -0.022;
    const corner = (toRight: -1 | 1, down: 0 | 1): Spot => [
      x + toRight * half * Math.cos(turn) + down * high * Math.sin(turn),
      top - down * high * Math.cos(turn) + toRight * half * Math.sin(turn),
      -0.01,
    ];
    return [corner(-1, 0), corner(1, 0), corner(1, 1), corner(-1, 1)];
  }

  #behind([left, right, back]: Furniture["feet"]): Plank[] {
    const { x, half, top } = this.#hung;
    const head = Math.min(0.4 * this.#easel, half - 0.02);
    const apart = Math.min(0.23 * this.#easel, head * 0.6);
    return [
      leg([x, top + 0.07, 0.1], back, 0.019, 9),
      leg([x - apart, top + 0.102, 0.05], left, 0.021, 1),
      leg([x + apart, top + 0.102, 0.05], right, 0.021, 2),
      {
        from: [x - head, top + 0.064, 0.04],
        to: [x + head, top + 0.064, 0.04],
        half: 0.014,
        grain: 3,
        stands: false,
      },
    ];
  }

  /** The frame, and the ledge on which it stands. */
  #before(): Plank[] {
    const { x, half, top, bottom } = this.#hung;
    const { frame } = WOOD;
    const thick = frame / 2;
    const [left, right] = [x - half, x + half];
    const upright = (at: number, grain: number): Plank => ({
      from: [at, bottom - frame, -0.02],
      to: [at, top + frame, -0.02],
      half: thick,
      grain,
      stands: false,
    });
    const across = (at: number, grain: number): Plank => ({
      from: [left - frame, at, -0.021],
      to: [right + frame, at, -0.021],
      half: thick,
      grain,
      stands: false,
    });
    const ledge = bottom - frame - 0.015;
    return [
      upright(left - thick, 4),
      upright(right + thick, 5),
      across(top + thick, 6),
      across(bottom - thick, 7),
      {
        from: [x - 0.79 * this.#easel, ledge, -0.05],
        to: [x + 0.79 * this.#easel, ledge, -0.05],
        half: 0.022,
        grain: 3.6,
        stands: false,
      },
    ];
  }
}

export const furniture = (order: FurnitureOrder): Furniture =>
  new Arrangement(order).furniture();
