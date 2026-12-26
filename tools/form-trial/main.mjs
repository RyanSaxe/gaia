// Opens the page of the trial hidden, and writes what it says into a file. A trial only.
import { app, BrowserWindow } from "electron";
import { appendFileSync, writeFileSync } from "node:fs";
const { page, said, profile, query, warp, limit, keep } = JSON.parse(
  process.env.FORM_TRIAL,
);
process.env.ELECTRON_DISABLE_SECURITY_WARNINGS = "1";
const began = Date.now();
const say = (what) =>
  appendFileSync(
    said,
    `after ${((Date.now() - began) / 1000).toFixed(1)} s: ${what}\n`,
  );
app.setPath("userData", profile);
for (const s of [
  "use-mock-keychain",
  "disable-gpu-watchdog",
  "ignore-gpu-blocklist",
  "disable-renderer-backgrounding",
]) {
  app.commandLine.appendSwitch(s);
}
if (warp) app.commandLine.appendSwitch("use-angle", "d3d11-warp");
app.on(
  "child-process-gone",
  (_, d) => (
    say(`the ${d.name ?? d.type} process went: ${d.reason}`),
    app.exit(2)
  ),
);
setTimeout(
  () => (say(`STOPPED, not done after ${limit} s`), app.exit(3)),
  limit * 1000,
);
void app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: false,
    webPreferences: { backgroundThrottling: false },
  });
  win.webContents.on("console-message", (e) => say(e.message));
  try {
    await win.loadFile(page, { query });
    say(await win.webContents.executeJavaScript("window.trial"));
    if (keep) {
      writeFileSync(
        keep,
        Buffer.from(await win.webContents.executeJavaScript("window.kept")),
      );
    }
    // Time for the kept shaders to reach the disk.
    setTimeout(() => app.quit(), 5000);
  } catch (error) {
    say(`FAILED ${error?.message ?? error}`);
    app.exit(1);
  }
});
