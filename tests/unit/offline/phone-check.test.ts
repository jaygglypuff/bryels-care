/**
 * ADR-146 §6: "Check this phone" for IT. Every line says OK or what to do in plain words; a broken browser API never
 * breaks the check (it reads as "not OK" with the fix).
 */
import { describe, expect, it } from "vitest";
import { type CheckEnv, checkPhone } from "@/lib/offline/check";

const NOW = new Date("2026-12-03T08:00:00Z");
const good: CheckEnv = {
  controlled: () => true,
  offlinePageSaved: async () => true,
  storeWorks: async () => true,
  storageKept: async () => true,
  spaceLeft: async () => 500 * 1024 * 1024,
  backgroundSync: () => true,
  referenceAt: () => "2026-12-03T07:30:00Z",
  serverTime: async () => "2026-12-03T08:01:00Z",
  now: () => NOW,
};
const BANNED = /\b(sync(ed|ing)?|conflicts?|queued?|snapshot|workflow|indexeddb|pending|outbox|replay|service worker)\b/i;

describe("checkPhone", () => {
  it("a ready phone is OK on every line", async () => {
    const lines = await checkPhone(good);
    expect(lines.map((l) => l.key)).toEqual(["worker", "page", "store", "kept", "space", "background", "data", "server"]);
    expect(lines.every((l) => l.ok)).toBe(true);
  });

  it("a fresh phone says what to do, in plain words", async () => {
    const lines = await checkPhone({
      ...good,
      controlled: () => false,
      offlinePageSaved: async () => false,
      storeWorks: async () => {
        throw new Error("private mode");
      },
      storageKept: async () => false,
      spaceLeft: async () => 10 * 1024 * 1024,
      backgroundSync: () => false,
      referenceAt: () => null,
      serverTime: async () => "2026-12-03T08:30:00Z",
    });
    const by = Object.fromEntries(lines.map((l) => [l.key, l]));
    expect(by.worker.ok).toBe(false);
    expect(by.worker.text).toMatch(/Open the app once with Wi-Fi/);
    expect(by.store.text).toMatch(/Private/);
    expect(by.kept.ok).toBe(false);
    expect(by.space.text).toBe("Only 10 MB. Free some space on the phone.");
    expect(by.background.ok).toBe(true);
    expect(by.background.text).toMatch(/iPhone/);
    expect(by.data.text).toMatch(/Not saved/);
    expect(by.server.text).toMatch(/30 minutes off/);
    for (const l of lines) expect(`${l.label} ${l.text}`).not.toMatch(BANNED);
  });

  it("old offline data and no server are told apart from a broken phone", async () => {
    const lines = await checkPhone({ ...good, referenceAt: () => "2026-12-01T08:00:00Z", serverTime: async () => null });
    const by = Object.fromEntries(lines.map((l) => [l.key, l]));
    expect(by.data).toMatchObject({ ok: false, text: "Old (48 h). Tap Send now with Wi-Fi." });
    expect(by.server.text).toMatch(/fine for working offline/);
  });
});
