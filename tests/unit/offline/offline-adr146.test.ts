/**
 * ADR-146: the short task list and the words a person reads about working with no internet.
 * - Only the allow-listed tasks can be saved for later; QA decisions, approvals and money never.
 * - The indicator always says something in words, and the strip appears when the person must know.
 * - Person-facing words never use the old technical words.
 */
import { describe, expect, it } from "vitest";
import { OFFLINE_COMMANDS, OFFLINE_TASKS, SYNC_CONFLICT_REASONS, recordKeyOf } from "@/lib/offline/protocol";
import { CANNOT_SAVE_FOR_LATER, CHECK_STATUS_WORD, ITEM_WORD, NO_INTERNET_SAVE, REASON_WORD, explain, indicator, signOutWarning, savedOnPhone } from "@/lib/offline/words";

const BANNED = /\b(sync(ed|ing)?|conflicts?|queued?|snapshot|workflow|indexeddb|pending|outbox|replay|offline sign-in|device registration)\b/i;

const base = { supported: true, online: true, sending: false, needsSignIn: false, waiting: 0, stuck: 0, problems: 0 };

describe("the offline task list (A-OFF-10)", () => {
  it("only the listed tasks can be saved for later, and they are weigh and count", () => {
    const listed = OFFLINE_TASKS.map((t) => t.command).filter(Boolean);
    expect(Object.keys(OFFLINE_COMMANDS).sort()).toEqual([...listed].sort());
    expect(Object.keys(OFFLINE_COMMANDS).sort()).toEqual(["inventory.stock_count.record", "production.dispense_record.create"]);
    expect(OFFLINE_TASKS.map((t) => t.label)).toEqual(["Weigh an ingredient", "Count stock", "Print the paper batch record"]);
  });

  it("nothing that must be checked live is offline: no QA decision, approval, money, or stock move", () => {
    for (const [type, def] of Object.entries(OFFLINE_COMMANDS)) {
      expect(type).not.toMatch(/^(quality|finance|sales|procurement|hr|identity)\./);
      expect(def.permission).not.toMatch(/\.(approve|post|void|admin)$/);
      expect(type).not.toBe("inventory.movement.transfer");
    }
  });

  it("every command names the record it changes, so work on one record keeps its order", () => {
    expect(recordKeyOf("production.dispense_record.create", { batchMaterialId: "L1" }, "x")).toBe("batch_material:L1");
    expect(recordKeyOf("inventory.stock_count.record", { countId: "C", locationId: "A" }, "x")).toBe("count:C:A");
    expect(recordKeyOf("unknown.thing.do", {}, "x")).toBe("cmd:x");
  });
});

describe("the one connection line (owner: plain words, always visible)", () => {
  it("says Online when all is sent, and how many wait when there is no internet", () => {
    expect(indicator(base)).toMatchObject({ text: "Online", tone: "ok", strip: null });
    expect(indicator({ ...base, online: false, waiting: 3 })).toMatchObject({ text: "Offline · 3 waiting to send", tone: "warn", strip: "Offline — 3 things will be sent when Wi-Fi is back." });
    expect(indicator({ ...base, online: false, waiting: 1 }).strip).toBe("Offline — 1 thing will be sent when Wi-Fi is back.");
    expect(indicator({ ...base, online: false }).strip).toMatch(/weighing and counting still work/);
    expect(indicator({ ...base, sending: true, waiting: 2 }).text).toBe("Sending 2…");
    expect(indicator({ ...base, waiting: 2 }).text).toBe("2 waiting to send");
  });

  it("problems come first, then signing in, then many failed tries", () => {
    expect(indicator({ ...base, online: false, waiting: 2, problems: 1 })).toMatchObject({ text: "1 could not be saved", tone: "bad" });
    expect(indicator({ ...base, needsSignIn: true, waiting: 2 })).toMatchObject({ text: "Sign in to send 2", tone: "warn" });
    expect(indicator({ ...base, waiting: 2, stuck: 2 }).strip).toMatch(/tap Send now/);
  });

  it("the short form fits a 390 px phone (at most 16 characters)", () => {
    for (const s of [base, { ...base, online: false, waiting: 120 }, { ...base, problems: 12 }, { ...base, needsSignIn: true, waiting: 33 }, { ...base, sending: true, waiting: 44 }]) {
      expect(indicator(s).short.length).toBeLessThanOrEqual(16);
    }
  });
});

describe("plain words (ADR-088 grade 5)", () => {
  it("every reason has a why, a what to do and who acts next", () => {
    for (const r of SYNC_CONFLICT_REASONS) {
      const e = explain(r);
      expect(e.why.length).toBeGreaterThan(5);
      expect(e.todo.length).toBeGreaterThan(5);
      expect(["you", "supervisor"]).toContain(e.who);
      expect(REASON_WORD[r]).toBeTruthy();
    }
    expect(explain("validation_failed", "ONLINE_ONLY").who).toBe("you");
    expect(explain("auth_snapshot_expired", "QUEUE_AGE_EXCEEDED").why).toMatch(/3 days/);
  });

  it("no technical words in anything a person reads", () => {
    const strings = [
      NO_INTERNET_SAVE,
      savedOnPhone("Purified Water"),
      ...Object.values(signOutWarning(1)),
      ...Object.values(signOutWarning(3)),
      ...Object.values(ITEM_WORD).map((w) => w.word),
      ...Object.values(REASON_WORD),
      ...Object.values(CHECK_STATUS_WORD),
      ...Object.values(CANNOT_SAVE_FOR_LATER),
      ...SYNC_CONFLICT_REASONS.flatMap((r) => Object.values(explain(r)).filter((v) => v !== "you" && v !== "supervisor")),
      ...[base, { ...base, online: false, waiting: 2 }, { ...base, problems: 2 }, { ...base, needsSignIn: true, waiting: 1 }, { ...base, waiting: 2, stuck: 1 }, { ...base, supported: false, online: false }].flatMap((s) => {
        const i = indicator(s);
        return [i.text, i.short, i.strip ?? ""];
      }),
    ];
    for (const s of strings) expect(s, s).not.toMatch(BANNED);
  });

  it("sign-out keeps the work for the person, and says so", () => {
    const w = signOutWarning(3);
    expect(w.title).toBe("3 things not sent yet");
    expect(w.body).toMatch(/stay on this phone for you/);
    expect(w.body).toMatch(/Nobody else/);
  });
});
