import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { type KeyCrypto, createJevKeyStore } from "./jev-key.ts";

const tempDirs: string[] = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "gaia-jev-key-"));
  tempDirs.push(dir);
  return dir;
}

function fakeCrypto(available = true): KeyCrypto {
  const prefix = "enc:";
  return {
    isEncryptionAvailable: () => available,
    encryptString: (plain) => Buffer.from(`${prefix}${plain}`, "utf8"),
    decryptString: (buf): string => {
      const text = buf.toString("utf8");
      if (!text.startsWith(prefix)) throw new Error("corrupt");
      return text.slice(prefix.length);
    },
  };
}

describe("createJevKeyStore", () => {
  it("asks a Mac's keychain nothing until a key is saved", () => {
    const asked: string[] = [];
    const keychain = fakeCrypto();
    const store = createJevKeyStore({
      dataDir: makeTempDir(),
      platform: "darwin",
      baseEnv: () => ({}),
      crypto: {
        isEncryptionAvailable: () => (
          asked.push("available"),
          keychain.isEncryptionAvailable()
        ),
        encryptString: (key) => (
          asked.push("encrypt"),
          keychain.encryptString(key)
        ),
        decryptString: (key) => (
          asked.push("decrypt"),
          keychain.decryptString(key)
        ),
      },
    });
    expect(store.engineEnv()).toEqual({});
    expect(store.status().canSave).toBe(true);
    expect(asked).toEqual([]);
    expect(store.save("sk-or-test").source).toBe("saved");
    expect(asked).toContain("encrypt");
  });

  it("encrypts, reads, and clears a saved OpenRouter key and enables GAIA_JEV=live", () => {
    const dataDir = makeTempDir();
    const store = createJevKeyStore({
      dataDir,
      platform: "linux",
      crypto: fakeCrypto(true),
      baseEnv: () => ({}),
    });

    expect(store.status()).toEqual({
      configured: false,
      source: "none",
      canSave: true,
    });
    expect(store.engineEnv()).toEqual({});

    expect(store.save("  sk-or-test-123  ")).toEqual({
      configured: true,
      source: "saved",
      canSave: true,
    });

    const raw = readFileSync(join(dataDir, "jev-key.enc"), "utf8");
    expect(raw).not.toBe("sk-or-test-123");
    if (process.platform !== "win32") {
      expect(statSync(join(dataDir, "jev-key.enc")).mode & 0o777).toBe(0o600);
    }

    expect(store.engineEnv()).toEqual({
      OPENROUTER_API_KEY: "sk-or-test-123",
      GAIA_JEV: "live",
    });

    expect(store.clear()).toEqual({
      configured: false,
      source: "none",
      canSave: true,
    });
    expect(store.engineEnv()).toEqual({});
  });

  it("preserves explicit shell OPENROUTER_API_KEY and GAIA_JEV values", () => {
    const dataDir = makeTempDir();
    const store = createJevKeyStore({
      dataDir,
      platform: "linux",
      crypto: fakeCrypto(true),
      baseEnv: () => ({
        OPENROUTER_API_KEY: "sk-or-env",
        GAIA_JEV: "off",
      }),
    });

    store.save("sk-or-saved");
    expect(store.status()).toEqual({
      configured: true,
      source: "env",
      canSave: true,
    });
    expect(store.engineEnv()).toEqual({
      OPENROUTER_API_KEY: "sk-or-env",
      GAIA_JEV: "off",
    });
  });

  it("rejects empty keys and unavailable encryption", () => {
    const dataDir = makeTempDir();
    const store = createJevKeyStore({
      dataDir,
      platform: "linux",
      crypto: fakeCrypto(true),
      baseEnv: () => ({}),
    });
    expect(() => store.save("   ")).toThrow(/non-empty/);

    const unavailable = createJevKeyStore({
      dataDir,
      platform: "linux",
      crypto: fakeCrypto(false),
      baseEnv: () => ({}),
    });
    expect(unavailable.status().canSave).toBe(false);
    expect(() => unavailable.save("sk-or-test")).toThrow(/unavailable/);
  });
});
