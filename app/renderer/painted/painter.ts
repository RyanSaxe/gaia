// Paints the world as an eye sees it: brings the parts of `@gaia/draw` together and
// draws them in their order.

import {
  type Camera,
  type Casters,
  type Drawn,
  Film,
  type Glimpse,
  Glimpser,
  Light,
  type Lighting,
  Marks,
  Paper,
  type Part,
  Pyramid,
  RINGS,
  type Shading,
  type Sheet,
  Shadows,
  Sky,
  SunViewer,
  Surfaces,
  Viewer,
  crossroadsIn,
  expose,
  frameOf,
  gladeOf,
  lampsAt,
  prepared,
} from "@gaia/draw";
import { type Land, landWith } from "@gaia/land";
import type { Vec3 } from "@gaia/numbers";
import { COUNTRIES, type Country } from "@gaia/palettes";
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
import { handsOf } from "./world/hands.ts";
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
  kind === "home" || kind === "landmark";

function lightOf(
  gl: Gl,
  { plan, things, dry, countries }: LandRecord,
  builds: ReadonlyMap<string, Lit>,
): Light {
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
export interface Shot {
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

export interface PainterOptions extends Omit<WorldOptions, "drawers"> {
  readonly sky: PaintedSky;
  /** Is shown every record that comes, for whoever else has to know what is there. */
  readonly met: (record: WorldRecord) => void;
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
  readonly drawers: readonly Drawn[];
}

export class Painter {
  readonly world: World;
  readonly land: Land;
  readonly film: Film;
  readonly #parts: Parts;
  readonly #walker: Onlooker;
  /** For pictures that are no part of the walk. */
  #visitor: Onlooker | undefined;
  readonly #gl: Gl;
  readonly #pyramid: Pyramid;
  readonly #paper: Paper;
  readonly #glimpser: Glimpser;

  private constructor(gl: Gl, parts: Parts) {
    const { world, land, film } = parts;
    this.#parts = parts;
    this.world = world;
    this.land = land;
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

  /** How high the ground lies: as it was painted, and about so where no square of it was. */
  readonly floor = (x: number, z: number): number => {
    const { world, land } = this.#parts;
    const height = world.heights.at(x, z);
    return Number.isNaN(height) ? land.rough(x, z) : height;
  };

  /** Opens a world and makes all that draws it. */
  static async open(gl: Gl, options: PainterOptions): Promise<Painter> {
    const builds = new Map<string, Lit>();
    let marks: Marks | undefined;
    let drawers: readonly Drawn[] = [];
    const makeDrawers = ({ countries }: LandRecord): Drawers => {
      const isCrossroads = crossroadsIn(countries);
      const isCrowded = (low: Vec3, high: Vec3): boolean =>
        isCrossroads({ x: [low[0], high[0]], z: [low[2], high[2]] });
      const surfaces = new Surfaces(gl, isCrowded);
      marks = new Marks(gl, isCrowded);
      drawers = [surfaces, marks];
      const hands = handsOf(marks, surfaces);
      return {
        ...hands,
        hold: (record): number => {
          options.met(record);
          if (record.type === "thing") {
            const { build, kind, lamps } = record;
            builds.set(build, { kind, lamps });
          }
          return hands.hold(record);
        },
      };
    };
    const world = await World.open({ ...options, drawers: makeDrawers });
    const { plan, tables } = world.land;
    const land = landWith(plan, tables);
    const { seed } = options.sky;
    const painter = new Painter(gl, {
      world,
      land,
      film: new Film(gl),
      light: lightOf(gl, world.land, builds),
      sky: await Sky.of(gl, options.sky, {
        seed,
        open: Math.PI / 2 - land.wild.open,
      }),
      clouds: new Clouds(seed),
      drawers,
    });
    await Promise.all([marks?.paintBrushes(), prepared(painter.#programs)]);
    return painter;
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
      this.#glimpser.program,
    ];
  }

  #lighting(eye: Vec3, moment: WindTime): Lighting {
    const { a, b, weight } = this.land.paletteMixAt(eye[0], eye[2]);
    return this.#parts.light.at({
      moment,
      eye,
      colors: [numberOf(a), numberOf(b), weight],
      haze: HAZE,
    });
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
   * so many spots, each from four pixels where the camera's film is twice as fine.
   */
  glimpse(
    shot: Shot,
    part: Part,
    { width, height }: Pick<Glimpse, "height" | "width">,
  ): Glimpse {
    const { film } = this.#parts;
    this.#expose(shot, this.#walking(shot, 0));
    const { film: size, lens } = shot.camera;
    const [paper, glimpser] = [this.#paper, this.#glimpser];
    return glimpser.take({ film, paper, size, lens, part, width, height });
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

  /** Draws a picture on the film. */
  #expose(
    { camera, time, rings = NO_RINGS }: Shot,
    { by, lit, shading: { values, shaded }, clouds }: Scenery,
  ): void {
    const { film, sky, drawers } = this.#parts;
    const pyramid = this.#pyramid;
    pyramid.fit(camera.film.width, camera.film.height);
    const seen = by.viewer.see(camera);
    const frame = frameOf(
      camera,
      { time, shaded, seen },
      { ...lit.values, ...values },
      { uOccInfo: pyramid.info, ...rings },
    );
    expose(frame, {
      film,
      drawers,
      pyramid,
      sky: () => sky.draw(camera, lit, clouds),
    });
  }

  drop(): void {
    const { world, film, light, sky, drawers } = this.#parts;
    world.leave();
    for (const drawer of drawers) drawer.drop();
    this.#walker.drop();
    this.#visitor?.drop();
    const papers = [this.#paper, this.#glimpser];
    const own = [this.#pyramid, ...papers, film, light, sky];
    for (const part of own) part.drop();
  }
}
