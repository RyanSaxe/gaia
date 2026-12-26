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
  return "Paste your OpenRouter API key to have your code judged for quality and importance. Your code is sent to OpenRouter. The key stays encrypted on this computer.";
}

/** What Jev costs, as far as it can be said of any project. */
const PRICE =
  "The first visit costs about 20 cents for a project of 100 files and about a dollar for one of 500.";

/** What a person needs to know of the open project, and what they can decide for it. */
export interface ProjectLimit {
  /** What he has cost it this month, and what to do if he could not be asked. Null when there is nothing to say. */
  readonly says: string | null;
  /** The most Jev may cost it in a month, in US dollars. Null is no limit. */
  readonly usd: number | null;
  readonly set: (usd: number | null) => void;
}

/** The part of the dialog about one project, and its limit as it is typed now. The form isn't sent while that is no amount. */
function limitPart({ says, usd }: ProjectLimit): {
  readonly elements: readonly HTMLElement[];
  readonly typed: () => number | null;
} {
  const note = document.createElement("p");
  note.className = "wait-key-note";
  note.textContent = says;
  note.hidden = says === null;
  const label = document.createElement("label");
  label.className = "wait-key-note wait-key-limit";
  const input = document.createElement("input");
  input.type = "number";
  input.min = "0";
  input.step = "any";
  input.placeholder = "No limit";
  input.className = "wait-key-input";
  input.value = usd === null ? "" : String(usd);
  label.append(
    "At most this many dollars a month for this project. Leave it empty for no limit.",
    input,
  );
  return {
    elements: [note, label],
    typed: (): number | null =>
      input.value === "" ? null : input.valueAsNumber,
  };
}

/**
 * Opens the paper-slip dialog for saving or clearing the OpenRouter key, and
 * with `limit` for what the open project may cost. Resolves true when a key was
 * saved or cleared, and false otherwise.
 */
export async function openKeySlip(
  host: HTMLElement = document.body,
  limit?: ProjectLimit,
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

    const price = document.createElement("p");
    price.className = "wait-key-note";
    price.textContent = PRICE;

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
    saveBtn.textContent = limit === undefined ? "Save key" : "Save";
    saveBtn.disabled = !status.canSave && limit === undefined;

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.textContent = "Cancel";

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.textContent = "Clear key";
    clearBtn.hidden = status.source !== "saved";

    choices.append(saveBtn, clearBtn, cancelBtn);
    const project = limit === undefined ? undefined : limitPart(limit);
    slip.append(
      title,
      note,
      price,
      input,
      ...(project?.elements ?? []),
      errorEl,
      choices,
    );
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
        () => {
          errorEl.textContent = "Could not clear the key.";
          errorEl.hidden = false;
        },
      );
    });

    slip.addEventListener("submit", (event) => {
      event.preventDefault();
      const value = input.value.trim();
      if (limit !== undefined && project !== undefined) {
        const usd = project.typed();
        if (usd !== limit.usd) limit.set(usd);
        if (value.length === 0) {
          close(false);
          return;
        }
      }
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
        () => {
          saveBtn.disabled = !status.canSave;
          errorEl.textContent = "Could not save the key.";
          errorEl.hidden = false;
        },
      );
    });

    if (status.canSave) input.focus({ preventScroll: true });
    else cancelBtn.focus({ preventScroll: true });
  });
}
