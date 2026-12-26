// The painted world of one page: the engine reads the code, Jev judges what he has
// not judged before, the builder makes the world's files from both, and the page is
// told where they lie.

import { basename, join } from "node:path";
import type { Memory } from "@gaia/plan";
import type { CodeGraph, EngineClient } from "@gaia/schema";
import { skySeedOf } from "@gaia/sky";
import type { BuiltWorld } from "../builder/protocol.ts";
import {
  type JudgedGraph,
  type ProjectJev,
  judgedByJev,
  readGraph,
  tellJudged,
} from "./ask-jev.ts";
import type { BuildOrder, BuilderClient } from "./builder-client.ts";
import { followCommits } from "./commits.ts";
import { setLimit } from "./jev-terms.ts";
import { rememberedLand } from "./land-memory.ts";
import { keepPicture, picturesIn } from "./pictures.ts";
import type { PlannedCode } from "./plan-thread.ts";
import type { Planner } from "./planner.ts";
import { packCode, projectCode, textsOf } from "./project-code.ts";
import type {
  FromRenderer,
  PaintedWorld,
  Standing,
  ToRenderer,
} from "./protocol.ts";
import { isLasting, keepLasting, lastingPictures } from "./lasting-pictures.ts";
import { placeAt, worldUrl, worldsOf } from "./world-files.ts";

export interface PaintedOptions {
  readonly engine: EngineClient;
  readonly builder: BuilderClient;
  readonly planner: (code: PlannedCode) => Planner;
  /** Resolves when the engine can be asked, which may have just ended. */
  readonly ready: () => Promise<void>;
  /** The folder with the code. */
  readonly root: string;
  /** Gaia's app data. */
  readonly dataDir: string;
  /** Called with the code whose world is there now: when the page gets one, and when its world has followed a commit. */
  readonly opened: (code: OpenedCode) => void;
  /** Where the person stood last in a world of this folder. */
  readonly standing: () => Promise<Standing | undefined>;
  /** Sends a message to the page. */
  readonly tell: (message: ToRenderer) => void;
}

/** The code that a page shows a world of. A folder that was read from the disk has no commit. */
export type OpenedCode = Pick<CodeGraph, "projectId" | "name" | "commit">;

type Picture = Extract<FromRenderer, { type: "world.picture" }>;
type Broken = Extract<FromRenderer, { type: "world.broken" }>;
type Shown = Extract<FromRenderer, { type: "world.shown" }>;
type Watch = Extract<FromRenderer, { type: "world.watch" }>;
type Limit = Extract<FromRenderer, { type: "world.limit" }>;
/** What a page says of the painted world it shows. */
export type FromPainted = Picture | Broken | Shown | Watch | Limit;
const FROM_PAINTED: ReadonlySet<string> = new Set([
  "world.picture",
  "world.broken",
  "world.shown",
  "world.watch",
  "world.limit",
]);
export const isFromPainted = (message: FromRenderer): message is FromPainted =>
  FROM_PAINTED.has(message.type);

type How = Pick<BuildOrder, "broken" | "inBackground">;
type Judging = Pick<Parameters<typeof judgedByJev>[0], "memory" | "check">;

export class PaintedPage {
  readonly #options: PaintedOptions;
  #projectId = "";
  #isClosed = false;
  /** The last world that the page found broken, and whether it was given a new one since. */
  #mended: { readonly world: string | undefined; isDone: boolean } | undefined;
  /** The last world the page was given, and whether it shows it by now. */
  #given = { world: "", isShown: false };
  /** Whether a commit came while the page had a world it didn't show yet. */
  #isBehind = false;
  /** The last build that was ordered. One that comes later stops it. */
  #builds = 0;
  #stopFollowing = (): void => {};

  constructor(options: PaintedOptions) {
    this.#options = options;
  }

  /** Opens the world, which is built if it isn't there or is the `broken` one. */
  async open(broken?: string): Promise<void> {
    const { root, tell } = this.#options;
    // A commit that comes now would stop this build. It is found afterward.
    this.#stopFollowing();
    try {
      const { world, graph } = await this.#built({
        ...(broken !== undefined && { broken }),
      });
      if (this.#isClosed) return;
      this.#options.opened(graph);
      // The page has nothing else to show.
      this.#give(world, true);
      this.#follow(graph.commit);
    } catch (error) {
      if (this.#isClosed) return;
      const { message } = error as Error;
      console.error(`gaia: could not build ${root}: ${message}`);
      tell({ type: "world.failed", root, message });
    }
  }

  async hear(message: FromPainted): Promise<void> {
    switch (message.type) {
      case "world.broken":
        return this.#mend(message);
      case "world.picture":
        return this.#keep(message);
      case "world.watch":
        return this.#options.builder.watch(message.things);
      case "world.shown":
        return this.#showing(message.world);
      case "world.limit":
        return this.#limit(message.usd);
      default:
        return message satisfies never;
    }
  }

  #give(world: PaintedWorld, isShown: boolean): void {
    if (this.#mended?.world === world.world) this.#mended.isDone = true;
    this.#given = { world: world.world, isShown };
    this.#options.tell({ type: "world.built", world });
  }

  /** Gives the page a world that was built behind it, unless it has that one and can read it. */
  #offer(world: PaintedWorld): void {
    const { world: name, isShown } = this.#given;
    const isSame = world.world === name;
    if (isSame && this.#mended?.isDone !== false) return;
    this.#give(world, isSame && isShown);
  }

  #showing(world: string): void {
    this.#options.builder.shown(this.#worlds, world);
    if (world === this.#given.world) this.#given.isShown = true;
    if (this.#isBehind) void this.#catchUp();
  }

  /** Builds the world of each new commit in the background. A folder that was read from the disk has none. While the page hasn't taken the last world over yet, the next one waits, so there are never more than two. */
  #follow(commit: string | undefined): void {
    if (commit === undefined || this.#isClosed) return;
    const { engine, root } = this.#options;
    this.#stopFollowing = followCommits(engine, root, commit, () => {
      // Another commit may come long before this is done.
      if (this.#given.isShown) void this.#catchUp();
      else this.#isBehind = true;
    });
  }

  async #catchUp(broken?: string): Promise<void> {
    this.#isBehind = false;
    const own = this.#builds + 1;
    try {
      const { world, graph } = await this.#built({
        inBackground: true,
        ...(broken !== undefined && { broken }),
      });
      if (own !== this.#builds || this.#isClosed) return;
      this.#options.opened(graph);
      this.#offer(world);
      // Most commits change some text, also where the world stays as it is.
      await this.#tellCode(graph);
    } catch (error) {
      if (own !== this.#builds || this.#isClosed) return;
      // The page goes on with the world it has.
      console.error(
        `gaia: could not follow ${this.#options.root}: ${(error as Error).message}`,
      );
    }
  }

  /** Sends the page the code of a graph, as it is in the commit the graph was built from. */
  async #tellCode(graph: CodeGraph): Promise<void> {
    const { engine, root, tell } = this.#options;
    const texts = await textsOf(engine, root, graph);
    if (this.#isClosed) return;
    tell({ type: "world.code", code: packCode(projectCode(graph, texts)) });
  }

  readonly #tellCodeless = (error: Error): void => {
    const { root, tell } = this.#options;
    const { message } = error;
    console.error(`gaia: could not read the code of ${root}: ${message}`);
    tell({ type: "world.codeless", message });
  };

  /** Builds the world anew because the page can't read one of its files. If the new one is broken as well, another won't help. */
  async #mend({ file, isShown }: Broken): Promise<void> {
    const world = placeAt(file)?.world;
    const last = this.#mended;
    if (last === undefined || last.world !== world) {
      console.error(`gaia: a file of the painted world is broken: ${file}`);
      this.#mended = { world, isDone: false };
      await (isShown ? this.#catchUp(world) : this.open(world));
      return;
    }
    // Several files may be found broken before the new world is there.
    if (!last.isDone) return;
    const message =
      "The world was built anew, and its files still can't be read.";
    console.error(`gaia: ${message} ${file}`);
    if (isShown) return;
    this.#options.tell({
      type: "world.failed",
      root: this.#options.root,
      message,
    });
  }

  /** Keeps a picture that the page has made of a world. */
  async #keep({ world, name, bytes }: Picture): Promise<void> {
    const { dataDir } = this.#options;
    const place = { projectId: this.#projectId, world };
    try {
      if (isLasting(name)) await keepLasting(dataDir, place, name, bytes);
      else await keepPicture(this.#folderOf(world), name, bytes);
    } catch (error) {
      // The world may be gone by now. The page has its picture either way.
      console.error(`gaia: could not keep the picture ${name}:`, error);
    }
  }

  async #limit(usd: number): Promise<void> {
    if (this.#projectId === "") return;
    try {
      await setLimit(this.#options.engine, this.#projectId, usd);
    } catch (error) {
      console.error(
        `gaia: could not keep the limit: ${(error as Error).message}`,
      );
    }
  }

  /** The page is gone, and nobody waits for its world any more. */
  close(): void {
    this.#isClosed = true;
    this.#stopFollowing();
    this.#options.builder.cancel();
  }

  get #worlds(): string {
    return worldsOf(this.#options.dataDir, this.#projectId);
  }

  #folderOf(world: string): string {
    return join(this.#worlds, world);
  }

  readonly #tellJev = ({ says, limitUsd }: ProjectJev): void =>
    this.#options.tell({ type: "world.jev", says, limitUsd });

  /** The world of some code, if it is there and nothing was left to ask when it was built. */
  async #found(
    graph: CodeGraph,
    { broken, inBackground = false }: How,
  ): Promise<BuiltWorld | null> {
    if (broken !== undefined) return null;
    const { engine, builder } = this.#options;
    const world = await builder.find({
      sky: skySeedOf(graph.projectId),
      graph,
      worlds: this.#worlds,
      inBackground,
    });
    if (world !== null) {
      await tellJudged({ engine, tell: this.#tellJev }, graph);
    }
    return world;
  }

  /** Has Jev judge what he has not judged before. In the background the page doesn't hear how far he is. */
  async #judged(
    graph: CodeGraph,
    { inBackground = false }: How,
    { memory, check }: Judging,
  ): Promise<JudgedGraph> {
    const { engine, root, ready, planner, tell } = this.#options;
    const progress = (answered: number, total: number): void =>
      tell({
        type: "world.progress",
        opening: {
          stage: "asking",
          name: basename(root),
          total,
          answered,
          settled: [],
          asking: [],
        },
      });
    const judged = await judgedByJev(
      {
        engine,
        root,
        ready,
        planner,
        memory,
        check,
        progress: inBackground ? (): void => {} : progress,
        tell: this.#tellJev,
      },
      graph,
    );
    check();
    return judged;
  }

  /** Has a world built. In the background the page hears nothing of it. */
  #ordered(
    { graph, says, isComplete }: JudgedGraph,
    how: How,
    memory: Memory | undefined,
  ): Promise<BuiltWorld> {
    const isTold = how.inBackground !== true;
    const tell = isTold ? this.#options.tell : (): void => {};
    return this.#options.builder.build({
      world: {
        sky: skySeedOf(graph.projectId),
        graph,
        says,
        isComplete,
        memory,
      },
      worlds: this.#worlds,
      ...how,
      progress: (done, total) => tell({ type: "world.building", done, total }),
      laid: (land) => tell({ type: "world.laid", land }),
      finished: (thing) => tell({ type: "world.thing", thing }),
    });
  }

  async #built(
    how: How,
  ): Promise<{ readonly world: PaintedWorld; readonly graph: CodeGraph }> {
    this.#builds++;
    const own = this.#builds;
    const check = (): void => {
      if (own !== this.#builds || this.#isClosed) {
        throw new Error("Nobody waits for this world any more.");
      }
    };
    const read = await readGraph(this.#options.engine, this.#options.root);
    check();
    const { projectId, name } = read;
    this.#projectId = projectId;
    const found = await this.#found(read, how);
    const memory = found
      ? undefined
      : await rememberedLand(this.#options.dataDir, projectId);
    const judged = found
      ? undefined
      : await this.#judged(read, how, { memory, check });
    const graph = judged?.graph ?? read;
    if (how.inBackground !== true) {
      this.#tellCode(graph).catch(this.#tellCodeless);
    }
    const built = judged ? await this.#ordered(judged, how, memory) : found;
    const { name: world, sky, land } = built as BuiltWorld;
    const urlOf = (file: string): string =>
      worldUrl({ projectId, world }, file);
    const pictures = Object.entries(await picturesIn(this.#folderOf(world)));
    const lasting = await lastingPictures(this.#options.dataDir, projectId);
    const standing = await this.#options.standing();
    return {
      world: {
        name,
        world,
        files: { sky: urlOf(sky), land: land.map(urlOf) },
        pictures: {
          ...Object.fromEntries(
            pictures.map(([picture, file]) => [picture, urlOf(file)]),
          ),
          ...lasting,
        },
        ...(standing !== undefined && { standing }),
      },
      graph,
    };
  }
}
