// Answers for the pages of the board, from a worker that holds the project's code.
// A search goes on in short stretches, so the next letter never waits for the last
// one.

import { unpackCode } from "../../../../world-service/project-code.ts";
import { type Answer, answerTo } from "../find/answer.ts";
import { Question } from "../find/question.ts";
import type { Goal } from "./links.ts";
import { type Page, Project } from "./project.ts";

/** What can be asked, and what one gets for it. */
export interface Questions {
  /** Where a thing of the world stands, by its ID. */
  readonly place: { readonly of: string; readonly answer: Goal | undefined };
  readonly page: { readonly of: string; readonly answer: Page | undefined };
  /** Every line that uses what is defined at a place. `most` are enough for a first look. */
  readonly uses: {
    readonly of: { readonly goal: Goal; readonly most?: number };
    readonly answer: Answer;
  };
  /** Reads everything the search needs, so that the first letter finds it in its place. */
  readonly prepare: { readonly of: null; readonly answer: boolean };
}
export type Subject = keyof Questions;

export type ToDesk =
  /** The project's code, or why it did not come. It takes the place of any earlier one. */
  | { readonly type: "code"; readonly code: Uint8Array }
  | { readonly type: "no code"; readonly reason: string }
  | {
      [S in Subject]: {
        readonly type: "ask";
        readonly id: number;
        readonly subject: S;
        readonly of: Questions[S]["of"];
      };
    }[Subject]
  /** Looks for a text. It ends every earlier search. */
  | { readonly type: "search"; readonly id: number; readonly text: string };

/** A search is answered twice: at once with what is found by then, and with everything. */
export type FromDesk =
  | { readonly type: "answer"; readonly id: number; readonly answer: unknown }
  | { readonly type: "failed"; readonly id: number; readonly reason: string };

/** The end of a channel, in a worker or beside it. */
export interface Port<Out, In> {
  postMessage(message: Out): void;
  addEventListener(
    type: "message",
    listener: (event: { readonly data: In }) => void,
  ): void;
}

/** Milliseconds until the first answer and between two looks at what was asked meanwhile. */
const FIRST = 6;
const STRETCH = 8;
/** Lines in the first and in the whole answer. */
const FEW = 60;
const MANY = 300;

/** Lets everything that waits have its turn. A timer would take four milliseconds for it. */
class Turns {
  readonly #channel = new MessageChannel();

  next(): Promise<void> {
    return new Promise((resolve) => {
      this.#channel.port1.addEventListener("message", () => resolve(), {
        once: true,
      });
      this.#channel.port1.start();
      this.#channel.port2.postMessage(null);
    });
  }
  end(): void {
    this.#channel.port1.close();
  }
}

/** All messages but those that bring the code. */
type Asked = Exclude<ToDesk, { readonly type: "code" | "no code" }>;

/** Answers everything that comes in through a port. */
class Desk {
  readonly #port: Port<FromDesk, ToDesk>;
  /** The project, or why there is none. */
  #project: Project | Error | undefined;
  /** What was asked before the code came. */
  #early: Asked[] = [];
  /** The search that runs, by its number, and the last one that was finished. */
  #newest = 0;
  #last: Question | undefined;

  constructor(port: Port<FromDesk, ToDesk>) {
    this.#port = port;
  }

  hear(message: ToDesk): void {
    if (message.type === "code") this.#open(projectFrom(message.code));
    else if (message.type === "no code") this.#open(new Error(message.reason));
    else if (this.#project === undefined) this.#early.push(message);
    else this.#serve(message, this.#project);
  }

  #open(project: Project | Error): void {
    this.#project = project;
    this.#last = undefined;
    const newest = this.#early.findLast((m) => m.type === "search");
    for (const message of this.#early.splice(0)) {
      const isOver = message.type === "search" && message !== newest;
      if (!isOver) this.#serve(message, project);
    }
  }

  #serve(message: Asked, project: Project | Error): void {
    const { id } = message;
    const fail = ({ message: reason }: Error): void =>
      this.#send({ type: "failed", id, reason });
    if (project instanceof Error) {
      fail(project);
      return;
    }
    try {
      if (message.type === "search") {
        this.#search(id, message.text, project).catch(fail);
      } else this.#say(id, answerFor(message, project));
    } catch (error) {
      fail(error as Error);
    }
  }

  #say(id: number, answer: unknown): void {
    this.#send({ type: "answer", id, answer });
  }
  #send(message: FromDesk): void {
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- A worker's postMessage takes no target origin.
    this.#port.postMessage(message);
  }

  async #search(id: number, text: string, project: Project): Promise<void> {
    this.#newest = id;
    const question = new Question(project.index, text, this.#last);
    let isDone = question.work(FIRST);
    this.#say(id, answerTo(question, FEW));
    const turns = new Turns();
    while (!isDone) {
      await turns.next();
      if (this.#newest !== id) break;
      isDone = question.work(STRETCH);
    }
    turns.end();
    if (!isDone) return;
    this.#last = question;
    this.#say(id, { ...answerTo(question, MANY), isWhole: true });
  }
}

function projectFrom(code: Uint8Array): Project | Error {
  try {
    return new Project(unpackCode(code));
  } catch (error) {
    return error as Error;
  }
}

function answerFor(
  asked: Extract<ToDesk, { readonly type: "ask" }>,
  project: Project,
): Questions[Subject]["answer"] {
  switch (asked.subject) {
    case "place":
      return project.placeOf(asked.of);
    case "page":
      return project.page(asked.of);
    case "uses":
      return project.uses(asked.of.goal, asked.of.most);
    case "prepare":
      return project.index !== undefined;
    default:
      return asked satisfies never;
  }
}

export function serveCode(port: Port<FromDesk, ToDesk>): void {
  const desk = new Desk(port);
  port.addEventListener("message", ({ data }) => desk.hear(data));
}
