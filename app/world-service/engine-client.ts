// The client side of the engine's newline-delimited JSON-RPC, over any line
// transport. The world service sends lines through the main process, which
// writes them to the engine's stdin and relays its stdout back.

import type { EngineClient, EngineMethods, EngineNotes } from "@gaia/schema";

type NoteListener<N extends keyof EngineNotes> = (note: EngineNotes[N]) => void;

export interface LineClient extends EngineClient {
  /** Handles one line from the engine: a response, or a note on a call that still works. */
  receive(line: string): void;
  /** Hears the notes of one name. Returns what stops that. */
  on<N extends keyof EngineNotes>(name: N, hear: NoteListener<N>): () => void;
  /** Rejects every call in flight with `EngineGone`, because the engine that would answer them exited. */
  disconnect(reason: string): void;
}

/** What a call rejects with when the engine exited before it answered. */
export class EngineGone extends Error {}

interface Pending {
  readonly resolve: (result: unknown) => void;
  readonly reject: (error: Error) => void;
}

interface Message {
  readonly id?: unknown;
  readonly method?: unknown;
  readonly params?: unknown;
  readonly result?: unknown;
  readonly error?: { readonly code: number; readonly message: string };
}

export function createEngineClient(send: (line: string) => void): LineClient {
  let nextId = 1;
  const pending = new Map<number, Pending>();
  const listeners = new Set<{
    readonly name: string;
    readonly hear: (note: never) => void;
  }>();

  return {
    call<M extends keyof EngineMethods>(
      method: M,
      params: EngineMethods[M]["params"],
    ): Promise<EngineMethods[M]["result"]> {
      const id = nextId++;
      return new Promise<EngineMethods[M]["result"]>((resolve, reject) => {
        pending.set(id, {
          resolve: (r) => resolve(r as EngineMethods[M]["result"]),
          reject,
        });
        send(JSON.stringify({ jsonrpc: "2.0", id, method, params }));
      });
    },
    on(name, hear): () => void {
      const listener = { name, hear };
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    receive(line): void {
      let message: Message;
      try {
        message = JSON.parse(line) as Message;
      } catch {
        console.error(
          `gaia: the engine wrote a line that is not JSON: ${line}`,
        );
        return;
      }
      for (const { name, hear } of listeners) {
        if (name === message.method) hear(message.params as never);
      }
      const call =
        typeof message.id === "number" ? pending.get(message.id) : undefined;
      if (call === undefined) return;
      pending.delete(message.id as number);
      if (message.error === undefined) {
        call.resolve(message.result);
      } else {
        call.reject(
          new Error(`${message.error.message} (${message.error.code})`),
        );
      }
    },
    disconnect(reason): void {
      for (const call of pending.values()) {
        call.reject(new EngineGone(reason));
      }
      pending.clear();
    },
  };
}
