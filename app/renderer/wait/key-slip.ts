// A warm paper slip for configuring the user's OpenRouter API key inside the
// desktop app (`File > OpenRouter Key…` or from a missing-key failure slip).
// Matches `.wait-slip` styling and stores keys encrypted via main-process IPC.

import type { JevKeyStatus } from "../service.ts";

let activeInput: HTMLInputElement | null = null;

function statusCopy(status: JevKeyStatus): string {
  if (!status.canSave) {
    return status.source === "env"
      ? "Using OPENROUTER_API_KEY from your environment. Secure local key storage is unavailable on this system."
      : "Secure local key storage is unavailable on this system. Set OPENROUTER_API_KEY in your environment instead.";
  }
  if (status.source === "env") {
    return "Using OPENROUTER_API_KEY from your environment. Saving a key stores it for launches without that variable.";
  }
  if (status.source === "saved") {
    return "An OpenRouter key is saved on this computer. Paste a new key to replace it, or clear the saved key.";
  }
  return "Paste your OpenRouter API key so Jev can judge your code. Keys stay encrypted on this computer.";
}

/**
 * Opens the paper-slip dialog for saving or clearing the OpenRouter key.
 * Resolves true when a key was saved or cleared, false when dismissed.
 */
export async function openKeySlip(
  host: HTMLElement = document.body,
): Promise<boolean> {
  const shell = window.gaiaShell;
  if (shell === undefined) return false;
  if (activeInput !== null) {
    activeInput.focus({ preventScroll: true });
    return false;
  }

  const status = await shell.jevKeyStatus();

  return new Promise<boolean>((resolve) => {
    const slip = document.createElement("form");
    slip.className = "wait-slip wait-key-slip";
    slip.setAttribute("role", "dialog");
    slip.setAttribute("aria-label", "OpenRouter API key");

    const title = document.createElement("p");
    title.className = "wait-key-title";
    title.textContent = "OpenRouter API key";

    const note = document.createElement("p");
    note.className = "wait-key-note";
    note.textContent = statusCopy(status);

    const input = document.createElement("input");
    input.type = "password";
    input.className = "wait-key-input";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.placeholder = "sk-or-v1-…";
    input.disabled = !status.canSave;
    input.setAttribute("aria-label", "OpenRouter API key");
    activeInput = input;

    const errorEl = document.createElement("p");
    errorEl.className = "wait-key-error";
    errorEl.hidden = true;

    const choices = document.createElement("div");
    choices.className = "wait-choices";

    const saveBtn = document.createElement("button");
    saveBtn.type = "submit";
    saveBtn.dataset.answer = "true";
    saveBtn.textContent = "Save key";
    saveBtn.disabled = !status.canSave;

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.textContent = "Cancel";

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.textContent = "Clear key";
    clearBtn.hidden = status.source !== "saved";

    choices.append(saveBtn, clearBtn, cancelBtn);
    slip.append(title, note, input, errorEl, choices);
    host.append(slip);

    let done = false;
    const close = (changed: boolean): void => {
      if (done) return;
      done = true;
      activeInput = null;
      window.removeEventListener("keydown", onKeyDown, true);
      slip.classList.add("leaving");
      window.setTimeout(() => slip.remove(), 400);
      resolve(changed);
    };

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        close(false);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);

    cancelBtn.addEventListener("click", () => close(false));

    clearBtn.addEventListener("click", () => {
      errorEl.hidden = true;
      void shell.jevKeyClear().then(
        () => close(true),
        (err: unknown) => {
          errorEl.textContent =
            err instanceof Error ? err.message : "Could not clear the key.";
          errorEl.hidden = false;
        },
      );
    });

    slip.addEventListener("submit", (event) => {
      event.preventDefault();
      const value = input.value.trim();
      if (value.length === 0) {
        errorEl.textContent = "Paste an OpenRouter API key first.";
        errorEl.hidden = false;
        input.focus({ preventScroll: true });
        return;
      }
      errorEl.hidden = true;
      saveBtn.disabled = true;
      void shell.jevKeySave(value).then(
        () => close(true),
        (err: unknown) => {
          saveBtn.disabled = !status.canSave;
          errorEl.textContent =
            err instanceof Error ? err.message : "Could not save the key.";
          errorEl.hidden = false;
        },
      );
    });

    if (status.canSave) input.focus({ preventScroll: true });
    else cancelBtn.focus({ preventScroll: true });
  });
}
