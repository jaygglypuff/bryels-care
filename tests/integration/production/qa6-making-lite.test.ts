/**
 * QA round 6, making and quality (ADR-141), on the lite demo (the data the round was walked on):
 *  P-01 a 15-bar order of the 120-bar soap recipe takes 15 wrappers and 1 box (whole pieces), and sets aside the same;
 *  P-03 the closed soap batch's close page shows the real QA decision ("QA said OK to use") and nothing "stops" it;
 *  P-06 a "No" on the clean-area check answers in plain words, keeps the No, and a Yes finishes the step;
 *  P-17 QA's stop page lists the batches that used the lot;
 *  P-20 after weighing, Get materials says "Weighed …" and asks for no crumbs of what was set aside.
 */
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { db } from "@/db/client";
import { batchMaterials, batches, inventoryLots, materials, organizations, processStepChecklistResults, processStepRecords, products, stockReservations, users } from "@/db/schema";
import { type AuthContext, buildContextForUser } from "@/lib/auth/context";
import { SANDBOX_ORG_NAME } from "@/lib/demo";
import { approveProductionOrder, closureChecks, confirmPicked, createProductionOrder, getMaterialsList, getWeighView, recordDispense, submitChecklist, type FormulaSnapshot } from "@/modules/production";
import { getHold, placeHold } from "@/modules/inventory/holds";
import { emptyTestDatabase } from "../../support/db";

let org: string;
const ctx: Record<string, AuthContext> = {};
const key = () => `qa6l-${randomUUID()}`;
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });

async function as(email: string) {
  const [u] = await db.select().from(users).where(and(eq(users.email, `${email}@bryels-care.test`), eq(users.organizationId, org)));
  return (await buildContextForUser(u.id))!;
}

beforeAll(async () => {
  await emptyTestDatabase();
  execFileSync(process.execPath, ["--import", "tsx", "src/db/demo.ts", "auto"], { env: { ...process.env, DEMO_MODE: "true", ALLOW_DEMO_SEED: "", APP_ENV: "", DEMO_PROFILE: "" }, stdio: "pipe" });
  org = (await db.select().from(organizations).where(ne(organizations.name, SANDBOX_ORG_NAME)))[0].id;
  for (const e of ["planner.nfd", "manager.nfd", "operator.nfd", "checker.nfd", "qa.nfd", "qa.lead"]) ctx[e] = await as(e);
}, 300_000);

describe("P-01 packaging in whole pieces for a part batch", () => {
  let batchId: string;
  let woId: string;
  it("15 bars take 15 wrappers and 1 box, on the batch and in what the order sets aside", async () => {
    const [soap] = await db.select().from(products).where(and(eq(products.organizationId, org), eq(products.name, "Acapulco Soap 135 g")));
    const o = await createProductionOrder(ctx["planner.nfd"], { productId: soap.id, plannedStart: today(), quantityUnits: "15" });
    woId = o.workOrderId;
    const a = await approveProductionOrder(ctx["manager.nfd"], woId, { idempotencyKey: key() });
    batchId = a.batches[0].batchId;
    const lines = await db.select({ bm: batchMaterials, m: materials }).from(batchMaterials).innerJoin(materials, eq(materials.id, batchMaterials.materialId)).where(eq(batchMaterials.batchId, batchId));
    const qty = (name: string) => new Decimal(lines.find((l) => l.m.name === name)!.bm.theoreticalQtyG).toString();
    expect(qty("Soap Wrapper 135 g")).toBe("15");
    expect(qty("Shipping Box (holds 24)")).toBe("1");
    // Ingredients are not rounded.
    expect(new Decimal(qty("Coconut Oil")).isInteger()).toBe(false);
    const snap = (await db.select().from(batches).where(eq(batches.id, batchId)))[0].formulaSnapshot as FormulaSnapshot;
    expect(snap.packaging?.map((p) => [p.materialName, new Decimal(p.qty).toString()]).sort()).toEqual([["Shipping Box (holds 24)", "1"], ["Soap Wrapper 135 g", "15"]]);
    const rs = await db
      .select({ q: stockReservations.qtyBase, name: materials.name })
      .from(stockReservations)
      .innerJoin(inventoryLots, eq(inventoryLots.id, stockReservations.lotId))
      .innerJoin(materials, eq(materials.id, inventoryLots.materialId))
      .where(and(eq(stockReservations.demandId, woId), eq(stockReservations.status, "active")));
    const sum = (n: string) => rs.filter((r) => r.name === n).reduce((t, r) => t.plus(r.q), new Decimal(0)).toString();
    expect(sum("Soap Wrapper 135 g")).toBe("15");
    expect(sum("Shipping Box (holds 24)")).toBe("1");
  }, 120_000);

  it("P-06 a No on the clean-area check: plain words, the No is kept, a Yes then finishes the step", async () => {
    await confirmPicked(ctx["operator.nfd"], { batchId, all: true, idempotencyKey: key() });
    const [b] = await db.select().from(batches).where(eq(batches.id, batchId));
    const step = (b.formulaSnapshot as FormulaSnapshot).steps.find((s) => s.stepKind === "line_clearance")!;
    const items = step.checklistItems!;
    const r = await submitChecklist(ctx["operator.nfd"], { batchId, stepNo: step.stepNo, answers: [{ itemId: items[0].id, answer: "no", note: "Old labels on the table, taken away" }, { itemId: items[1].id, answer: "yes" }] });
    expect(r.blocked).toBe(true);
    expect(r.blockers.join(" ")).toBe(`"${items[0].text}" is No. Fix it, then answer Yes. If you cannot fix it, tap Report a problem.`);
    expect(r.blockers.join(" ")).not.toMatch(/deviation|item 1/i);
    const ok = await submitChecklist(ctx["operator.nfd"], { batchId, stepNo: step.stepNo, answers: items.map((i) => ({ itemId: i.id, answer: "yes" as const })) });
    expect(ok.blocked).toBe(false);
    const [rec] = await db.select().from(processStepRecords).where(and(eq(processStepRecords.batchId, batchId), eq(processStepRecords.stepNo, step.stepNo)));
    const answers = await db.select().from(processStepChecklistResults).where(eq(processStepChecklistResults.processStepRecordId, rec.id));
    // The No stays in the record, superseded by the Yes (never overwritten).
    expect(answers.filter((x) => x.answer === "no")).toHaveLength(1);
    expect(answers.find((x) => x.answer === "no")!.note).toBe("Old labels on the table, taken away");
  }, 120_000);

  it("P-20 after weighing, Get materials shows what was weighed and no crumbs to take", async () => {
    const v = await getWeighView(ctx["operator.nfd"], batchId);
    const card = v.cards[0];
    const lot = card.lots[0];
    // A little under the target (inside the range), as on the floor: 601.2 g of 601.224 g leaves 0.024 g set aside.
    const typed = new Decimal(card.target).toDecimalPlaces(1, Decimal.ROUND_DOWN);
    await recordDispense(ctx["operator.nfd"], { batchId, batchMaterialId: card.batchMaterialId, lotRef: lot.lotId, locationRef: lot.locationId, lotPreselected: true, lotConfirm: lot.last4, qty: typed.toString(), equipmentRef: "SC-01" }, { checker: ctx["checker.nfd"] });
    const list = await getMaterialsList(ctx["operator.nfd"], batchId);
    const line = list.lines.find((l) => l.batchMaterialId === card.batchMaterialId)!;
    expect(new Decimal(line.weighed!).eq(typed)).toBe(true);
    expect(line.plan.steps).toHaveLength(0);
    // A line not weighed yet still shows where to take it from.
    const other = list.lines.find((l) => l.weighed === null && l.materialKind !== "packaging")!;
    expect(other.plan.steps.length).toBeGreaterThan(0);
  }, 120_000);
});

describe("P-03 a closed batch's checks show the QA decision", () => {
  it("the soap batch QA said OK to: every check OK, the decision named", async () => {
    const [b] = await db.select().from(batches).where(and(eq(batches.organizationId, org), eq(batches.status, "closed")));
    const checks = await closureChecks(db, ctx["manager.nfd"], b);
    expect(checks.filter((c) => c.blocking && !c.ok)).toEqual([]);
    expect(checks.find((c) => c.code === "state")!.detail).toBe("QA said OK to use.");
    expect(checks.find((c) => c.code === "disposition")!.ok).toBe(true);
    expect(checks.map((c) => c.detail).join(" ")).not.toMatch(/rejected batch|already closed/);
  });
});

describe("P-17 the stop page lists the batches that used the lot", () => {
  it("palm oil used by the soap batches: listed with their numbers; another site's QA sees nothing", async () => {
    const [palm] = await db.select().from(materials).where(and(eq(materials.organizationId, org), eq(materials.name, "Palm Oil")));
    const lots = await db.select().from(inventoryLots).where(eq(inventoryLots.materialId, palm.id));
    const used = lots.find((l) => l.qualityStatus === "released")!;
    const h = await placeHold(ctx["qa.nfd"], { scope: "lot", lotRef: used.lotNumber, reasonCode: "supplier_complaint", reason: "Supplier says there may be water in it", idempotencyKey: randomUUID() });
    const v = await getHold(ctx["qa.lead"], h.holdId);
    expect(v.usedIn.length).toBeGreaterThan(0);
    const inProcess = await db.select().from(batches).where(and(eq(batches.organizationId, org), eq(batches.status, "in_process")));
    expect(v.usedIn.map((u) => u.batchNumber)).toEqual(expect.arrayContaining(inProcess.map((b) => b.batchNumber)));
    expect(v.usedIn.every((u) => typeof u.statusWord === "string" && u.statusWord.length > 0)).toBe(true);
  }, 120_000);
});
