// Connects the page to the world service. Inside the app, the preload script
// passes in a MessagePort once the page has loaded, and messages sent before
// then are queued. A standalone page, such as the offline HTML or
// `pnpm lab:serve`, has no service.

import type { FromRenderer, ToRenderer } from "../world-service/protocol.ts";

export interface JevKeyStatus {
  readonly configured: boolean;
  readonly source: "env" | "saved" | "none";
  readonly canSave: boolean;
}

declare global {
  interface Window {
    /** Set by the preload script when the page runs inside the app. */
    gaiaShell?: {
      readonly app: "electron";
      readonly chooseFolder: () => Promise<string | null>;
      readonly jevKeyStatus: () => Promise<JevKeyStatus>;
      readonly jevKeySave: (key: string) => Promise<JevKeyStatus>;
      readonly jevKeyClear: () => Promise<JevKeyStatus>;
      readonly onOpenKeyDialog: (listener: () => void) => () => void;
    };
  }
}

export interface WorldService {
  send(message: FromRenderer): void;
  /** Listens to every message from the service. Returns a function that stops listening. */
  on(listener: (message: ToRenderer) => void): () => void;
}

let service: WorldService | null | undefined;

/** The world service, or null outside the app. The first call must come before the page finishes loading. */
export function worldService(): WorldService | null {
  if (service !== undefined) return service;
  if (window.gaiaShell === undefined) return (service = null);
  let port: MessagePort | null = null;
  const waiting: FromRenderer[] = [];
  const listeners = new Set<(message: ToRenderer) => void>();
  window.addEventListener("message", (event) => {
    if (event.source !== window || event.data !== "gaia:world-port") return;
    const next = event.ports[0];
    if (next === undefined) return;
    port = next;
    port.addEventListener("message", (m: MessageEvent<ToRenderer>): void => {
      listeners.forEach((l) => l(m.data));
    });
    port.start();
    for (const message of waiting.splice(0)) port.postMessage(message);
  });
  service = {
    send(message): void {
      if (port === null) waiting.push(message);
      else port.postMessage(message);
    },
    on(listener): () => void {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
  };
  return service;
}
