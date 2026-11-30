import { sql } from "drizzle-orm";
import { type AnyPgColumn, boolean, check, date, index, integer, jsonb, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { QTY, createdAt, id, updatedAt } from "./_common";
import { organizations, sites, users } from "./identity";
import { formulaRevisions, formulas, locations, materials, products } from "./masterdata";
import { routingRevisions } from "./engineering";
import { inventoryLots, stockMovements } from "./inventory";
import { salesOrderLines, salesOrders } from "./sales";
import { stockReservations } from "./reservations";
import { batchMaterials, batches } from "./production";
import { productionLines } from "./org";

/**
 * Production planning (Wave 2 W2A, backlog E-3-03 and E-5-07; docs/data-model.md §3.5, §6.3;
 * docs/process-maps.md W05-01..05).
 *
 * production_plans → production_plan_lines → work_orders → batches. A work order resolves the
 * approved effective formula and routing revisions at `planned` (V-REV) and reserves released lots
 * by FEFO at `released` (stock_reservations with demand_type = 'work_order'). Staging by scan moves
 * reserved lots to a production staging location and re-reserves them for the batch
 * (demand_type = 'batch'); every scan is one batch_material_stagings row and one ledger movement.
 */

const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(","));

/** Production lines: one table, owned by master data (W2G, src/db/schema/org.ts); W2A work orders reference it. */
export const PRODUCTION_PLAN_STATUSES = ["draft", "approved", "closed"] as const;

/** A planning period of a site built from demand (W05-01, FR-production-13). Optional approval gate (A-PROC-30). */
export const productionPlans = pgTable(
  "production_plans",
  {
    id: id(),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id),
    siteId: uuid("site_id").notNull().references(() => sites.id),
    planNumber: text("plan_number").notNull(),
    status: text("status").notNull().default("draft"),
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    notes: text("notes"),
    /** `approval?` set (docs/data-model.md §1.3): SoD enforced by the service via approvals.sod.production_plan. */
    submittedBy: uuid("submitted_by").references(() => users.id),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    approvedBy: uuid("approved_by").references(() => users.id),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    approvalNote: text("approval_note"),
    statusChangedAt: timestamp("status_changed_at", { withTimezone: true }).notNull().defaultNow(),
    statusChangedBy: uuid("status_changed_by").notNull().references(() => users.id),
    createdBy: uuid("created_by").notNull().references(() => users.id),
    createdAt: createdAt(),
    updatedBy: uuid("updated_by").notNull().references(() => users.id),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("production_plans_org_number_uq").on(t.organizationId, t.planNumber),
    index("production_plans_site_status_idx").on(t.siteId, t.status),
    check("ck_production_plans_status", sql`${t.status} in (${inList(PRODUCTION_PLAN_STATUSES)})`),
    check("ck_production_plans_period", sql`${t.periodStart} <= ${t.periodEnd}`),
  ],
);

export const PLAN_LINE_SOURCES = ["sales_order", "min_stock", "manual"] as const;

/**
 * One SKU need of a plan. Demand figures are frozen when the plan is built (what the planner saw);
 * material availability is recomputed live on the plan page. Converting the line creates a draft
 * work order linked by work_orders.production_plan_line_id; nothing is created automatically.
 */
export const productionPlanLines = pgTable(
  "production_plan_lines",
  {
    id: id(),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id),
    siteId: uuid("site_id").notNull().references(() => sites.id),
    productionPlanId: uuid("production_plan_id").notNull().references(() => productionPlans.id),
    lineNo: integer("line_no").notNull(),
    productId: uuid("product_id").notNull().references(() => products.id),
    source: text("source").notNull(),
    salesOrderId: uuid("sales_order_id").references(() => salesOrders.id),
    salesOrderLineId: uuid("sales_order_line_id").references(() => salesOrderLines.id),
    /** Demand in finished units (pcs) by source, frozen at build. */
    demandUnits: numeric("demand_units", QTY).notNull(),
    onHandUnits: numeric("on_hand_units", QTY).notNull().default("0"),
    availableUnits: numeric("available_units", QTY).notNull().default("0"),
    openWorkOrderUnits: numeric("open_work_order_units", QTY).notNull().default("0"),
    minStockUnits: numeric("min_stock_units", QTY),
    /** Planned quantity (units) the planner intends to make; defaults to the net requirement. */
    qtyUnits: numeric("qty_units", QTY).notNull(),
    targetDate: date("target_date").notNull(),
    notes: text("notes"),
    createdBy: uuid("created_by").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("production_plan_lines_plan_line_uq").on(t.productionPlanId, t.lineNo),
    check("ck_production_plan_lines_source", sql`${t.source} in (${inList(PLAN_LINE_SOURCES)})`),
    check("ck_production_plan_lines_qty", sql`${t.qtyUnits} > 0 and ${t.demandUnits} >= 0`),
  ],
);

/** Minimum finished-goods stock per SKU and site for planning (W05-01 "min-stock"; owner-maintained data, A-W2A-06). */
export const productMinStock = pgTable(
  "product_min_stock",
  {
    id: id(),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id),
    siteId: uuid("site_id").notNull().references(() => sites.id),
    productId: uuid("product_id").notNull().references(() => products.id),
    minStockUnits: numeric("min_stock_units", QTY).notNull(),
    updatedBy: uuid("updated_by").notNull().references(() => users.id),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("product_min_stock_site_product_uq").on(t.siteId, t.productId), check("ck_product_min_stock_qty", sql`${t.minStockUnits} >= 0`)],
);

export const WORK_ORDER_STATUSES = ["draft", "planned", "released", "in_progress", "completed", "closed", "cancelled"] as const;

/** ADR-104 §4: the stored batch plan of a production order (work_orders.batch_plan). */
export type BatchPlanStored = {
  mode: "split" | "one" | "custom";
  /** Planned size of each batch in grams, in batch order. */
  sizesG: string[];
  /** Pieces each batch is planned to make. */
  pieces: string[];
  /** Largest batch (grams) the plan was checked against, and where it came from (equipment code or "recipe"). */
  largestG: string | null;
  largestFrom: string | null;
};

/**
 * Planning record that batches execute (docs/data-model.md §3.5 `work_orders`, §6.3). Release
 * (`production.work_order.approve`, planned → released) is the approval and fills the approval
 * columns; separation of duties follows setting approvals.sod.work_order (A-PM-14).
 */
export const workOrders = pgTable(
  "work_orders",
  {
    id: id(),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id),
    siteId: uuid("site_id").notNull().references(() => sites.id),
    workOrderNumber: text("work_order_number").notNull(),
    status: text("status").notNull().default("draft"),
    productId: uuid("product_id").notNull().references(() => products.id),
    formulaId: uuid("formula_id").notNull().references(() => formulas.id),
    /** Resolved at `planned`: approved and effective on planned_start (V-REV). */
    formulaRevisionId: uuid("formula_revision_id").references(() => formulaRevisions.id),
    routingRevisionId: uuid("routing_revision_id").references(() => routingRevisions.id),
    productionLineId: uuid("production_line_id").references(() => productionLines.id),
    productionPlanLineId: uuid("production_plan_line_id").references(() => productionPlanLines.id),
    salesOrderId: uuid("sales_order_id").references(() => salesOrders.id),
    /**
     * ADR-144: the customer order line this order makes ("Make for this order" from a line). A line with choices
     * (Scent, label text) gets only the pieces of the production orders made for it; the floor reads the choices.
     */
    salesOrderLineId: uuid("sales_order_line_id").references(() => salesOrderLines.id),
    /**
     * ADR-138: what an order with no customer order is made for: stock | online_shop | samples | other (with a note).
     * Null = for stock. Information only: the cover rule still treats it as for stock (order-cover-rule.ts).
     */
    madeFor: text("made_for"),
    madeForNote: text("made_for_note"),
    /** Total bulk quantity = batch_count × batch_size_base (base unit of the formula, g). */
    qtyPlannedBase: numeric("qty_planned_base", QTY).notNull(),
    baseUom: text("base_uom").notNull().default("g"),
    batchCount: integer("batch_count").notNull(),
    batchSizeBase: numeric("batch_size_base", QTY).notNull(),
    /**
     * ADR-104 §4 batch plan: how the pieces were split into batches (split | one | custom), each batch's
     * planned size in grams (`sizesG`, one per batch, sum = qty_planned_base) and pieces, and the largest
     * batch used to check it. Null = every batch is batch_size_base (older orders, the kg path).
     */
    batchPlan: jsonb("batch_plan").$type<BatchPlanStored>(),
    /** Finished units the planner aims for (informational; from a plan line or typed). */
    targetUnits: numeric("target_units", QTY),
    plannedStart: date("planned_start").notNull(),
    plannedEnd: date("planned_end").notNull(),
    /** ADR-080 (V2-2): the date the products are needed (customer order date, else typed). Late = before today and not Done. */
    neededBy: date("needed_by"),
    priority: integer("priority").notNull().default(5),
    assignedPlannerId: uuid("assigned_planner_id").references(() => users.id),
    assignedSupervisorId: uuid("assigned_supervisor_id").references(() => users.id),
    /** ADR-082: the person who makes this order ("My work"); null = open for anyone at the site. */
    assignedOperatorId: uuid("assigned_operator_id").references(() => users.id),
    notes: text("notes"),
    /** Shortages found at release (material id → required/reserved/short); live figures are recomputed. */
    releaseShortages: jsonb("release_shortages"),
    releasedWithShortage: boolean("released_with_shortage").notNull().default(false),
    cancelReason: text("cancel_reason"),
    /**
     * QA6 P-05 (ADR-141): an order in progress ended with what was made (the batches not started are dropped). Why,
     * who and when; the order moves in_progress → completed through the state machine with this reason.
     */
    endedEarlyReason: text("ended_early_reason"),
    endedEarlyBy: uuid("ended_early_by").references(() => users.id),
    endedEarlyAt: timestamp("ended_early_at", { withTimezone: true }),
    submittedBy: uuid("submitted_by").references(() => users.id),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    approvedBy: uuid("approved_by").references(() => users.id),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    approvalNote: text("approval_note"),
    statusChangedAt: timestamp("status_changed_at", { withTimezone: true }).notNull().defaultNow(),
    statusChangedBy: uuid("status_changed_by").notNull().references(() => users.id),
    createdBy: uuid("created_by").notNull().references(() => users.id),
    createdAt: createdAt(),
    updatedBy: uuid("updated_by").notNull().references(() => users.id),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("work_orders_org_number_uq").on(t.organizationId, t.workOrderNumber),
    index("work_orders_site_status_idx").on(t.siteId, t.status),
    index("work_orders_plan_line_idx").on(t.productionPlanLineId),
    check("ck_work_orders_status", sql`${t.status} in (${inList(WORK_ORDER_STATUSES)})`),
    check("ck_work_orders_qty", sql`${t.qtyPlannedBase} > 0 and ${t.batchSizeBase} > 0 and ${t.batchCount} > 0`),
    check("ck_work_orders_batch_plan", sql`${t.batchPlan} is null or jsonb_array_length(${t.batchPlan}->'sizesG') = ${t.batchCount}`),
    check("ck_work_orders_dates", sql`${t.plannedEnd} >= ${t.plannedStart}`),
    check("ck_work_orders_priority", sql`${t.priority} between 1 and 9`),
    check("ck_work_orders_revisions", sql`${t.status} in ('draft','cancelled') or (${t.formulaRevisionId} is not null and ${t.routingRevisionId} is not null)`),
    check("ck_work_orders_release", sql`${t.status} not in ('released','in_progress','completed','closed') or (${t.approvedBy} is not null and ${t.approvedAt} is not null)`),
    check("ck_work_orders_cancel", sql`${t.status} <> 'cancelled' or ${t.cancelReason} is not null`),
    check("ck_work_orders_ended_early", sql`${t.endedEarlyReason} is null or (length(trim(${t.endedEarlyReason})) >= 5 and ${t.endedEarlyBy} is not null and ${t.endedEarlyAt} is not null and ${t.status} in ('completed','closed'))`),
    // ADR-138: "Made for" only on orders with no customer order; "other" says what for.
    check("ck_work_orders_made_for", sql`${t.madeFor} is null or (${t.madeFor} in ('stock','online_shop','samples','other') and ${t.salesOrderId} is null)`),
    check("ck_work_orders_sales_line", sql`${t.salesOrderLineId} is null or ${t.salesOrderId} is not null`),
    index("work_orders_sales_line_idx").on(t.salesOrderLineId),
    check("ck_work_orders_made_for_note", sql`coalesce(${t.madeFor}, '') <> 'other' or coalesce(length(trim(${t.madeForNote})), 0) >= 3`),
  ],
);

/** Shape of docs/data-model.md §6.1; written in the same transaction as the status change. */
export const workOrderStateTransitions = pgTable(
  "work_order_state_transitions",
  {
    id: id(),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id),
    siteId: uuid("site_id").notNull().references(() => sites.id),
    workOrderId: uuid("work_order_id").notNull().references(() => workOrders.id),
    fromState: text("from_state"),
    toState: text("to_state").notNull(),
    actorId: uuid("actor_id").notNull().references(() => users.id),
    reason: text("reason"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    correlationId: uuid("correlation_id").notNull(),
  },
  (t) => [index("work_order_transitions_wo_idx").on(t.workOrderId, t.occurredAt)],
);

/**
 * Changes of what a batch line uses (append-only, src/db/sql/adr104.sql):
 * - `qa_lot` (CX-MAT, docs/permissions-matrix.md §5.3): qa_qc lets staging use another released lot of the
 *   SAME material instead of the reserved one;
 * - `floor_lot` (ADR-104 §1a): the operator takes another released lot of the same ingredient at the weigh
 *   card, with a one-tap reason when it is not the first to expire (`reason_code`);
 * - `alternative` (ADR-104 §1b): the recipe's approved alternative for the line (bom_line_alternatives);
 * - `approved_other` (ADR-104 §1b): another ingredient asked for on the floor and approved by QA
 *   (material_substitution_requests). The line is swapped for this batch only (`new_batch_material_id`).
 * `approved_by` is the person who made the change (operator for floor_lot/alternative, QA otherwise).
 */
export const BATCH_MATERIAL_SUBSTITUTION_KINDS = ["qa_lot", "floor_lot", "alternative", "approved_other"] as const;
export type BatchMaterialSubstitutionKind = (typeof BATCH_MATERIAL_SUBSTITUTION_KINDS)[number];
export const batchMaterialSubstitutions = pgTable(
  "batch_material_substitutions",
  {
    id: id(),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id),
    siteId: uuid("site_id").notNull().references(() => sites.id),
    batchId: uuid("batch_id").notNull().references((): AnyPgColumn => batches.id),
    batchMaterialId: uuid("batch_material_id").notNull().references((): AnyPgColumn => batchMaterials.id),
    /** Null for a batch made without a production order (ADR-104). */
    workOrderId: uuid("work_order_id").references(() => workOrders.id),
    materialId: uuid("material_id").notNull().references(() => materials.id),
    expectedLotId: uuid("expected_lot_id").references(() => inventoryLots.id),
    /** Required for lot changes; for an ingredient swap the lot set aside for the new ingredient, if any. */
    substituteLotId: uuid("substitute_lot_id").references(() => inventoryLots.id),
    substituteLocationId: uuid("substitute_location_id").references(() => locations.id),
    qtyBase: numeric("qty_base", QTY).notNull(),
    reason: text("reason").notNull(),
    newReservationId: uuid("new_reservation_id").references(() => stockReservations.id),
    approvedBy: uuid("approved_by").notNull().references(() => users.id),
    approvedAt: timestamp("approved_at", { withTimezone: true }).notNull().defaultNow(),
    // ADR-104 §1
    kind: text("kind").notNull().default("qa_lot"),
    /** floor_lot: used_up | damaged | cant_reach | other | first_to_expire (A-FD-01, configuration for QA review). */
    reasonCode: text("reason_code"),
    /** alternative / approved_other: the ingredient used instead, and the new batch line. */
    substituteMaterialId: uuid("substitute_material_id").references(() => materials.id),
    newBatchMaterialId: uuid("new_batch_material_id").references((): AnyPgColumn => batchMaterials.id),
    requestId: uuid("request_id"),
    requestedBy: uuid("requested_by").references(() => users.id),
    idempotencyKey: text("idempotency_key"),
  },
  (t) => [
    index("batch_material_substitutions_batch_idx").on(t.batchId),
    uniqueIndex("batch_material_substitutions_idem_uq").on(t.organizationId, t.idempotencyKey).where(sql`${t.idempotencyKey} is not null`),
    check("ck_batch_material_substitutions_kind", sql`${t.kind} in (${inList(BATCH_MATERIAL_SUBSTITUTION_KINDS)})`),
    check("ck_batch_material_substitutions_lot_kinds", sql`${t.kind} not in ('qa_lot', 'floor_lot') or (${t.substituteLotId} is not null and ${t.substituteLocationId} is not null)`),
    check("ck_batch_material_substitutions_swap", sql`${t.kind} not in ('alternative', 'approved_other') or (${t.substituteMaterialId} is not null and ${t.newBatchMaterialId} is not null)`),
    check("ck_batch_material_substitutions_qty", sql`${t.qtyBase} > 0`),
    check("ck_batch_material_substitutions_lots", sql`${t.expectedLotId} is null or ${t.expectedLotId} <> ${t.substituteLotId}`),
    check("ck_batch_material_substitutions_reason", sql`length(btrim(${t.reason})) >= 5`),
  ],
);

/**
 * One staging scan (W05-05): a reserved lot moved to the staging location for a batch ingredient.
 * Append-only; corrections are a reversal of the movement plus a new scan.
 */
export const batchMaterialStagings = pgTable(
  "batch_material_stagings",
  {
    id: id(),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id),
    siteId: uuid("site_id").notNull().references(() => sites.id),
    batchId: uuid("batch_id").notNull().references((): AnyPgColumn => batches.id),
    batchMaterialId: uuid("batch_material_id").notNull().references((): AnyPgColumn => batchMaterials.id),
    workOrderId: uuid("work_order_id").notNull().references(() => workOrders.id),
    lotId: uuid("lot_id").notNull().references(() => inventoryLots.id),
    fromLocationId: uuid("from_location_id").notNull().references(() => locations.id),
    toLocationId: uuid("to_location_id").notNull().references(() => locations.id),
    qtyBase: numeric("qty_base", QTY).notNull(),
    baseUom: text("base_uom").notNull(),
    movementId: uuid("movement_id").notNull().references(() => stockMovements.id),
    /** Reservation that now holds the staged quantity for the batch (demand_type = 'batch'). */
    batchReservationId: uuid("batch_reservation_id").references(() => stockReservations.id),
    substitutionId: uuid("substitution_id").references(() => batchMaterialSubstitutions.id),
    stagedBy: uuid("staged_by").notNull().references(() => users.id),
    stagedAt: timestamp("staged_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("batch_material_stagings_batch_idx").on(t.batchId, t.batchMaterialId),
    index("batch_material_stagings_wo_idx").on(t.workOrderId),
    check("ck_batch_material_stagings_qty", sql`${t.qtyBase} > 0`),
    check("ck_batch_material_stagings_locations", sql`${t.fromLocationId} <> ${t.toLocationId}`),
  ],
);

/**
 * Production flow v2 (ADR-080 §2, slice V2-3): the "Materials list" ticks. One row per action on an
 * ingredient line of a batch: `taken` (brought to the line), `not_needed` (already in the room; it
 * never removes or skips the weighing) or `untaken` (tick withdrawn while the batch is still planned).
 * Append-only: the current state of a line is its latest row; nothing is updated or deleted. With
 * `production.prepare.move_stock` off a tick moves no stock; with it on the tick also posts the
 * staging transfer (`stagingId`).
 */
export const BATCH_MATERIAL_PICK_ACTIONS = ["taken", "not_needed", "untaken"] as const;
export type BatchMaterialPickAction = (typeof BATCH_MATERIAL_PICK_ACTIONS)[number];
export const batchMaterialPicks = pgTable(
  "batch_material_picks",
  {
    id: id(),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id),
    siteId: uuid("site_id").notNull().references(() => sites.id),
    batchId: uuid("batch_id").notNull().references((): AnyPgColumn => batches.id),
    batchMaterialId: uuid("batch_material_id").notNull().references((): AnyPgColumn => batchMaterials.id),
    action: text("action").notNull(),
    /** The lot shown on the list when the line was ticked (null: no lot set aside, e.g. a batch without an order). */
    lotId: uuid("lot_id").references(() => inventoryLots.id),
    /** Lot label scanned when `production.prepare.scan_lots` is on. */
    scannedLotCode: text("scanned_lot_code"),
    /** How `scannedLotCode` was given: `scan` or `typed` (the printed lot number typed, A-SCAN-TYPED-01). */
    lotEntryMode: text("lot_entry_mode"),
    /** Staging transfer posted with the tick when `production.prepare.move_stock` is on. */
    stagingId: uuid("staging_id").references((): AnyPgColumn => batchMaterialStagings.id),
    reason: text("reason"),
    pickedBy: uuid("picked_by").notNull().references(() => users.id),
    pickedAt: timestamp("picked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("batch_material_picks_batch_idx").on(t.batchId, t.batchMaterialId, t.pickedAt),
    check("ck_batch_material_picks_action", sql`${t.action} in (${inList(BATCH_MATERIAL_PICK_ACTIONS)})`),
    check("ck_batch_material_picks_lot_mode", sql`${t.lotEntryMode} is null or ${t.lotEntryMode} in ('scan','typed')`),
    check("ck_batch_material_picks_reason", sql`${t.action} <> 'not_needed' or length(btrim(coalesce(${t.reason}, ''))) >= 3`),
  ],
);
