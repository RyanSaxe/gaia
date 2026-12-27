// Where everything stands and hangs in the start room, in meters on its wall: x from
// the middle of the room to the right, y up from the floor. The fewer paintings there
// are, the larger they hang and the closer one stands, so the wall is never half empty.

/** The form of a map: wide, or upright. */
export type MapForm = "wide" | "tall";
/** The height of a map as a share of its width. */
export const HIGH: Readonly<Record<MapForm, number>> = {
  wide: 1350 / 2400,
  tall: 1338 / 1280,
};

/** What one sees of the wall: its middle, and how wide and high it is at least. */
export interface Sight {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
/** A picture in its frame. `y` is the lower edge of the frame, `frame` how wide that is on each side. */
export interface Framed {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly frame: number;
}
/** What is lit from which window. */
export type Daylight = "wide" | "slim";

export interface Wall {
  readonly sight: Sight;
  readonly daylight: Daylight;
  /** In the order in which the worlds were opened, the last one first. */
  readonly paintings: readonly Framed[];
  readonly canvas: Framed;
  readonly slate: Framed;
  /** The middles of what else stands on the shelf. A slim room has no place for brushes and tubes. */
  readonly brushes?: number;
  readonly tubes?: number;
  readonly lantern: number;
}

/** The top of the shelf. */
export const SHELF = 0.62;
const CANVAS_FRAME = 0.04;
const SLATE = { height: 0.625, frame: 0.018 } as const;
/** A small painting has a wider frame for its size, or it would look like a sheet of paper. */
const frameOf = (width: number): number => 0.016 + 0.0306 * Math.sqrt(width);

type Place = readonly [x: number, y: number, width: number];
/** A place on the wall. An upright map hangs where the wide one would, a little higher than that one, unless it has a place of its own. */
interface Slot {
  readonly wide: Place;
  readonly tall?: Place;
}
const UPRIGHT = 0.57;

interface Plan {
  readonly sight: readonly [
    x: number,
    y: number,
    width: number,
    height: number,
  ];
  readonly slots: readonly Slot[];
  /** The middle of the canvas and its width, and the same of the slate. */
  readonly canvas: readonly [x: number, width: number];
  readonly slate: readonly [x: number, width: number];
  readonly brushes?: number;
  readonly tubes?: number;
  readonly lantern: number;
}
interface Room {
  readonly daylight: Daylight;
  /** One for each number of paintings, from one on. */
  readonly plans: readonly Plan[];
}

const slot = (x: number, y: number, width: number, tall?: Place): Slot => ({
  wide: [x, y, width],
  ...(tall && { tall }),
});

const SIDEBOARD = {
  canvas: [1.12, 1.06],
  slate: [-0.1, 0.46],
  brushes: 0.42,
  tubes: 1.86,
  lantern: -0.62,
} as const;

const WIDE: Room = {
  daylight: "wide",
  plans: [
    {
      sight: [0, 1.36, 3.9, 2.19],
      slots: [slot(-0.72, 1.18, 1.62)],
      canvas: [1.08, 1.14],
      slate: [-0.12, 0.46],
      brushes: 0.32,
      tubes: -1.4,
      lantern: -0.64,
    },
    {
      ...SIDEBOARD,
      sight: [0, 1.42, 4.1, 2.31],
      slots: [slot(-1.04, 1.25, 1.56), slot(0.86, 1.56, 1.16)],
      tubes: 1.8,
    },
    {
      ...SIDEBOARD,
      sight: [0, 1.47, 4.3, 2.42],
      slots: [
        slot(-1.13, 1.29, 1.52),
        slot(0.36, 1.72, 0.98),
        slot(1.5, 1.72, 0.86, [1.52, 1.6, 0.68]),
      ],
    },
    {
      ...SIDEBOARD,
      sight: [0, 1.48, 4.35, 2.45],
      slots: [
        slot(-1.12, 1.31, 1.5),
        slot(0.31, 1.84, 0.9),
        slot(1.45, 1.84, 0.84, [1.42, 1.7, 0.62]),
        slot(0.16, 1.34, 0.54),
      ],
    },
    {
      ...SIDEBOARD,
      sight: [0, 1.5, 4.4, 2.48],
      slots: [
        slot(-1.1, 1.33, 1.5),
        slot(0.27, 1.86, 0.84),
        slot(1.11, 1.88, 0.54, [1.13, 1.74, 0.54]),
        slot(0.1, 1.33, 0.56),
        slot(1.8, 1.98, 0.52),
      ],
    },
    {
      sight: [0, 1.53, 4.6, 2.59],
      slots: [
        slot(-1.23, 1.36, 1.48),
        slot(0.1, 1.9, 0.84),
        slot(1.0, 1.94, 0.62, [1.0, 1.82, 0.56]),
        slot(-0.03, 1.38, 0.54),
        slot(1.76, 1.98, 0.62),
        slot(0.63, 1.38, 0.46),
      ],
      canvas: [1.45, 1],
      slate: [0.1, 0.46],
      brushes: 0.72,
      tubes: 2.12,
      lantern: -0.42,
    },
  ],
};

const EVEN: Room = {
  daylight: "slim",
  plans: [
    {
      sight: [0, 1.52, 2.5, 2.5],
      slots: [slot(0, 1.4, 1.84)],
      canvas: [0.62, 0.98],
      slate: [-0.36, 0.44],
      lantern: -0.84,
    },
    {
      sight: [0, 1.74, 2.8, 2.95],
      slots: [slot(0.2, 1.96, 1.88), slot(-0.62, 1.14, 1.04)],
      canvas: [0.72, 0.98],
      slate: [-0.36, 0.46],
      lantern: -0.9,
    },
    {
      sight: [0, 1.76, 3, 3],
      slots: [
        slot(-0.52, 2.06, 1.62),
        slot(-0.8, 1.18, 1),
        slot(0.92, 1.56, 0.82, [0.92, 1.56, 0.6]),
      ],
      canvas: [0.8, 0.98],
      slate: [-0.36, 0.46],
      lantern: -0.9,
    },
    {
      sight: [0, 1.76, 3, 3],
      slots: [
        slot(-0.55, 2.06, 1.62),
        slot(-0.8, 1.18, 1),
        slot(0.94, 2.2, 0.74, [0.94, 2.2, 0.56]),
        slot(0.84, 1.48, 0.76),
      ],
      canvas: [0.8, 0.98],
      slate: [-0.36, 0.46],
      lantern: -0.9,
    },
    {
      sight: [0, 1.76, 3, 3],
      slots: [
        slot(-0.55, 2.06, 1.62),
        slot(-0.93, 1.18, 0.84),
        slot(0.94, 2.2, 0.74, [0.94, 2.2, 0.56]),
        slot(0.92, 1.48, 0.74),
        slot(-0.08, 1.36, 0.56),
      ],
      canvas: [0.8, 0.98],
      slate: [-0.36, 0.46],
      lantern: -0.9,
    },
    {
      sight: [0, 1.76, 3.1, 3.1],
      slots: [
        slot(-0.6, 2.06, 1.62),
        slot(-0.99, 1.18, 0.84),
        slot(0.96, 2.2, 0.8, [0.96, 2.2, 0.58]),
        slot(0.6, 1.48, 0.46),
        slot(-0.14, 1.36, 0.56),
        slot(1.22, 1.48, 0.46),
      ],
      canvas: [0.84, 0.98],
      slate: [-0.36, 0.46],
      lantern: -0.9,
    },
  ],
};

const SMALL_SHELF = {
  canvas: [0.32, 0.86],
  slate: [-0.56, 0.4],
  lantern: -0.245,
} as const;
const SLIM: Room = {
  daylight: "slim",
  plans: [
    {
      sight: [0, 1.6, 1.66, 2.96],
      slots: [slot(0, 1.72, 1.36)],
      canvas: [0.34, 0.8],
      slate: [-0.58, 0.36],
      lantern: -0.23,
    },
    {
      ...SMALL_SHELF,
      sight: [0, 1.7, 1.78, 3.18],
      slots: [slot(0, 2.28, 1.36), slot(0.12, 1.46, 0.92)],
    },
    {
      ...SMALL_SHELF,
      sight: [0, 1.83, 1.92, 3.43],
      slots: [
        slot(0, 2.53, 1.32, [0, 2.45, 0.9]),
        slot(-0.38, 1.72, 0.74, [-0.4, 1.62, 0.56]),
        slot(0.47, 1.84, 0.68, [0.5, 1.66, 0.5]),
      ],
    },
    {
      ...SMALL_SHELF,
      sight: [0, 1.83, 1.92, 3.43],
      slots: [
        slot(0, 2.53, 1.32, [0, 2.45, 0.9]),
        slot(-0.38, 1.86, 0.7),
        slot(0.48, 1.86, 0.66, [0.46, 1.76, 0.46]),
        slot(-0.36, 1.42, 0.46),
      ],
    },
    {
      ...SMALL_SHELF,
      sight: [0, 1.83, 1.92, 3.43],
      slots: [
        slot(0, 2.53, 1.32, [0, 2.45, 0.9]),
        slot(-0.38, 1.86, 0.7),
        slot(0.48, 1.86, 0.66, [0.46, 1.76, 0.46]),
        slot(-0.46, 1.42, 0.46),
        slot(0.1, 1.4, 0.42),
      ],
    },
    {
      ...SMALL_SHELF,
      sight: [0, 1.83, 1.92, 3.43],
      slots: [
        slot(0, 2.53, 1.32, [0, 2.45, 0.9]),
        slot(-0.38, 1.86, 0.7),
        slot(0.48, 1.86, 0.66, [0.46, 1.76, 0.46]),
        slot(-0.6, 1.42, 0.4),
        slot(-0.08, 1.42, 0.4),
        slot(0.5, 1.35, 0.4),
      ],
    },
  ],
};

/** The least width of a window as a share of its height for each room, the widest first. */
const ROOMS = [
  { from: 1.25, room: WIDE },
  { from: 0.75, room: EVEN },
  { from: 0, room: SLIM },
] as const;

function framed({ wide, tall }: Slot, form: MapForm): Framed {
  const [x, y, width] =
    form === "wide" ? wide : (tall ?? [wide[0], wide[1], wide[2] * UPRIGHT]);
  return { x, y, width, height: width * HIGH[form], frame: frameOf(width) };
}

/** How many paintings a wall has room for. */
export const MOST = WIDE.plans.length;

/** The wall for a window and for paintings of these forms, of which there is one at least. */
export function wallFor(
  window: { readonly width: number; readonly height: number },
  forms: readonly MapForm[],
): Wall {
  const shape = window.width / window.height;
  const { room } = ROOMS.find(({ from }) => shape >= from) as (typeof ROOMS)[2];
  const plan = room.plans[Math.min(forms.length, MOST) - 1] as Plan;
  const [x, y, width, height] = plan.sight;
  const [canvasAt, canvasWide] = plan.canvas;
  const [slateAt, slateWide] = plan.slate;
  const { brushes, tubes, lantern } = plan;
  return {
    sight: { x, y, width, height },
    daylight: room.daylight,
    paintings: plan.slots.map((own, i) => framed(own, forms[i] as MapForm)),
    canvas: {
      x: canvasAt,
      y: SHELF,
      width: canvasWide,
      height: canvasWide * HIGH.wide,
      frame: CANVAS_FRAME,
    },
    slate: {
      x: slateAt,
      y: SHELF,
      width: slateWide,
      height: slateWide * SLATE.height,
      frame: SLATE.frame,
    },
    lantern,
    ...(brushes !== undefined && { brushes }),
    ...(tubes !== undefined && { tubes }),
  };
}

/** Where the name of a painting stands: the height of an x, and its line. */
export function nameUnder({ y, width }: Framed): {
  readonly size: number;
  readonly line: number;
} {
  const size = 0.023 + 0.012 * width;
  return { size, line: y - 2.25 * size };
}
