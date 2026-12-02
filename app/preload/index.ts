// Marks the page as running inside the app, passes the world service's
// MessagePort from main to the page, and exposes main-process shell actions
// such as folder selection and encrypted OpenRouter key storage.

import { contextBridge, ipcRenderer } from "electron";

interface JevKeyStatus {
  readonly configured: boolean;
  readonly source: "env" | "saved" | "none";
  readonly canSave: boolean;
}

contextBridge.exposeInMainWorld("gaiaShell", {
  app: "electron",
  chooseFolder: (): Promise<string | null> =>
    ipcRenderer.invoke("gaia:choose-folder") as Promise<string | null>,
  jevKeyStatus: (): Promise<JevKeyStatus> =>
    ipcRenderer.invoke("gaia:jev-key-status") as Promise<JevKeyStatus>,
  jevKeySave: (key: string): Promise<JevKeyStatus> =>
    ipcRenderer.invoke("gaia:jev-key-save", key) as Promise<JevKeyStatus>,
  jevKeyClear: (): Promise<JevKeyStatus> =>
    ipcRenderer.invoke("gaia:jev-key-clear") as Promise<JevKeyStatus>,
  onOpenKeyDialog: (listener: () => void): (() => void) => {
    const handler = (): void => listener();
    ipcRenderer.on("gaia:open-key-dialog", handler);
    return (): void => {
      ipcRenderer.removeListener("gaia:open-key-dialog", handler);
    };
  },
});

ipcRenderer.on("gaia:world-port", (event) => {
  // The context bridge cannot pass ports, so the script forwards them with `window.postMessage`.
  window.postMessage("gaia:world-port", "*", event.ports);
});
