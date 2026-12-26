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
import { pageWorld } from "./page-world.ts";
import { keepPicture } from "./pictures.ts";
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
import { keepStanding, standingIn } from "./standing.ts";
import { Unbuilt, type Why, whyOf } from "./unbuilt.ts";
import { codeIn, keepCode } from "./world-code.ts";
import { placeAt, worldsOf } from "./world-files.ts";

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
  /** The ID of the project, if the folder was opened before. */
  readonly project: string | undefined;
  /** Called with the code whose world is there now: when the page gets one, and when its world has followed a commit. */
  readonly opened: (code: OpenedCode) => void;
  /** Where somebody begins who has never been in a world of this project, if that isn't where everybody does. */
  readonly start?: Standing;
  /** Called when there is no world to show, neither of the code as it is nor an older one. */
  readonly failed: (why: Why) => void;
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
type Stands = Extract<FromRenderer, { type: "world.standing" }>;
/** What a page says of the painted world it shows. */
export type FromPainted = Picture | Broken | Shown | Watch | Limit | Stands;
const FROM_PAINTED: ReadonlySet<string> = new Set([
  "world.picture",
  "world.broken",
  "world.shown",
  "world.watch",
  "world.limit",
  "world.standing",
]);
export const isFromPainted = (message: FromRenderer): message is FromPainted =>
  FROM_PAINTED.has(message.type);

type How = Pick<BuildOrder, "broken" | "inBackground">;
type Judging = Pick<Parameters<typeof judgedByJev>[0], "memory" | "check">;

export class PaintedPage {
  readonly #options: PaintedOptions;
  #projectId: string;
  #isClosed = false;
  /** The last world that the page found broken, and whether it was given a new one since. */
  #mended: { readonly world: string | undefined; isDone: boolean } | undefined;
  /** The last world the page was given, and whether it shows it by now. */
  #given = { world: "", isShown: false };
  /** Whether that is an older one, because none could be built. */
  #isOlder = false;
  /** The commit that was read last. */
  #commit: string | undefined;
  /** Whether a commit came while the page had a world it didn't show yet. */
  #isBehind = false;
  /** The last build that was ordered. One that comes later stops it. */
  #builds = 0;
  #stopFollowing = (): void => {};

  constructor(options: PaintedOptions) {
    this.#options = options;
    this.#projectId = options.project ?? "";
  }

  /** Opens the world, which is built if it isn't there or is the `broken` one. */
  async open(broken?: string): Promise<void> {
    // A commit that comes now would stop this build. It is found afterward.
    this.#stopFollowing();
    try {
      if (broken === undefined) await this.#remember();
      const { world, graph } = await this.#built({
        ...(broken !== undefined && { broken }),
      });
      if (this.#isClosed) return;
      this.#options.opened(graph);
      // The page has nothing else to show.
      this.#give(world, true);
      this.#follow(graph.commit);
    } catch (error) {
      await this.#goBack(error, broken);
    }
  }

  /** Tells the page what it kept of the last visit. Reading the code of a large project takes a while. */
  async #remember(): Promise<void> {
    if (this.#projectId === "") return;
    const { dataDir, tell } = this.#options;
    const { lastview } = await lastingPictures(dataDir, this.#projectId);
    if (lastview === undefined || this.#isClosed) return;
    tell({ type: "world.remembered", view: lastview });
  }

  /** No world came of the code. The page gets the project's last one instead, with the code that belongs to it. The next commit is tried again. */
  async #goBack(error: unknown, broken?: string): Promise<void> {
    if (this.#isClosed) return;
    const { root, opened, failed, tell } = this.#options;
    const { message } = error as Error;
    console.error(`gaia: could not build ${root}: ${message}`);
    const last = await this.#last(broken).catch((reason: Error) =>
      console.error(`gaia: there is no older world: ${reason.message}`),
    );
    if (this.#isClosed) return;
    if (!last) {
      failed(whyOf(error));
      return;
    }
    this.#isOlder = true;
    const { world, commit, code } = last;
    opened({
      projectId: this.#projectId,
      name: world.name,
      ...(commit !== undefined && { commit }),
    });
    this.#give(world, true);
    tell({ type: "world.code", code });
    this.#follow(this.#commit ?? commit);
  }

  /** The project's world that was opened last, with its code, unless that is the `broken` one. */
  async #last(broken?: string): Promise<
    | {
        readonly world: PaintedWorld;
        readonly commit: string | undefined;
        readonly code: Uint8Array;
      }
    | undefined
  > {
    if (this.#projectId === "") return undefined;
    const built = await this.#options.builder.last(this.#worlds, broken);
    if (built === null) return undefined;
    const kept = await codeIn(this.#folderOf(built.name));
    if (kept === undefined) return undefined;
    const { name, commit, code } = kept;
    return { world: await this.#pageWorld(name, built), commit, code };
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
      case "world.standing":
        return this.#keepStanding(message.standing);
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
      this.#isOlder = false;
      this.#offer(world);
      // Most commits change some text, also where the world stays as it is.
      await this.#keepCode(world.world, graph, this.#tellCode(graph));
    } catch (error) {
      if (own !== this.#builds || this.#isClosed) return;
      // The page goes on with the world it has.
      console.error(
        `gaia: could not follow ${this.#options.root}: ${(error as Error).message}`,
      );
    }
  }

  /** Sends the page the code of a graph, as it is in the commit the graph was built from. */
  async #tellCode(graph: CodeGraph): Promise<Uint8Array> {
    const { engine, root, tell } = this.#options;
    const texts = await textsOf(engine, root, graph);
    const code = packCode(projectCode(graph, texts));
    if (!this.#isClosed) tell({ type: "world.code", code });
    return code;
  }

  /** Keeps the code beside its world, for a time when no newer one can be built. */
  async #keepCode(
    world: string,
    graph: CodeGraph,
    code: Promise<Uint8Array>,
  ): Promise<void> {
    try {
      await keepCode(this.#folderOf(world), graph, await code);
    } catch (error) {
      console.error("gaia: could not keep the code of a world:", error);
    }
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
    if (this.#isOlder && !isShown) {
      // Neither the code as it is nor what was there before gives a world.
      this.#options.failed("build");
      return;
    }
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
    if (isShown) console.error(`gaia: ${message} ${file}`);
    else await this.#goBack(new Error(`${message} ${file}`), world);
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

  async #keepStanding(standing: Stands["standing"]): Promise<void> {
    await keepStanding(this.#options.dataDir, this.#projectId, standing);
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
    const read = await this.#read();
    check();
    const { projectId, name } = read;
    this.#projectId = projectId;
    this.#commit = read.commit;
    const found = await this.#found(read, how);
    const memory = found
      ? undefined
      : await rememberedLand(this.#options.dataDir, projectId);
    const judged = found
      ? undefined
      : await this.#judged(read, how, { memory, check });
    const graph = judged?.graph ?? read;
    const code = how.inBackground === true ? undefined : this.#tellCode(graph);
    code?.catch(this.#tellCodeless);
    const built = (
      judged ? await this.#ordered(judged, how, memory) : found
    ) as BuiltWorld;
    if (code !== undefined) void this.#keepCode(built.name, graph, code);
    return { world: await this.#pageWorld(name, built), graph };
  }

  async #read(): Promise<CodeGraph> {
    const { engine, root } = this.#options;
    const graph = await readGraph(engine, root).catch((error: Error) => {
      throw new Unbuilt("read", error.message);
    });
    if (graph.nodes.some(({ kind }) => kind === "file")) return graph;
    throw new Unbuilt("empty", "There is no code in it.");
  }

  async #pageWorld(name: string, built: BuiltWorld): Promise<PaintedWorld> {
    const { dataDir, start } = this.#options;
    const projectId = this.#projectId;
    const standing = (await standingIn(dataDir, projectId)) ?? start;
    return pageWorld({ dataDir, projectId, name }, built, standing);
  }
}
