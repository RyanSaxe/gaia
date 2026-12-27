// Runs the engine under `superviseEngine`, forks the world service and the
// builder, relays newline-delimited JSON-RPC between service and engine, and opens
// one window. Each page load gets a new MessagePort to the world service and the
// folder to open, which comes from `GAIA_PROJECT` or File > Open Folder. With no
// folder, the page shows where one chooses a world. File > Open the Example opens
// the one that comes with the app, as `GAIA_PROJECT=example` does.

import { basename, join, resolve } from "node:path";
import {
  BrowserWindow,
  Menu,
  MessageChannelMain,
  type MessagePortMain,
  app,
  dialog,
  ipcMain,
  nativeTheme,
  safeStorage,
  utilityProcess,
} from "electron";
import { EXAMPLE_NAME, EXAMPLE_ROOT } from "../example/named.ts";
import { keysToldOf } from "../keys.ts";
import type { FromMain, ToMain } from "../world-service/protocol.ts";
import { startBuilder } from "./builder.ts";
import { resolveEnginePath, resolveHastePath } from "./engine-path.ts";
import { superviseEngine } from "./engine.ts";
import { createJevKeyStore } from "./jev-key.ts";
import { registerWorldScheme, serveWorlds } from "./world-scheme.ts";

const here = import.meta.dirname;

/** The longest that the app waits with its end until the last things a page said are kept, in milliseconds. */
const SETTLING_MS = 1000;

function windowTitle(root: string | null): string {
  if (root === null) return "Gaia";
  return `Gaia · ${root === EXAMPLE_ROOT ? EXAMPLE_NAME : basename(root)}`;
}

/** The world that `GAIA_PROJECT` names, if it is one. */
function rootNamed(named: string | undefined): string | null {
  if (named === undefined) return null;
  return named === "example" ? EXAMPLE_ROOT : resolve(named);
}

app.setName("Gaia");
registerWorldScheme();

void app.whenReady().then(() => {
  // Sets the Dock icon when Gaia runs from source. A packaged app uses build/icon.icns.
  app.dock?.setIcon(join(app.getAppPath(), "build/icon.png"));
  const repoRoot = resolve(app.getAppPath(), "..");
  // Without `GAIA_PROJECT`, the page shows the start page.
  let root = rootNamed(process.env.GAIA_PROJECT);
  // The engine stores each project's Jev answers and the app settings, such as the spend limit, in Electron's userData
  // directory.
  const dataDir = (process.env.GAIA_DATA_DIR ??= app.getPath("userData"));
  // A packaged app brings the example with its finished world, and from source there is only its code.
  const exampleDir = (process.env.GAIA_EXAMPLE_DIR ??= join(
    app.isPackaged ? process.resourcesPath : app.getAppPath(),
    "example",
  ));
  const keyStore = createJevKeyStore({
    dataDir,
    crypto: safeStorage,
    platform: process.platform,
  });
  const service = utilityProcess.fork(join(here, "world-service.js"), [], {
    serviceName: "Gaia world service",
    stdio: "inherit",
  });
  const toService = (message: FromMain, ports?: MessagePortMain[]): void =>
    service.postMessage(message, ports);

  const places = {
    isPackaged: app.isPackaged,
    resourcesPath: process.resourcesPath,
    repoRoot,
    platform: process.platform,
  };
  const haste = resolveHastePath(places);
  const builder = startBuilder(here, toService, haste);
  serveWorlds([dataDir, exampleDir]);

  const engine = superviseEngine(
    resolveEnginePath({
      envPath: process.env.GAIA_ENGINE,
      ...places,
    }),
    ["rpc"],
    {
      up: () => toService({ type: "engine.up" }),
      down: (reason) => toService({ type: "engine.down", reason }),
      line: (line) => toService({ type: "engine.line", line }),
    },
    { env: () => keyStore.engineEnv() },
  );
  service.on("message", (message: ToMain) => {
    if (message.type === "engine.send") {
      if (!engine.send(message.line)) {
        console.error("gaia: no engine is running to take the request");
      }
    } else if (message.type === "service.settled") {
      app.quit();
    } else if (message.type === "world.opened") {
      // The start page opened a world. The window title shows its name, and `root` keeps it so a reload reopens it.
      root = message.root;
      if (!window.isDestroyed()) window.setTitle(`Gaia · ${message.name}`);
    }
  });
  let isSettling = false;
  app.on("will-quit", (event) => {
    // The page said where the person stands as its window closed, and the service has to keep that.
    if (!isSettling) {
      isSettling = true;
      event.preventDefault();
      toService({ type: "app.closing" });
      setTimeout(() => app.quit(), SETTLING_MS);
      return;
    }
    engine.stop();
    service.kill();
    builder.stop();
  });

  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    useContentSize: true,
    minWidth: 860,
    minHeight: 560,
    title: "Gaia",
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#171815" : "#f3f0e8",
    webPreferences: {
      preload: join(here, "../preload/index.cjs"),
    },
  });

  // Each page load gets a new port to the world service and the folder in `root` to open.
  window.webContents.on("did-finish-load", () => {
    const { port1, port2 } = new MessageChannelMain();
    toService({ type: "renderer.port", root }, [port1]);
    window.webContents.postMessage("gaia:world-port", null, [port2]);
    window.setTitle(windowTitle(root));
  });
  window.on("page-title-updated", (event) => event.preventDefault());

  const chooseFolder = async (): Promise<string | null> => {
    const chosen = await dialog.showOpenDialog(window, {
      title: "Open a codebase",
      ...(root === null || root === EXAMPLE_ROOT ? {} : { defaultPath: root }),
      properties: ["openDirectory"],
    });
    return chosen.canceled ? null : (chosen.filePaths[0] ?? null);
  };
  // The start page asks for a folder here, then sends it to the world service itself.
  ipcMain.handle("gaia:choose-folder", () => chooseFolder());
  ipcMain.handle("gaia:jev-key-status", () => keyStore.status());
  ipcMain.handle("gaia:jev-key-save", (_event, rawKey: string) => {
    const next = keyStore.save(rawKey);
    engine.restart();
    return next;
  });
  ipcMain.handle("gaia:jev-key-clear", () => {
    const next = keyStore.clear();
    engine.restart();
    return next;
  });
  // File > Open Folder reloads the page, and the new page's port opens the chosen folder.
  const openFolder = async (): Promise<void> => {
    const folder = await chooseFolder();
    if (folder === null) return;
    root = folder;
    void load();
  };
  // File > Choose a World reloads the page with no folder, which shows the start page.
  const offerStart = (): void => {
    root = null;
    void load();
  };
  const openExample = (): void => {
    root = EXAMPLE_ROOT;
    void load();
  };
  const tellKeys = (): void => {
    void dialog.showMessageBox(window, {
      message: "Keys",
      detail: keysToldOf(),
      buttons: ["OK"],
    });
  };
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: "appMenu" },
      {
        label: "File",
        submenu: [
          {
            label: "Open Folder…",
            accelerator: "CmdOrCtrl+O",
            click: (): void => {
              void openFolder();
            },
          },
          {
            label: "Choose a World…",
            accelerator: "CmdOrCtrl+Shift+O",
            click: offerStart,
          },
          { label: "Open the Example", click: openExample },
          { type: "separator" },
          {
            label: "OpenRouter Key…",
            accelerator: "CmdOrCtrl+,",
            click: (): void => {
              window.webContents.send("gaia:open-key-dialog");
            },
          },
          { type: "separator" },
          { role: "close" },
        ],
      },
      { role: "editMenu" },
      { role: "viewMenu" },
      { role: "windowMenu" },
      {
        role: "help",
        submenu: [{ label: "Keys", click: tellKeys }],
      },
    ]),
  );

  const url = process.env.ELECTRON_RENDERER_URL;
  /** Loads the page, which opens `root`. */
  function load(): Promise<void> {
    return url === undefined
      ? window.loadFile(join(here, "../renderer/painted.html"))
      : window.loadURL(`${url}/painted.html`);
  }
  void load();
});

app.on("window-all-closed", () => app.quit());
