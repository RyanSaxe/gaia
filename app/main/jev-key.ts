// Encrypts and stores the user's OpenRouter API key in Electron's userData
// directory via `safeStorage`. The plaintext key stays inside the main process
// and the spawned engine's environment; it is never returned to the renderer.
//
// On macOS any question to `safeStorage` may make the system ask the person for the
// password of their keychain, in a window. So it is only asked when a key lies there
// or is about to be saved.

import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

export interface KeyCrypto {
  isEncryptionAvailable(): boolean;
  encryptString(plainText: string): Buffer;
  decryptString(encrypted: Buffer): string;
}

export type KeySource = "env" | "saved" | "none";

export interface KeyStatus {
  readonly configured: boolean;
  readonly source: KeySource;
  readonly canSave: boolean;
}

export interface JevKeyStore {
  status(): KeyStatus;
  save(rawKey: string): KeyStatus;
  clear(): KeyStatus;
  engineEnv(): NodeJS.ProcessEnv;
}

export interface JevKeyStoreOptions {
  readonly dataDir: string;
  readonly crypto: KeyCrypto;
  readonly platform: NodeJS.Platform;
  readonly baseEnv?: () => NodeJS.ProcessEnv;
}

const KEY_FILE = "jev-key.enc";

export function createJevKeyStore(options: JevKeyStoreOptions): JevKeyStore {
  const filePath = join(options.dataDir, KEY_FILE);
  const readBaseEnv = options.baseEnv ?? ((): NodeJS.ProcessEnv => process.env);

  const readSavedKey = (): string | null => {
    if (!existsSync(filePath) || !options.crypto.isEncryptionAvailable()) {
      return null;
    }
    try {
      const decrypted = options.crypto
        .decryptString(readFileSync(filePath))
        .trim();
      return decrypted.length > 0 ? decrypted : null;
    } catch {
      return null;
    }
  };

  const status = (): KeyStatus => {
    const envKey = readBaseEnv().OPENROUTER_API_KEY?.trim();
    // Every Mac has a keychain. Whether Gaia may use it shows when a key is saved.
    const canSave =
      options.platform === "darwin" || options.crypto.isEncryptionAvailable();
    if (envKey !== undefined && envKey.length > 0) {
      return { configured: true, source: "env", canSave };
    }
    if (readSavedKey() !== null) {
      return { configured: true, source: "saved", canSave };
    }
    return { configured: false, source: "none", canSave };
  };

  return {
    status,
    save(rawKey): KeyStatus {
      const key = rawKey.trim();
      if (key.length === 0) {
        throw new Error("Enter a non-empty OpenRouter API key.");
      }
      if (!options.crypto.isEncryptionAvailable()) {
        throw new Error(
          "Secure key storage is unavailable on this system; set OPENROUTER_API_KEY in your environment instead.",
        );
      }
      mkdirSync(options.dataDir, { recursive: true });
      const encrypted = options.crypto.encryptString(key);
      writeFileSync(filePath, encrypted, { mode: 0o600 });
      return status();
    },
    clear(): KeyStatus {
      rmSync(filePath, { force: true });
      return status();
    },
    engineEnv(): NodeJS.ProcessEnv {
      const base = { ...readBaseEnv() };
      const envKey = base.OPENROUTER_API_KEY?.trim();
      if (envKey !== undefined && envKey.length > 0) return base;
      const saved = readSavedKey();
      if (saved === null) return base;
      return {
        ...base,
        OPENROUTER_API_KEY: saved,
        ...(base.GAIA_JEV === undefined ? { GAIA_JEV: "live" } : {}),
      };
    },
  };
}
