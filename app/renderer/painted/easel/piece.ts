// What can hang on the easel, and how it speaks with whoever owns the easel. The
// owner decides what is open and what comes next. A piece only fills the space.

/** A place in the code. */
export interface CodeView {
  /** The path of a file or of a folder, which ends with a slash. A slash alone is the project. */
  readonly path: string;
  /** What of it was chosen in the world, by its ID. It says the line if none is given. */
  readonly thing?: string;
  /** The line one came for, from 1, and where the match lies in it. */
  readonly line?: number;
  readonly match?: readonly [from: number, to: number];
  /** Where one left the page. */
  readonly left?: Left;
}
/** A line at the top of the board, from 0, and the letter with which its row begins. */
export interface Top {
  readonly line: number;
  readonly letter: number;
}
export interface Left {
  readonly top: Top;
  /** The places on this page from which one jumped, the oldest first. */
  readonly jumps: readonly Jump[];
}
export interface Jump {
  readonly top: Top;
  readonly line: number;
}

export interface SearchView {
  readonly word?: string;
  /** Shows who uses what is defined at a place, until somebody types. */
  readonly uses?: { readonly path: string; readonly line: number };
  /** Where one left the list. */
  readonly left?: {
    readonly chosen: string | undefined;
    readonly opened: readonly string[];
  };
}
/** Lights to show on the map from the beginning. */
export interface MapView {
  readonly lights: readonly Light[];
}

/** What a piece shows, by the piece. */
export interface Views {
  readonly map: MapView;
  readonly code: CodeView;
  readonly search: SearchView;
}
export type PieceName = keyof Views;
/** A piece on the way one came. */
export type Entry = {
  [P in PieceName]: { readonly is: P; readonly view: Views[P] };
}[PieceName];

/** A house that glows, by its ID. */
export interface Light {
  readonly id: string;
  /** From 0 to 1. */
  readonly strength: number;
}

export interface Easel {
  readonly board: {
    /** The width of this window's board by its height, and that of the small one that leans in the grass. */
    readonly form: number;
    readonly small: number;
    /** How wide its frame is in pixels of the page. */
    readonly frame: number;
  };
  /** Real pixels for a picture of a form, so that it is shown one to one. */
  size(form: number): { readonly width: number; readonly height: number };
  /** The picture on the screen, from 0 to 1 from the upper left. */
  opening(): Opening;
  hang(picture: Picture): void;
}
/** What can hang or lean there. */
export type Picture = HTMLCanvasElement | OffscreenCanvas | ImageBitmap;
export interface Opening {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** A thing of the world by its ID, before which one wants to stand, or a spot of the land. */
export type Destination =
  | { readonly id: string }
  | { readonly x: number; readonly z: number };

/** What a piece can ask of the owner. */
export interface Hand {
  readonly easel: Easel;
  /** What stands behind the front one, the oldest first. */
  readonly trail: readonly Entry[];
  /** Opens a piece in front. What was open stays behind it. */
  show<P extends PieceName>(piece: P, view: Views[P]): void;
  /** Goes back along the way one came. */
  back(steps?: number): void;
  /** Lets houses glow on the map beside the board. */
  light(lights: readonly Light[]): void;
  /** Has a place painted over what hangs there, and goes there. */
  go(to: Destination): void;
}

/** Something that can hang on the easel. */
export interface Piece<P extends PieceName> {
  /** Pre-fetches data needed so `open()` can render on frame 0 without a blank slate. */
  prepare?(view: Views[P]): Promise<void>;
  open(view: Views[P], hand: Hand): void;
  close(): void;
  /** What it shows now, to open it again later just as one left it. */
  readonly view: Views[P] | undefined;
  /** A picture of it, for the small one that leans in the grass. */
  shot(): HTMLCanvasElement | undefined;
  /** Goes one step back within it, or says that there is none. */
  back(): boolean;
  /** Whether it used the key. Then nobody else gets it. */
  key(event: KeyboardEvent): boolean;
  /** Whether it used what a pointer did. */
  pointer(gesture: Gesture, pointed: Pointed): boolean;
  /** Called in every frame while it hangs there. */
  frame?(milliseconds: number): void;
}
export type Gesture = "down" | "move" | "up" | "wheel" | "click";
/** A spot of the picture on the easel, from 0 to 1 from the upper left. */
export interface Pointed {
  readonly u: number;
  readonly v: number;
  /** Whether it is on the picture, and not beside it. */
  readonly isOnPicture: boolean;
  readonly event: PointerEvent | WheelEvent;
}

/** The map can also lean beside the easel, small, while a board hangs there. */
export interface MapPiece extends Piece<"map"> {
  lean(): Small;
}
/** The map while it is made: a canvas with the painter at work on it. */
export interface ComingPiece extends Piece<"map"> {
  /** The finished map hangs in its place now. What was painted gives way to it. */
  giveWay(): void;
}
export interface Small {
  light(lights: readonly Light[]): void;
  frame(milliseconds: number): void;
}
export interface SearchPiece extends Piece<"search"> {
  /** The board of a search nobody has begun. */
  empty(easel: Easel): HTMLCanvasElement;
}
