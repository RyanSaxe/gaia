// Defines the messages between the main process, the world service and the
// renderer. Main only relays engine lines to and from the world service. The
// world service talks to the renderer over its own MessagePort.

import type { FinishedThing, Overview } from "../builder/protocol.ts";
import type { CodeFacts, PatchPlace, Span, Unreachable } from "@gaia/schema";
import type { Outline, LastSpot } from "@gaia/terrain";
import type { Why } from "./unbuilt.ts";
import type { CodeWorld, DefinitionLines, LotPlace } from "@gaia/world";

/** Main process → world service. */
export type FromMain =
  /** One line the engine wrote to its stdout. */
  | { readonly type: "engine.line"; readonly line: string }
  /** The engine process started. Any earlier engine process has exited. */
  | { readonly type: "engine.up" }
  /** The engine process exited. Main restarts it after a backoff. */
  | { readonly type: "engine.down"; readonly reason: string }
  /** The builder runs, and the message carries a MessagePort to it. Only the painted world (`GAIA_WORLD=painted`) has one. */
  | { readonly type: "builder.port" }
  /** The builder's process exited. Main restarts it after a backoff, and another `builder.port` comes. */
  | { readonly type: "builder.down"; readonly reason: string }
  /** The app is about to end, and its window is gone. The service answers with `service.settled`. */
  | { readonly type: "app.closing" }
  /** A renderer page loaded. The message carries the page's MessagePort and the folder to open, or null for the start page. */
  | { readonly type: "renderer.port"; readonly root: string | null };

/** World service → main process. */
export type ToMain =
  | { readonly type: "engine.send"; readonly line: string }
  /** What the last page said as it went away is kept. */
  | { readonly type: "service.settled" }
  /** The world chosen on the start page opened. Main titles the window with its name and reopens it when the page reloads. */
  | {
      readonly type: "world.opened";
      readonly root: string;
      readonly name: string;
    };

/** A world opened before. The start page lists them newest first. */
export interface RecentWorld {
  /** The world's folder. For a GitHub repository, this is Gaia's own clone, and for the example a marker (`app/example/named.ts`). */
  readonly root: string;
  /** Whether it is the example, which is always chosen as `{ example: true }`. */
  readonly example?: true;
  readonly name: string;
  /** "owner/repo" for a GitHub repository. The start page reopens it by this address, which updates the clone first. */
  readonly github?: string;
  /** When it was last opened, ms since the epoch. */
  readonly at: number;
  /**
   * A painting of the view where the person last stopped in this world, made the way the journal paints and sent with
   * `world.painting`. It is a WebP data URL 1,040 pixels wide, with a height set by the land's aspect. The start page
   * shows it on the table as the world's card. It is absent for records stored before paintings existed and for worlds
   * the person left before stopping anywhere.
   */
  readonly painting?: string;
  /** The address of the painting that hangs on the wall for a painted world: its finished map, which the page made small and sent as the `world.picture` named `wallwide` or `walltall`. Absent when the person left before a map was finished. */
  readonly picture?: string;
  /** The address of that very map in full size, for whoever goes up to the painting. Absent when its world is gone. */
  readonly map?: string;
  /** The commit the world was built from when the person last opened it. Absent when the folder was read from disk. */
  readonly commit?: string;
  /**
   * Where the person was when they last left this world, from `world.stood`. The next open starts them there. It is
   * stored with the app settings, not in the project's store, because each write rewrites a whole store and a
   * project's store holds all of Jev's answers.
   */
  readonly stood?: LastSpot;
  /**
   * Set only in the start page's offer, when the folder's code has moved on from `commit`. It counts the commits that
   * touched the folder since then, or is null when `commit` is no longer in its history, such as after a rebase.
   */
  readonly commitsSince?: number | null;
}

/** The start page's content: the worlds opened before, and why the last typed address failed, if it did. */
export interface StartOffer {
  readonly recent: readonly RecentWorld[];
  readonly refused?: { readonly address: string; readonly why: Unreachable };
  /** The `root` of the recent painted world that was just chosen, when its folder isn't on this computer. */
  readonly gone?: string;
  /** The place whose painted world could not be built and that has no older one, and why. */
  readonly failed?: { readonly place: StartChoice; readonly why: Why };
}

/** A choice on the start page: a local folder, a GitHub address, or the example that comes with the app. */
export type StartChoice =
  | { readonly folder: string }
  | { readonly address: string }
  | { readonly example: true };

export type EngineStatus =
  | { readonly state: "starting" }
  | { readonly state: "connected"; readonly version: string }
  | { readonly state: "restarting" };

/** The understanding pass's judgment of a folder, file or definition. Every score is from 0 to 1. */
export interface JudgedThing {
  readonly quality: number | null;
  readonly importance: number | null;
  /** Jev's score for each concept. Null where the answer does not count, such as robustness's "nothing here can fail". */
  readonly concepts: Readonly<Record<string, number | null>>;
  /** The line spans of the blocks Jev picked inside a definition. A pick is absent when Jev chose none. */
  readonly picks: { readonly key?: Span; readonly weak?: Span };
}

/** A codebase's world as the renderer receives it: the code's facts, the laid-out world and a judging summary. */
export interface WorldDocument {
  /** The world's folder. */
  readonly root: string;
  /** The commit the world was built from, whose files the journal reads. Absent when the folder was read from disk. */
  readonly commit?: string;
  readonly facts: CodeFacts;
  readonly world: CodeWorld;
  /** A judging summary for the status line, such as "248 things judged by Jev". */
  readonly summary: string;
  /**
   * The understanding pass's judgments, keyed as the journal names things: by path for folders and files, such as
   * "app/world-service", and by path and qualified name for definitions, such as
   * "app/world-service/open-world.ts#openWorld.ask".
   */
  readonly judged: Readonly<Record<string, JudgedThing>>;
}

/** What a live run would send and cost. The person sees it only when the cost exceeds their spend limit. */
export interface ConsentPlan {
  /** The repository's name. */
  readonly name: string;
  /** Requests to send to Jev, including the understanding pass's and the composing requests. */
  readonly requests: number;
  readonly estimatedTokens: number;
  readonly estimatedUsd: number;
  /** The spend limit, in US dollars, for judging one project without asking. */
  readonly limitUsd: number;
  readonly endpoint: string;
}

/** A file's patch: its position and radius on the land, without vitality. */
export type FilePatch = Omit<PatchPlace, "vitality">;

/** Progress messages while a world opens. */
export type Opening =
  | { readonly stage: "reading"; readonly root: string }
  /**
   * A GitHub repository is on its way, or with `isNew` false only what is new in it. `share` goes from 0 to 1 and never
   * falls. The first comes with 0 as soon as the address is known to lead somewhere, before anything is built.
   */
  | {
      readonly stage: "fetching";
      /** "owner/repo". */
      readonly name: string;
      readonly isNew: boolean;
      readonly share: number;
    }
  /**
   * The divided land, sent once before any judging. It has every area's
   * outline as the finished map draws it (`outlinesOf`), every file's patch
   * and every entity's lot. These match the finished world because the
   * division depends only on the code. A lot has the same size whatever Jev
   * places on it, so its position is enough for the wait's sheet to keep
   * names clear of the building or landmark to come.
   */
  | {
      readonly stage: "land";
      readonly name: string;
      readonly size: number;
      readonly aspect?: number;
      readonly areas: readonly Outline[];
      readonly patches: readonly FilePatch[];
      readonly lots: readonly LotPlace[];
    }
  /**
   * Jev is answering requests. `answered` counts the requests Jev has answered in this opening, and `total` counts
   * every request to send. With a spend limit, `total` includes the planned understanding requests from the start.
   * Without one, it grows as the pass finds requests. `settled` lists every area whose requests are all answered,
   * including its region's own request. An area is a directory's path, or "" for the root. Land is composed after the
   * understanding pass, so `settled` does not cover land. `asking` lists the areas with a request to Jev in
   * flight. A request Jev cannot answer fails the opening with `world.failed`, so this message has no failure count.
   */
  | {
      readonly stage: "asking";
      readonly name: string;
      readonly total: number;
      readonly answered: number;
      readonly settled: readonly string[];
      readonly asking: readonly string[];
    }
  /**
   * The final vitality of each file settled since the last `health` message, by path. Each value matches the finished
   * world. Files are sent as the understanding pass judges them, and files it did not cover are sent just before
   * `world.document`. Every file appears exactly once, whether or not Jev is asked.
   */
  | {
      readonly stage: "health";
      readonly vitality: Readonly<Record<string, number>>;
    }
  /**
   * The files and areas whose requests in one stage of the understanding pass are now all answered. A file appears
   * once for its links and again for itself. An area appears once, as the pass works down the folders. The wait draws
   * a pencil stroke over that code.
   */
  | {
      readonly stage: "understood";
      readonly files: readonly string[];
      readonly areas: readonly string[];
    }
  /**
   * Requests Jev settled after the understanding pass (`settledByState`). `chosen` lists the files and areas whose
   * forms Jev chose, with an entity's listed by its area. `composed` lists those whose building, landmark, land or sky
   * Jev composed: a file's or definition's by its file, and an entity's, land's or the sky's by its area, with "" for
   * the sky. Each appears once. The wait draws one more pencil stroke over that code, so the sheet keeps changing until
   * the world is laid out.
   */
  | {
      readonly stage: "composed";
      readonly chosen: Settled;
      readonly composed: Settled;
    };

/** Files and areas that a request settled. An area is a directory's path, or "" for the root. */
export interface Settled {
  readonly files: readonly string[];
  readonly areas: readonly string[];
}

/** Where a person stands in a painted world, in meters, and which way they look, in radians. */
export interface Standing {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch: number;
}

/** A painted world as its page receives it. */
export interface PaintedWorld {
  /** The name of the codebase. */
  readonly name: string;
  /** The name of this very world. Another plan or another version of the builder gives another. */
  readonly world: string;
  /** The addresses of its files, under the app's own scheme (`world-files.ts`). */
  readonly files: { readonly sky: string; readonly land: readonly string[] };
  /** The addresses of the pictures that the page has made of this world before, by their names (`world.picture`). */
  readonly pictures: Readonly<Record<string, string>>;
  /** Where the person stood last in a world of this project (`world.standing`). The land may have changed there since. */
  readonly standing?: Standing;
}

/** World service → renderer. */
export type ToRenderer =
  | { readonly type: "engine.status"; readonly status: EngineStatus }
  | { readonly type: "world.progress"; readonly opening: Opening }
  /** Asks the person whether to send `plan` to Jev, only when its cost exceeds the spend limit. The renderer answers with `world.consent`. */
  | { readonly type: "world.consent"; readonly plan: ConsentPlan }
  /** No folder is named, so the page shows the start page and answers with `world.choose`. Sent again with `refused` when a typed address fails, with `gone` when the folder of a chosen painted world is gone, and with `failed` when no painted world comes of a place. */
  | { readonly type: "world.start"; readonly offer: StartOffer }
  /** The laid-out world, and where the person was when they last left it, if they opened it before (`RecentWorld.stood`). */
  | {
      readonly type: "world.document";
      readonly document: WorldDocument;
      readonly stood?: LastSpot;
    }
  /** So much of the work on the painted world is `done`, of its `total`. */
  | {
      readonly type: "world.building";
      readonly done: number;
      readonly total: number;
    }
  /**
   * What the dialog for the OpenRouter key shows of the painted world's project: what it has cost this month and what a
   * person can mend (`dialogSays`), or null when there is neither, and the project's limit in US dollars for a month, or
   * null when it has none. Sent once the project is known, when `says` is null, and again when Jev is done. It never goes
   * into the world itself, and doesn't come for the example, whose answers are in the app.
   */
  | {
      readonly type: "world.jev";
      readonly says: string | null;
      readonly limitUsd: number | null;
    }
  /** The land of the painted world that is being built, as it looks from high above. The page can paint a first view of it. It doesn't come for a world that is there already. */
  | { readonly type: "world.laid"; readonly land: Overview }
  /** A thing of the painted world that is being built is finished, with its yard if it has one, and the page had asked for it (`world.watch`). */
  | { readonly type: "world.thing"; readonly thing: FinishedThing }
  /** The page has seen a world of this project before. `view` is the address of what it kept as the `world.picture` named `lastview`, to paint from while the world is still read, built or loaded. It comes before everything else about the world. */
  | { readonly type: "world.remembered"; readonly view: string }
  /** The painted world is whole. A project that was opened before gets its last one at once, and `world.code` has the code that belongs to it. So it does if none can be built of the code as it is. It comes again when the code has a commit whose world looks different: that one was built in the background, and lies beside the first until the page has taken it over (`world.shown`). */
  | { readonly type: "world.built"; readonly world: PaintedWorld }
  /** The code of the painted world as `packCode` packs it, for the board and the search. It comes as soon as it is read, and again after a new commit. A world that follows one is told of before its code. */
  | { readonly type: "world.code"; readonly code: Uint8Array }
  /** The painted world stands, but its code could not be read. */
  | { readonly type: "world.codeless"; readonly message: string }
  /** The world can't be opened. A painted world has `StartOffer.failed` instead. */
  | {
      readonly type: "world.failed";
      readonly root: string;
      readonly message: string;
    }
  /** The answer to `world.source`: the file's lines, or null when it cannot be read or is outside the folder. */
  | {
      readonly type: "world.source";
      readonly path: string;
      readonly lines: readonly string[] | null;
    }
  /**
   * The shown world's folder has a new commit, and `refreshWorld` judged the world again from it. `vitality` gives the
   * new vitality of each thing in the shown world whose vitality changed, by id: a file's path, a definition's
   * `<file>#<name>` or an entity's root path. Only vitality changes live. Nothing moves or changes shape, and Jev's
   * forms stay until the next open.
   *
   * When the new code divides the land as before, three more fields are set. `judged` holds the understanding pass's
   * changed judgments, keyed as in `WorldDocument.judged`. `symbols` holds each definition whose code moved to other
   * lines, by id (`withLines`). `commit` is the commit the journal now reads files from (`world.source`). Most commits
   * keep the land, because a file's or folder's area changes it only when it crosses a rung. When a file is added,
   * removed or renamed, a definition is added or removed, or an area crosses a rung, all three fields are absent.
   * Things that keep their id take their new vitality, and the rest waits for the next open.
   */
  | {
      readonly type: "world.vitality";
      readonly vitality: Readonly<Record<string, number>>;
      readonly judged?: Readonly<Record<string, JudgedThing>>;
      readonly symbols?: Readonly<Record<string, DefinitionLines>>;
      readonly commit?: string;
    };

/** The `world.vitality` message that `refreshWorld` returns for a new commit. */
export type VitalityUpdate = Extract<
  ToRenderer,
  { readonly type: "world.vitality" }
>;

/** Renderer → world service. */
export type FromRenderer =
  /** Opens the folder that main named for this page. */
  | { readonly type: "world.open" }
  /** A file of a painted world, by its address, is gone or can't be read. The world is built anew, once, and comes with another `world.built`. The same code gives the same files, so if it has the name of the one that was broken, the page can go on with that and read again what it lacks. `isShown` says that a person walks in the world all the same. Then it is built in the background. If they don't, and the page finds the new one broken too, it gets an older one or the start page. */
  | {
      readonly type: "world.broken";
      readonly file: string;
      readonly isShown: boolean;
    }
  /** Asks for things of the painted world that is being built, by the ids of their code in the plan of `world.laid`. Each comes as `world.thing` when it is finished, or at once if it is. More may be asked for later. */
  | { readonly type: "world.watch"; readonly things: readonly string[] }
  /** The page shows the painted world with this name now, and reads no file of any other, so those can go. After the first one the service reads the code, if that has still to be done. */
  | { readonly type: "world.shown"; readonly world: string }
  /** Keeps a picture that the page has made of a painted world, which comes back in `PaintedWorld.pictures` as long as that world is there. The one named `wallwide` or `walltall`, a small copy of the map of that form, belongs to the project: it is what `RecentWorld.picture` shows, and it stays until the next one comes, whatever world is there. So do `sidewide` and `sidetall`, which hold as JSON from where the map of that form looks at the land, and `lastview`, what the person saw last (`world.remembered`). A name has small letters and digits only. */
  | {
      readonly type: "world.picture";
      readonly world: string;
      readonly name: string;
      readonly bytes: Uint8Array;
    }
  /** The person's answer to `world.consent`. */
  | { readonly type: "world.consent"; readonly approve: boolean }
  /** The most that Jev may cost the page's project in a month, in US dollars, from its next opening on. Null is no limit. */
  | { readonly type: "world.limit"; readonly usd: number | null }
  /** The place chosen on the start page. */
  | { readonly type: "world.choose"; readonly place: StartChoice }
  /** Where the person stands in the painted world, sent from time to time as they walk, and when the page goes away. It comes back in `PaintedWorld.standing`. */
  | { readonly type: "world.standing"; readonly standing: Standing }
  /** Takes a recent world off the start page, with its `picture`. Its worlds and its code stay. No answer comes. */
  | { readonly type: "world.forget"; readonly root: string }
  /** A painting of the view where the person stopped in this page's world. The world service stores it as `RecentWorld.painting`. */
  | { readonly type: "world.painting"; readonly painting: string }
  /** Asks for a file's text by project-relative path, for the journal's code pages. The service reads it at the world's commit, or the commit it refreshed onto (`world.vitality`). */
  | { readonly type: "world.source"; readonly path: string }
  /** Where the person is in this page's world, sent periodically as they walk and when the page unloads. The world service stores it as `RecentWorld.stood`. */
  | { readonly type: "world.stood"; readonly stood: LastSpot };

/** Returns the status bar text for an engine state. */
export function statusText(status: EngineStatus | "standalone"): string {
  if (status === "standalone") return "No engine (standalone)";
  switch (status.state) {
    case "starting":
      return "Engine starting";
    case "connected":
      return `Engine ${status.version} connected`;
    case "restarting":
      return "Engine restarting";
    default:
      return status satisfies never;
  }
}
