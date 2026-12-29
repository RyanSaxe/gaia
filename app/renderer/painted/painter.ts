// Paints the world as an eye sees it: brings the parts of `@gaia/draw` together and
// draws them in their order.

import {
  Atmosphere,
  type Camera,
  type Casters,
  type ChimneyVent,
  type Drawn,
  type Dyes,
  type Exposure,
  Film,
  type Frame,
  type Glimpse,
  Glimpser,
  Light,
  type Lighting,
  Marks,
  Mosaic,
  type MoteHabitat,
  Paper,
  type Program,
  type Part,
  Pyramid,
  RINGS,
  type Shading,
  type Sheet,
  Shadows,
  Sky,
  type Spots,
  SunViewer,
  Surfaces,
  Viewer,
  cameraOf,
  chimneysAt,
  crossroadsIn,
  cutOut,
  drawn,
  expose,
  frameOf,
  gladeOf,
  lampsAt,
  prepared,
  smallerOn,
} from "@gaia/draw";
import { type Land, landWith } from "@gaia/land";
import { type Vec3, clamp, smooth } from "@gaia/numbers";
import { COUNTRIES, type Country, RAMPS } from "@gaia/palettes";
import {
  Clouds,
  type Sky as PaintedSky,
  type StandingCloud,
  type WindTime,
} from "@gaia/sky";
import type {
  LandRecord,
  ThingRecord,
  WorldRecord,
} from "../../builder/records.ts";
import {
  FAR,
  type PictureOrder,
  type PictureStrip,
  STILL,
  partsOf,
  withAir,
} from "./picture.ts";
import { handsOf } from "./world/hands.ts";
import type { Shell } from "./world/known.ts";
import type { Next } from "./world/next.ts";
import type { Drawers } from "./world/opening.ts";
import { World, type WorldOptions } from "./world/world.ts";

type Gl = WebGL2RenderingContext;

/** How thick the air is, as a share of that of its country. */
const HAZE = 0.45;

const numberOf = (country: string): number =>
  COUNTRIES.indexOf(country as Country);

/** What of a build lights its surroundings. */
type Lit = Pick<ThingRecord, "kind" | "lamps">;
const isHome = ({ kind }: Lit): boolean =>
  kind === "home" ||
  kind === "landmark" ||
  kind === "working" ||
  kind === "civic";

const CLAY_ROW = RAMPS.indexOf("clay");

const CHIMNEY_WORKING =
  /kind=(?:lighthouse|workshop|watermill|greenhouse|granary|archive|observatory|windmill|bell-tower)\b/;
const CHIMNEY_YARDCRAFT = /kind=brick-oven\b/;

function isInhabitedChimney({ kind, build }: ThingRecord): boolean {
  if (build.includes("|ruined|") || build.includes("age=4")) return false;
  if (kind === "home" || kind === "landmark") return true;
  if (kind === "working") return CHIMNEY_WORKING.test(build);
  return kind === "yardcraft" && CHIMNEY_YARDCRAFT.test(build);
}

const meanOf = (list: readonly number[]): number =>
  list.reduce((a, b) => a + b, 0) / list.length;

const spanOf = (pts: readonly Vec3[]): number => {
  const xs = pts.map(([x]) => x);
  const zs = pts.map(([, , z]) => z);
  return Math.hypot(
    Math.max(...xs) - Math.min(...xs),
    Math.max(...zs) - Math.min(...zs),
  );
};

/** Isolates the highest compact chimney cluster when multiple chimneys share height, rejecting continuous clay ridges. */
function highestClusterIn(top: readonly Vec3[]): Vec3 | undefined {
  let peak = top[0] as Vec3;
  for (const pt of top) {
    if (pt[1] > peak[1]) peak = pt;
  }
  const cluster = top.filter(
    ([x, , z]) => Math.hypot(x - peak[0], z - peak[2]) <= 0.9,
  );
  if (cluster.length === 0 || cluster.length > 220 || spanOf(cluster) > 2.2) {
    return undefined;
  }
  const cx = meanOf(cluster.map(([x]) => x));
  const cz = meanOf(cluster.map(([, , z]) => z));
  const hasAdjacentRidge = top.some(([x, , z]) => {
    const d = Math.hypot(x - cx, z - cz);
    return d > 0.95 && d <= 1.55;
  });
  if (hasAdjacentRidge) return undefined;
  const maxY = cluster.reduce((m, [, y]) => Math.max(m, y), -Infinity);
  return [cx, maxY + 0.08, cz];
}

/** Finds a compact clay chimney pot cluster (> `minY` high, < 2.2 m wide) in one geometry pool. */
function clayPotIn(
  pool: ThingRecord["look"]["pools"][number],
  minY: number,
): Vec3 | undefined {
  const { corners, stride, low, step, up } = pool;
  const view = new DataView(
    corners.buffer,
    corners.byteOffset,
    corners.byteLength,
  );
  const pts: Vec3[] = [];
  for (let o = 0; o + stride <= corners.byteLength; o += stride) {
    if (view.getUint8(o + 8) !== CLAY_ROW) continue;
    const y = low[1] + view.getUint16(o + 2, true) * up;
    if (y <= minY) continue;
    pts.push([
      low[0] + view.getUint16(o, true) * step,
      y,
      low[2] + view.getUint16(o + 4, true) * step,
    ]);
  }
  const maxY = pts.reduce((m, [, y]) => Math.max(m, y), -Infinity);
  const top = pts.filter(([, y]) => y >= maxY - 0.38);
  if (top.length === 0) return undefined;
  if (top.length <= 220 && spanOf(top) <= 2.2) {
    return [
      meanOf(top.map(([x]) => x)),
      maxY + 0.08,
      meanOf(top.map(([, , z]) => z)),
    ];
  }
  return highestClusterIn(top);
}

/** Resolves local-space chimney mouths: prefers explicit `thing.chimneys`, falling back to clay-pot scanning for older cached worlds. */
export function chimneyMouthsOf(thing: ThingRecord): readonly Vec3[] {
  if (thing.chimneys !== undefined) return thing.chimneys;
  if (!isInhabitedChimney(thing)) return [];
  const minY =
    thing.kind === "yardcraft" && CHIMNEY_YARDCRAFT.test(thing.build)
      ? 1.6
      : 4.0;
  let best: Vec3 | undefined;
  for (const pool of thing.look.pools) {
    const pot = clayPotIn(pool, minY);
    if (pot !== undefined && (best === undefined || pot[1] > best[1])) {
      best = pot;
    }
  }
  return best === undefined ? [] : [best];
}

/** Collects active world-space chimney vents across inhabited buildings, sorted nearest to `start`. */
export function chimneysOf(
  { start, things }: Pick<LandRecord, "start" | "things">,
  mouths: ReadonlyMap<string, readonly Vec3[]>,
): ChimneyVent[] {
  const vents: ChimneyVent[] = [];
  for (const [i, { build, stand }] of things.entries()) {
    const local = mouths.get(build);
    if (local !== undefined && local.length > 0) {
      vents.push(...chimneysAt(local, stand, i));
    }
  }
  return vents.toSorted(
    (a, b) =>
      Math.hypot(a.at[0] - start.x, a.at[2] - start.z) -
      Math.hypot(b.at[0] - start.x, b.at[2] - start.z),
  );
}

const HABITAT_GRID = 128;

/** Lush-land suitability (0 over water, steep rock or worn paths; 1 on calm vegetated ground) using only `rough`, `water`, `shore` and `worn`. */
function lushMaskAt(land: Land, x: number, z: number, h: number): number {
  if (land.water(x, z, h) !== undefined) return 0;
  const gx = land.rough(x + 2, z) - land.rough(x - 2, z);
  const gz = land.rough(x, z + 2) - land.rough(x, z - 2);
  const roughSlope = Math.hypot(gx, gz) / 4;
  return (
    smooth(0.5, 3.5, land.shore(x, z)) *
    (1 - smooth(0.42, 0.8, roughSlope)) *
    (1 - 0.65 * smooth(0.55, 0.9, land.worn(x, z)))
  );
}

/** Bakes a 128×128 RG8 terrain-elevation and lush-land habitat texture without touching lazy fine `Squares`. */
function habitatOf(land: Land, span: number): MoteHabitat {
  const n = HABITAT_GRID;
  const count = n * n;
  const heights = new Float32Array(count);
  const masks = new Float32Array(count);
  let minY = Infinity;
  let maxY = -Infinity;
  for (let j = 0; j < n; j++) {
    const z = ((j + 0.5) / n - 0.5) * span;
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * span;
      const k = j * n + i;
      const h = land.rough(x, z);
      heights[k] = h;
      if (h < minY) minY = h;
      if (h > maxY) maxY = h;
      masks[k] = lushMaskAt(land, x, z, h);
    }
  }
  const rangeY = Math.max(1, maxY - minY);
  const data = new Uint8Array(count * 2);
  for (let k = 0; k < count; k++) {
    const normH = clamp(((heights[k] as number) - minY) / rangeY);
    data[k * 2] = Math.round(normH * 255);
    data[k * 2 + 1] = Math.round(clamp(masks[k] as number) * 255);
  }
  return { n, span, minY, rangeY, data };
}

function lightOf(
  gl: Gl,
  { plan, things, dry, countries }: LandRecord,
  shells: Iterable<Shell>,
): Light {
  const builds = new Map<string, Lit>();
  for (const shell of shells) {
    if (shell.type === "thing") builds.set(shell.build, shell);
  }
  const standing = things.map(({ build, stand }) => ({
    stand,
    lit: builds.get(build) as Lit,
  }));
  return new Light(gl, {
    size: plan.size,
    glades: standing
      .filter(({ lit }) => isHome(lit))
      .map(({ stand }) => gladeOf(stand)),
    lamps: standing.flatMap(({ stand, lit }) => lampsAt(lit.lamps, stand)),
    dry,
    countries,
  });
}

/** Rings on the water, `RINGS` of them: where each is, since when, and how strong. */
export interface Rings {
  readonly uRing: Float32Array;
  readonly uRings: number;
}
const NO_RINGS: Rings = { uRing: new Float32Array(RINGS * 4), uRings: 0 };

/** One picture. */
export interface Shot extends Partial<Pick<Frame, "hasNear" | "isBare">> {
  readonly camera: Camera;
  /** The hour and the wind, which carries the clouds. */
  readonly moment: WindTime;
  /** Seconds that leaves and water have moved. They stand still while nobody walks. */
  readonly time: number;
  readonly rings?: Rings;
}

/** Who looks at a picture, and what it is lit by. */
interface Scenery {
  readonly by: Onlooker;
  readonly lit: Lighting;
  readonly shading: Shading;
  readonly clouds: readonly StandingCloud[];
}

/** A view that is read back, and the film it is drawn on. */
interface Glimpsed {
  readonly film: Film;
  readonly shot: Shot;
  readonly around: Scenery;
  readonly spots: Spots;
}

export interface DyedGlimpse extends Glimpse {
  /** For each spot the dye of the ramp that it was painted from. */
  readonly dyes: Uint8Array;
}

export interface PainterOptions extends Omit<WorldOptions, "drawers"> {
  readonly sky: PaintedSky;
  /** Is shown every record that comes, for whoever else has to know what is there. */
  readonly met: (record: WorldRecord) => void;
}

/** What `uOccInfo` says without a pyramid. */
const NOTHING_HIDDEN = new Float32Array(4);

/** What a picture is drawn with that is no part of the walk. It has all for itself, so nothing is left in it of a walk or of another picture. */
interface Aside {
  readonly by: Onlooker;
  readonly film: Film;
}

/** The same view at several hours. */
export interface DayOrder {
  readonly hours: readonly number[];
  /** The moment of the walk, whose shadows lie there. */
  readonly now: WindTime;
  readonly dyes: Dyes;
  readonly isWanted: () => boolean;
}
/** Milliseconds between two steps of such a view. */
const RESTING = 120;

/** Lights a picture. The walk is painted at its own hour in between, so it is asked again for each part. */
type Surrounding = () => Scenery;

interface Puzzle {
  readonly film: Film;
  readonly surrounding: Surrounding;
  readonly smaller: Program;
  readonly isBare: boolean;
  readonly take: (strip: PictureStrip) => void;
}

/** The whole of a view. */
const ALL: Part = { left: 0, right: 1, top: 0, bottom: 1 };
const NOON = 12;

/** The moment of a picture at an hour, with nothing in it that comes and goes with a person. */
const stillAt = (hour: number): Pick<Shot, "hasNear" | "moment" | "time"> => ({
  moment: { clock: hour, seconds: 0, pace: 0 },
  time: STILL,
  hasNear: false,
});

/** Its marks are as wide as on a screen of its drawn size, and become finer with it. */
const pictureCamera = (
  { eye, lens, width, height, fine }: ViewOrder,
  { isTurned }: Film,
): Camera =>
  cameraOf(
    eye,
    { ...lens, width: width * fine, height: height * fine, far: FAR, fine: 1 },
    isTurned,
  );

/** From where a picture is taken and how large it is. */
type ViewOrder = Pick<
  PictureOrder,
  "eye" | "fine" | "height" | "lens" | "width"
>;

/** The camera for a view that is read back whole, which has to fit on one part of a picture. */
function surveyed(
  order: ViewOrder,
  film: Film,
): { readonly camera: Camera; readonly spots: Spots } {
  const { width, height, fine } = order;
  const camera = pictureCamera(order, film);
  if (partsOf(camera.film).length > 1) {
    throw new Error(`${width * fine} by ${height * fine} is too large.`);
  }
  return { camera, spots: { part: ALL, width, height } };
}

/** What one who looks round has of their own: lists of what they see, and shadows round where they are. */
class Onlooker {
  readonly viewer: Viewer;
  readonly shadows: Shadows;
  readonly #sun: SunViewer;

  constructor(
    gl: Gl,
    { scene }: World,
    casters: Pick<Casters, "drawers" | "ground">,
  ) {
    this.viewer = new Viewer(gl, scene);
    this.#sun = new SunViewer(gl, scene);
    const { castersIn } = this.#sun;
    this.shadows = new Shadows(gl, { ...casters, castersIn });
  }

  turnTo({ scene }: World): void {
    this.viewer.turnTo(scene);
    this.#sun.turnTo(scene);
    this.shadows.forget();
  }

  drop(): void {
    this.viewer.drop();
    this.#sun.drop();
    this.shadows.drop();
  }
}

interface Parts {
  readonly world: World;
  readonly land: Land;
  readonly film: Film;
  readonly light: Light;
  readonly sky: Sky;
  readonly clouds: Clouds;
  readonly atmosphere: Atmosphere;
  readonly chimneys: ReadonlyMap<string, readonly Vec3[]>;
  readonly drawers: readonly Drawn[];
  /** Says where more than two countries meet. */
  readonly crossroads: Crossroads;
}

/** A land that was read and can come in the place of the one that is there. */
export interface NextLand {
  readonly world: Next;
  readonly land: Land;
}

/** The crossroads of the land that is there now. */
class Crossroads {
  #isOne: ReturnType<typeof crossroadsIn> = () => false;

  turnTo({ countries }: LandRecord): void {
    this.#isOne = crossroadsIn(countries);
  }

  readonly isIn = (low: Vec3, high: Vec3): boolean =>
    this.#isOne({ x: [low[0], high[0]], z: [low[2], high[2]] });
}

export class Painter {
  readonly film: Film;
  #parts: Parts;
  readonly #walker: Onlooker;
  /** For pictures that are no part of the walk. */
  #visitor: Onlooker | undefined;
  readonly #gl: Gl;
  readonly #pyramid: Pyramid;
  readonly #paper: Paper;
  readonly #glimpser: Glimpser;
  /** The last picture that somebody has asked for. */
  #pictures: Promise<unknown> = Promise.resolve();
  #isDropped = false;
  #isTurning = false;

  private constructor(gl: Gl, parts: Parts) {
    const { film } = parts;
    this.#parts = parts;
    this.film = film;
    this.#gl = gl;
    this.#walker = this.#onlooker();
    this.#pyramid = new Pyramid(gl, film);
    this.#paper = new Paper(gl);
    this.#glimpser = new Glimpser(gl);
  }

  #onlooker(): Onlooker {
    const { world, drawers } = this.#parts;
    return new Onlooker(this.#gl, world, { drawers, ground: this.floor });
  }

  get world(): World {
    return this.#parts.world;
  }

  get land(): Land {
    return this.#parts.land;
  }

  /** How high the ground lies: as it was painted, and about so where no square of it was. */
  readonly floor = (x: number, z: number): number => {
    const { world, land } = this.#parts;
    const height = world.heights.at(x, z);
    return Number.isNaN(height) ? land.rough(x, z) : height;
  };

  /** Opens a world and makes all that draws it. */
  static async open(
    gl: Gl,
    { sky, met, ...options }: PainterOptions,
  ): Promise<Painter> {
    const crossroads = new Crossroads();
    let marks: Marks | undefined;
    let drawers: readonly Drawn[] = [];
    const atmosphere = new Atmosphere(gl);
    const chimneys = new Map<string, readonly Vec3[]>();
    let currentLand: LandRecord | undefined;
    const makeDrawers = (land: LandRecord): Drawers => {
      currentLand = land;
      crossroads.turnTo(land);
      const surfaces = new Surfaces(gl, crossroads.isIn);
      marks = new Marks(gl, crossroads.isIn);
      drawers = [surfaces, marks, atmosphere];
      const hands = handsOf(marks, surfaces);
      return {
        ...hands,
        hold: (record): number => {
          met(record);
          if (record.type === "thing") {
            const mouths = chimneyMouthsOf(record);
            if (mouths.length > 0) {
              chimneys.set(record.build, mouths);
              if (currentLand !== undefined) {
                atmosphere.setVents(chimneysOf(currentLand, chimneys));
              }
            } else {
              chimneys.delete(record.build);
            }
          }
          return hands.hold(record);
        },
      };
    };
    // The world keeps its options, and the sky's pictures are large and soon on the chip.
    const world = await World.open({ ...options, drawers: makeDrawers });
    atmosphere.setVents(chimneysOf(world.land, chimneys));
    const { plan, tables } = world.land;
    const land = landWith(plan, tables);
    atmosphere.setHabitat(habitatOf(land, world.land.dry.span));
    const { seed } = sky;
    const painter = new Painter(gl, {
      world,
      land,
      film: new Film(gl),
      light: lightOf(gl, world.land, world.shells),
      sky: await Sky.of(gl, sky, {
        seed,
        open: Math.PI / 2 - land.wild.open,
      }),
      clouds: new Clouds(seed),
      atmosphere,
      chimneys,
      drawers,
      crossroads,
    });
    await Promise.all([marks?.paintBrushes(), prepared(painter.#programs)]);
    return painter;
  }

  /** Reads what another world has and this one hasn't, while somebody goes on walking here. */
  async next(files: readonly string[]): Promise<NextLand> {
    const world = await this.world.next(files);
    const { plan, tables } = world.land;
    return { world, land: landWith(plan, tables) };
  }

  /** Has another world in the place of this one, step by step. From the first step on until the last nobody may draw the land or ask for any of it. */
  *turnTo({ world: next, land }: NextLand): Generator<void, void> {
    const { crossroads, light } = this.#parts;
    this.#isTurning = true;
    crossroads.turnTo(next.land);
    const world = yield* this.world.turnTo(next);
    this.#parts = { ...this.#parts, world, land };
    yield;
    // The new one binds what it reads to the places of the old one.
    const fresh = lightOf(this.#gl, world.land, world.shells);
    light.drop();
    this.#parts.atmosphere.setVents(
      chimneysOf(world.land, this.#parts.chimneys),
    );
    this.#parts.atmosphere.setHabitat(habitatOf(land, world.land.dry.span));
    this.#parts = { ...this.#parts, light: fresh };
    for (const by of [this.#walker, this.#visitor]) by?.turnTo(world);
    this.#isTurning = false;
  }

  get #programs(): Drawn["programs"] {
    const { light, sky, drawers } = this.#parts;
    return [
      ...drawers.flatMap(({ programs }) => programs),
      ...light.programs,
      ...sky.programs,
      ...this.#walker.shadows.programs,
      ...this.#pyramid.programs,
      this.#paper.program,
      ...this.#glimpser.programs,
    ];
  }

  #lighting(eye: Vec3, moment: WindTime, isExact = false): Lighting {
    const { a, b, weight } = this.land.paletteMixAt(eye[0], eye[2]);
    return this.#parts.light.at({
      moment,
      eye,
      colors: [numberOf(a), numberOf(b), weight],
      haze: HAZE,
      isExact,
    });
  }

  /** The wind of the pictures, for whoever wants to hear it (`Light.gusts`). */
  get gusts(): Uint8Array {
    return this.#parts.light.gusts;
  }

  /** Makes the shadows round a place ready, a slice a call, and says whether they are. */
  approach(eye: Vec3, moment: WindTime): boolean {
    return this.#walker.shadows.approach(eye, this.#lighting(eye, moment));
  }

  /** The next picture of a walk, `seconds` after the last. */
  paint(shot: Shot, seconds: number, sheet: Sheet): void {
    this.#expose(shot, this.#walking(shot, seconds));
    this.#paper.bring(this.film.develop(), sheet);
  }

  /** What surrounds whoever walks. */
  #walking({ camera, moment }: Shot, seconds: number): Scenery {
    const by = this.#walker;
    const eye = camera.eye.at;
    const lit = this.#lighting(eye, moment);
    const shading = by.shadows.step(eye, lit, seconds);
    const clouds = this.#parts.clouds.follow(moment);
    return { by, lit, shading, clouds };
  }

  /**
   * Reads back a part of what somebody sees from the place that `approach` has made ready:
   * so many spots, each from four pixels where the camera's film is twice as fine. It
   * is drawn twice, the second time to learn by `dyes` which ramps the spots have. Both
   * are drawn at once, since the next moment of the walk needs the same film.
   */
  async glimpse(shot: Shot, spots: Spots, dyes: Dyes): Promise<DyedGlimpse> {
    const { film } = this.#parts;
    const around = this.#walking(shot, 0);
    const view = { film, shot, around, spots };
    const [glimpse, own] = await Promise.all([
      this.#colorsOf(view),
      this.#dyesOf(view, dyes),
    ]);
    return { ...glimpse, dyes: own };
  }

  #onFilm(film: Film): Pick<Exposure, "film" | "pyramid"> {
    return { film, ...(film === this.film && { pyramid: this.#pyramid }) };
  }

  #colorsOf({ film, shot, around, spots }: Glimpsed): Promise<Glimpse> {
    this.#expose(shot, around, this.#onFilm(film));
    const { film: size, lens } = shot.camera;
    const paper = this.#paper;
    return this.#glimpser.take({ film, paper, size, lens, ...spots });
  }

  #dyesOf(
    { film, shot, around, spots }: Glimpsed,
    dyes: Dyes,
  ): Promise<Uint8Array> {
    // Neither a low sun nor lamps nor air are to change the dyes.
    const { seconds, pace } = shot.moment;
    const noon = { clock: NOON, seconds, pace };
    const lit = withAir(this.#lighting(shot.camera.eye.at, noon), 0);
    this.#parts.light.dyed(dyes, () =>
      this.#expose(shot, { ...around, lit }, this.#onFilm(film)),
    );
    return this.#glimpser.dyes(film, spots);
  }

  /** A picture for itself, from anywhere and at any hour. It leaves the walk as it is. */
  paintAlone(shot: Shot, sheet: Sheet): void {
    const by = (this.#visitor ??= this.#onlooker());
    const eye = shot.camera.eye.at;
    const lit = this.#lighting(eye, shot.moment);
    while (!by.shadows.approach(eye, lit));
    const shading = by.shadows.step(eye, lit, 0);
    const clouds = this.#parts.clouds.at(shot.moment);
    this.#expose(shot, { by, lit, shading, clouds });
    this.#paper.bring(this.film.develop(), sheet);
  }

  /**
   * A finished picture from anywhere, however large. It is drawn in parts over several
   * frames, and whoever walks is not disturbed. The same order always gives the same
   * picture, so it shows nothing that is only there near somebody: it is meant for views
   * from afar. `take` is given strip by strip and keeps none of them, since the page
   * would falter over the memory of a whole picture. Several orders wait for each other,
   * and one fails when its land is left before it is finished.
   */
  picture(
    order: PictureOrder,
    take: (strip: PictureStrip) => void,
  ): Promise<void> {
    return this.#aside(async ({ by, film }) => {
      const surrounding = await this.#surrounding(by, order);
      const smaller = smallerOn(this.#gl);
      try {
        await prepared([smaller]);
        for (const isBare of order.isBareToo ? [false, true] : [false]) {
          await this.#puzzle(order, {
            film,
            surrounding,
            smaller,
            isBare,
            take,
          });
        }
      } finally {
        smaller.drop();
      }
    });
  }

  /** What `glimpse` tells, of the view of a picture. The order is that of `picture`, and has to fit on one part of it. */
  survey(order: PictureOrder, dyes: Dyes): Promise<DyedGlimpse> {
    return this.#aside(async ({ by, film }) => {
      const surrounding = await this.#surrounding(by, order);
      const { camera, spots } = surveyed(order, film);
      const view = { film, shot: { ...stillAt(order.hour), camera }, spots };
      const glimpse = await this.#colorsOf({ ...view, around: surrounding() });
      await this.#pause();
      const around = surrounding();
      return {
        ...glimpse,
        dyes: await this.#dyesOf({ ...view, around }, dyes),
      };
    });
  }

  /**
   * The same at several hours, for somebody who stands there. It takes the shadows that lie
   * there now, whatever the hour, and rests after every step, so that no picture of the
   * walk is late for it. It fails as soon as it isn't wanted any more.
   */
  surveyDay(
    order: ViewOrder,
    { hours, now, dyes, isWanted }: DayOrder,
  ): Promise<DyedGlimpse[]> {
    const made = this.#pictures.then(async () => {
      const { world } = this;
      const film = new Film(this.#gl);
      const { camera, spots } = surveyed(order, film);
      const at = order.eye.at;
      const rested = async (): Promise<void> => {
        await this.#pause();
        await new Promise((resolve) => {
          setTimeout(resolve, RESTING);
        });
        this.#mustHave(world);
        if (!isWanted()) throw new Error("Nobody wants the picture any more.");
      };
      const viewAt = (hour: number): Glimpsed => {
        const shot = { ...stillAt(hour), camera };
        const { by, shading } = this.#walking({ ...shot, moment: now }, 0);
        const lit = this.#lighting(at, shot.moment, true);
        const clouds = this.#parts.clouds.at(shot.moment);
        return { film, shot, around: { by, lit, shading, clouds }, spots };
      };
      try {
        await rested();
        const own = await this.#dyesOf(viewAt(NOON), dyes);
        const glimpses: DyedGlimpse[] = [];
        for (const hour of hours) {
          await rested();
          const glimpse = await this.#colorsOf(viewAt(hour));
          glimpses.push({ ...glimpse, dyes: own });
        }
        return glimpses;
      } finally {
        film.drop();
      }
    });
    this.#pictures = made.catch(() => {});
    return made;
  }

  /** Has something drawn that is no part of the walk, once all orders before it are done. */
  #aside<Made>(make: (aside: Aside) => Promise<Made>): Promise<Made> {
    const made = this.#pictures.then(async () => {
      const { world } = this;
      this.#mustHave(world);
      const [by, film] = [this.#onlooker(), new Film(this.#gl)];
      try {
        await prepared(by.shadows.programs);
        this.#mustHave(world);
        return await make({ by, film });
      } finally {
        by.drop();
        film.drop();
      }
    });
    this.#pictures = made.catch(() => {});
    return made;
  }

  async #surrounding(
    by: Onlooker,
    { about: { x, z }, hour, air }: PictureOrder,
  ): Promise<Surrounding> {
    const { world } = this;
    const at: Vec3 = [x, this.floor(x, z), z];
    const { moment } = stillAt(hour);
    const clouds = this.#parts.clouds.at(moment);
    while (!by.shadows.approach(at, this.#lighting(at, moment))) {
      await this.#pause();
      this.#mustHave(world);
    }
    return () => {
      this.#mustHave(world);
      const lit = withAir(this.#lighting(at, moment, true), air);
      return { by, lit, shading: by.shadows.step(at, lit, 0), clouds };
    };
  }

  /** Waits until the chip is done, so that whoever walks never waits for more than one part. */
  async #pause(): Promise<void> {
    await drawn(this.#gl);
    if (this.#isDropped) throw new Error("The world was left.");
  }

  /** Nothing shows parts of two lands. */
  #mustHave(world: World): void {
    if (this.#isTurning || this.world !== world) {
      throw new Error("The world was left.");
    }
  }

  /** Draws a picture part by part. */
  async #puzzle(
    order: PictureOrder,
    { film, surrounding, smaller, isBare, take }: Puzzle,
  ): Promise<void> {
    const camera = pictureCamera(order, film);
    const mosaic = new Mosaic(this.#gl, smaller, order);
    try {
      for (const part of partsOf(camera.film)) {
        const cut = cutOut(camera, part);
        const shot = { ...stillAt(order.hour), camera: cut, isBare };
        this.#expose(shot, surrounding(), { film });
        mosaic.lay(film, part);
        await this.#pause();
      }
      await mosaic.take(this.#paper, {
        take: (strip) => take({ ...strip, isBare }),
        pause: () => this.#pause(),
      });
    } finally {
      mosaic.drop();
    }
  }

  /** Draws a picture on a film. */
  #expose(
    { camera, time, rings = NO_RINGS, isBare = false, hasNear = true }: Shot,
    { by, lit, shading: { values, shaded }, clouds }: Scenery,
    on = this.#onFilm(this.film),
  ): void {
    const { sky, drawers } = this.#parts;
    on.pyramid?.fit(camera.film.width, camera.film.height);
    const seen = by.viewer.see(camera);
    const frame = frameOf(
      camera,
      { time, shaded, seen, isBare, hasNear },
      { ...lit.values, ...values },
      { uOccInfo: on.pyramid?.info ?? NOTHING_HIDDEN, ...rings },
    );
    expose(frame, {
      ...on,
      drawers,
      sky: () => sky.draw(camera, lit, clouds),
    });
  }

  drop(): void {
    const { world, film, light, sky, drawers } = this.#parts;
    this.#isDropped = true;
    world.leave();
    for (const drawer of drawers) drawer.drop();
    this.#walker.drop();
    this.#visitor?.drop();
    const papers = [this.#paper, this.#glimpser];
    const own = [this.#pyramid, ...papers, film, light, sky];
    for (const part of own) part.drop();
  }
}
