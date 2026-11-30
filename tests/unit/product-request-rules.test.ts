/**
 * ADR-145 "Ask for a new product": the state machine `product_request` (pure rules), its words and the checklist rule.
 */
import { describe, expect, it } from "vitest";
import { PRODUCT_REQUEST_STATUSES } from "@/db/schema/product-requests";
import {
  PRODUCT_REQUEST_CUSTOMER_LABEL,
  PRODUCT_REQUEST_CUSTOMER_NEXT,
  PRODUCT_REQUEST_STAFF_NEXT,
  PRODUCT_REQUEST_STATUS_LABEL,
  PRODUCT_REQUEST_TRANSITIONS,
  canMoveRequest,
  canWithdraw,
  isFinalRequest,
  openRequiredChecks,
} from "@/modules/sales/product-request-rules";
import { statusWord } from "@/ui/status-words";
import { PORTAL_ROLE_BUNDLES } from "@/modules/portal/capabilities";
import { ROLE_BUNDLES } from "@/lib/permissions";

describe("product_request state machine", () => {
  it("has a row, a staff word, a customer word and a next line for every stored state", () => {
    for (const s of PRODUCT_REQUEST_STATUSES) {
      expect(PRODUCT_REQUEST_TRANSITIONS[s], s).toBeDefined();
      expect(PRODUCT_REQUEST_STATUS_LABEL[s], s).toBeTruthy();
      expect(PRODUCT_REQUEST_CUSTOMER_LABEL[s], s).toBeTruthy();
      expect(PRODUCT_REQUEST_CUSTOMER_NEXT[s], s).toMatch(/[.?]$/);
      expect(PRODUCT_REQUEST_STAFF_NEXT[s], s).toMatch(/\.$/);
      expect(statusWord(s, "product_request")).toBe(PRODUCT_REQUEST_STATUS_LABEL[s]);
      expect(statusWord(s, "product_request_customer")).toBe(PRODUCT_REQUEST_CUSTOMER_LABEL[s]);
    }
  });

  it("every move goes to a known state; final states have none", () => {
    for (const [from, moves] of Object.entries(PRODUCT_REQUEST_TRANSITIONS)) {
      for (const m of moves) expect(PRODUCT_REQUEST_STATUSES as readonly string[], `${from} → ${m.to}`).toContain(m.to);
      if (isFinalRequest(from)) expect(moves).toEqual([]);
    }
  });

  it("the happy path, step by step, with the right person at each step", () => {
    expect(canMoveRequest("new", "being_looked_at", "sales")).toBe(true);
    expect(canMoveRequest("being_looked_at", "price_offer_sent", "sales")).toBe(true);
    expect(canMoveRequest("price_offer_sent", "sample_being_made", "customer")).toBe(true);
    expect(canMoveRequest("sample_being_made", "sample_sent", "production")).toBe(true);
    expect(canMoveRequest("sample_sent", "sample_ok", "customer")).toBe(true);
    expect(canMoveRequest("sample_ok", "product_made_ready", "sales")).toBe(true);
    expect(canMoveRequest("product_made_ready", "done", "sales")).toBe(true);
  });

  it("refuses skips and the wrong person", () => {
    expect(canMoveRequest("new", "price_offer_sent", "sales")).toBe(false);
    expect(canMoveRequest("new", "done", "sales")).toBe(false);
    expect(canMoveRequest("sample_being_made", "sample_sent", "sales")).toBe(false);
    expect(canMoveRequest("sample_being_made", "sample_sent", "customer")).toBe(false);
    expect(canMoveRequest("sample_sent", "sample_ok", "production")).toBe(false);
    expect(canMoveRequest("new", "being_looked_at", "customer")).toBe(false);
    expect(canMoveRequest("product_made_ready", "done", "customer")).toBe(false);
    expect(canMoveRequest("done", "declined", "decline")).toBe(false);
  });

  it("a sample that is not OK goes back to being made; an offer can be changed", () => {
    expect(canMoveRequest("sample_sent", "sample_being_made", "customer")).toBe(true);
    expect(canMoveRequest("price_offer_sent", "being_looked_at", "sales")).toBe(true);
  });

  it("the customer withdraws only while nothing is decided; Bryel's Care declines any open request", () => {
    for (const s of ["new", "being_looked_at", "price_offer_sent", "sample_being_made", "sample_sent"]) expect(canWithdraw(s), s).toBe(true);
    for (const s of ["sample_ok", "product_made_ready", "done", "declined", "withdrawn"]) expect(canWithdraw(s), s).toBe(false);
    for (const s of PRODUCT_REQUEST_STATUSES) expect(canMoveRequest(s, "declined", "decline"), s).toBe(!isFinalRequest(s));
  });

  it("required checks that are open block; done, not needed and optional ones do not", () => {
    expect(
      openRequiredChecks([
        { label: "Stability test", required: true, status: "open" },
        { label: "Label review", required: true, status: "done" },
        { label: "FDA", required: true, status: "not_needed" },
        { label: "Artwork", required: false, status: "open" },
      ]),
    ).toEqual(["Stability test"]);
  });
});

describe("who holds what (ADR-145)", () => {
  it("portal: buyers ask, viewers only see", () => {
    expect(PORTAL_ROLE_BUNDLES.portal_buyer.capabilities).toEqual(expect.arrayContaining(["portal.product_request.view", "portal.product_request.create"]));
    expect(PORTAL_ROLE_BUNDLES.portal_viewer.capabilities).toContain("portal.product_request.view");
    expect(PORTAL_ROLE_BUNDLES.portal_viewer.capabilities).not.toContain("portal.product_request.create");
  });
  it("staff: sales handles, QA signs the checklist, the planner sees and makes samples", () => {
    const has = (r: string, p: string) => (ROLE_BUNDLES[r].permissions as readonly string[]).includes(p);
    for (const p of ["view", "create", "edit", "void"]) expect(has("sales_cs", `sales.product_request.${p}`), p).toBe(true);
    expect(has("sales_cs", "sales.product_request.approve")).toBe(false);
    expect(has("qa_qc", "sales.product_request.approve")).toBe(true);
    expect(has("qa_qc", "sales.product_request.edit")).toBe(false);
    expect(has("production_planner", "sales.product_request.view")).toBe(true);
    expect(has("production_planner", "masterdata.formula.edit")).toBe(true);
    expect(has("production_planner", "sales.product_request.edit")).toBe(false);
    expect(has("warehouse_operator", "sales.product_request.view")).toBe(false);
    expect(has("production_operator", "sales.product_request.view")).toBe(false);
    for (const p of ["view", "create", "edit", "approve", "void"]) expect(has("owner_director", `sales.product_request.${p}`), p).toBe(true);
  });
});
