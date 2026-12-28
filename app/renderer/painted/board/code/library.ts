// The project's code as the page knows it. The texts lie in a worker (`desk.ts`).

import type { Answer } from "../find/answer.ts";
import type { FromDesk, Port, Questions, Subject, ToDesk } from "./desk.ts";
import type { Goal } from "./links.ts";
import type { Page } from "./project.ts";

/** Pages that are kept, so that moving between those one has just seen needs no waiting. */
const KEPT = 40;

interface Waiting {
  readonly resolve: (answer: never) => void;
  readonly reject: (error: Error) => void;
}

/** Whatever is asked before the code has come waits for it. */
export class Library {
  readonly #port: Port<ToDesk, FromDesk>;
  readonly #waiting = new Map<number, Waiting>();
  readonly #pages = new Map<string, Promise<Page | undefined>>();
  readonly #read = new Map<string, Page>();
  readonly #placePromises = new Map<string, Promise<Goal | undefined>>();
  readonly #places = new Map<string, Goal | undefined>();
  #lastId = 0;
  #edition = 0;
  #search: { readonly id: number; readonly say: (a: Answer) => void } | null =
    null;

  constructor(port: Port<ToDesk, FromDesk>) {
    this.#port = port;
    port.addEventListener("message", ({ data }) => this.#hear(data));
  }

  /** The code of the world one stands in, as the world service sent it. A later one takes its place. */
  bring(code: Uint8Array): void {
    this.#edition++;
    this.#pages.clear();
    this.#read.clear();
    this.#placePromises.clear();
    this.#places.clear();
    this.#send({ type: "code", code });
  }
  /** Grows with every code that is brought. A board that shows an earlier one is out of date. */
  get edition(): number {
    return this.#edition;
  }
  /** Says why the code does not come. */
  bringNone(reason: string): void {
    this.#send({ type: "no code", reason });
  }

  /** Where a thing of the world stands in the code, by its ID. */
  placeOf(id: string): Promise<Goal | undefined> {
    if (this.#places.has(id)) return Promise.resolve(this.#places.get(id));
    const known = this.#placePromises.get(id);
    if (known !== undefined) return known;
    const promise = this.#ask("place", id);
    this.#placePromises.set(id, promise);
    promise.then(
      (goal) => {
        if (this.#placePromises.get(id) === promise) this.#places.set(id, goal);
      },
      () => {
        if (this.#placePromises.get(id) === promise) {
          this.#placePromises.delete(id);
        }
      },
    );
    return promise;
  }
  /** Where a thing stands at once, if it was resolved before. */
  placeAtHand(id: string): Goal | undefined {
    return this.#places.get(id);
  }
  uses(goal: Goal, most?: number): Promise<Answer> {
    return this.#ask("uses", most === undefined ? { goal } : { goal, most });
  }
  async prepare(): Promise<void> {
    await this.#ask("prepare", null);
  }
  /** The page of a file or a folder, or undefined if there is no such file. */
  page(path: string): Promise<Page | undefined> {
    const known = this.#pages.get(path);
    this.#pages.delete(path);
    const page = known ?? this.#askForPage(path);
    this.#pages.set(path, page);
    for (const old of this.#pages.keys()) {
      if (this.#pages.size <= KEPT) break;
      this.#pages.delete(old);
      this.#read.delete(old);
    }
    return page;
  }
  /** The page at once, if it was read before. */
  pageAtHand(path: string): Page | undefined {
    return this.#read.get(path);
  }

  /** `say` is called with the first matches and then once again with all. The next search ends this one. */
  search(text: string, say: (answer: Answer) => void): void {
    const id = ++this.#lastId;
    this.#search = { id, say };
    this.#send({ type: "search", id, text });
  }
  /** Nobody wants the answer any more. */
  endSearch(): void {
    this.#search = null;
  }

  #send(message: ToDesk): void {
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- A worker's postMessage takes no target origin.
    this.#port.postMessage(message);
  }
  #ask<S extends Subject>(
    subject: S,
    of: Questions[S]["of"],
  ): Promise<Questions[S]["answer"]> {
    const id = ++this.#lastId;
    return new Promise((resolve, reject) => {
      this.#waiting.set(id, { resolve, reject });
      this.#send({ type: "ask", id, subject, of } as ToDesk);
    });
  }
  #askForPage(path: string): Promise<Page | undefined> {
    const page = this.#ask("page", path);
    page.then(
      (read) => {
        const isKept = this.#pages.get(path) === page;
        if (isKept && read !== undefined) this.#read.set(path, read);
      },
      () => this.#pages.delete(path),
    );
    return page;
  }

  #hear(message: FromDesk): void {
    const { id } = message;
    if (id === this.#search?.id) {
      if (message.type === "answer") this.#search.say(message.answer as Answer);
      else console.error(`gaia: the search failed: ${message.reason}`);
      return;
    }
    const waiting = this.#waiting.get(id);
    this.#waiting.delete(id);
    if (message.type === "answer") waiting?.resolve(message.answer as never);
    else waiting?.reject(new Error(message.reason));
  }
}
