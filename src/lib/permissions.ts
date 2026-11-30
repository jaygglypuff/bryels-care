/**
 * MVP subset of the permission catalogue (docs/permissions-matrix.md §2).
 * Strings follow module.entity.action.
 */
export const PERMISSIONS = [
  // identity / platform
  "identity.user.view",
  "identity.user.admin",
  "identity.role.view",
  "platform.audit.view",
  "masterdata.site.view",
  // master data
  "masterdata.material.view",
  "masterdata.material.create",
  "masterdata.product.view",
  "masterdata.product.create",
  "masterdata.formula.view",
  "masterdata.location.view",
  "masterdata.customer.view",
  "masterdata.customer.create",
  // inventory
  "inventory.lot.view",
  "inventory.movement.view",
  "inventory.movement.post",
  // production
  "production.batch.view",
  "production.batch.create",
  "production.batch.edit",
  "production.dispense_record.create",
  "production.dispense_record.approve",
  "production.batch.submit",
  // quality
  "quality.disposition.view",
  "quality.disposition.approve",
  "quality.test_result.create",
  "quality.genealogy.view",
  // sales
  "sales.sales_order.view",
  "sales.sales_order.create",
  "sales.sales_order.approve",
  "sales.allocation.post",
  "sales.shipment.post",
  "sales.shipment.view",
  // analytics
  "analytics.dashboard.view",
  // Wave 1 W1D: production engineering master data (US-3-01..04; docs/permissions-matrix.md §2.2, §2.5, §2.6)
  "masterdata.formula.create",
  "masterdata.formula.edit",
  "masterdata.formula.submit",
  "masterdata.formula.approve",
  "masterdata.formula.void",
  "masterdata.formula.export",
  "masterdata.routing.view",
  "masterdata.routing.create",
  "masterdata.routing.edit",
  "masterdata.routing.submit",
  "masterdata.routing.approve",
  "masterdata.work_instruction.view",
  "masterdata.work_instruction.create",
  "masterdata.work_instruction.submit",
  "masterdata.work_instruction.approve",
  "quality.inspection_plan.view",
  "quality.inspection_plan.create",
  "quality.inspection_plan.edit",
  "quality.inspection_plan.approve",
  "masterdata.equipment.view",
  "masterdata.equipment.edit",
  "masterdata.equipment.approve",
  "masterdata.equipment.admin",
  "production.equipment_use.create",
  "production.equipment_override.approve",
  // Wave 1 W1B: receiving, suppliers, supplier documents, file attachments, holds (US-2-06..US-2-10)
  "masterdata.supplier.view",
  "masterdata.supplier.create",
  "masterdata.supplier.edit",
  "masterdata.supplier.export",
  "procurement.goods_receipt.view",
  "procurement.goods_receipt.create",
  "procurement.goods_receipt.post",
  "procurement.goods_receipt.export",
  "procurement.goods_receipt.void",
  "procurement.receipt_discrepancy.approve",
  "procurement.supplier_lot_document.view",
  "procurement.supplier_lot_document.create",
  "documents.file_attachment.view",
  "documents.file_attachment.create",
  "documents.file_attachment.export",
  "documents.file_attachment.void",
  "quality.hold.view",
  "quality.hold.create",
  "quality.hold.approve",
  "inventory.held_stock_issue.approve",
  // Wave 1 W1C: scan-move, containers, counts, adjustments, reservations (E-2-04, E-2-05)
  "inventory.lot.edit",
  "inventory.lot.export",
  "inventory.lot.create",
  "inventory.intersite_transfer.post",
  "inventory.container.view",
  "inventory.container.create",
  "inventory.container.edit",
  "inventory.container.export",
  "inventory.stock_count.view",
  "inventory.stock_count.create",
  "inventory.stock_count.submit",
  "inventory.stock_count.approve",
  "inventory.stock_count.post",
  "inventory.stock_count.export",
  "inventory.adjustment.view",
  "inventory.adjustment.create",
  "inventory.adjustment.submit",
  "inventory.adjustment.approve",
  "inventory.adjustment.post",
  "inventory.adjustment.export",
  "inventory.reservation.view",
  "inventory.reservation.create",
  "inventory.reservation.void",
  // Wave 1 W1E: documents, labels and scanning (E-2-03; docs/permissions-matrix.md §3.2, §3.3, §3.7)
  "documents.template.view",
  "documents.template.create",
  "documents.template.edit",
  "documents.template.submit",
  "documents.template.approve",
  "documents.template.void",
  "documents.generated_document.view",
  "documents.generated_document.create",
  "documents.generated_document.export",
  "documents.generated_document.void",
  "documents.reprint.create",
  "documents.print_station.admin",
  "masterdata.label_template.view",
  "masterdata.label_template.create",
  "masterdata.label_template.edit",
  "masterdata.label_template.approve",
  "inventory.label_job.view",
  "inventory.label_job.create",
  // Wave 1 W1A: ledger core, jobs, exports (docs/permissions-matrix.md §2.3, §2.12)
  "inventory.balance.view",
  "inventory.balance.export",
  "inventory.balance.admin",
  "inventory.movement.export",
  "inventory.movement.void",
  "platform.job.view",
  "platform.job.admin",
  "platform.diagnostics.view",
  // Wave 2 W2G: master data administration (US-1-20..US-1-24; docs/permissions-matrix.md §2.2, §3.2)
  "masterdata.site.admin",
  "masterdata.department.view",
  "masterdata.department.admin",
  "masterdata.warehouse.view",
  "masterdata.warehouse.admin",
  "masterdata.production_line.view",
  "masterdata.production_line.admin",
  "masterdata.location.create",
  "masterdata.location.edit",
  "masterdata.location.admin",
  "masterdata.uom.view",
  "masterdata.uom.admin",
  "masterdata.uom_conversion.view",
  "masterdata.uom_conversion.admin",
  "masterdata.product.edit",
  "masterdata.product.export",
  "masterdata.sku.view",
  "masterdata.sku.create",
  "masterdata.sku.edit",
  "masterdata.sku.export",
  "masterdata.material.edit",
  "masterdata.material.export",
  "masterdata.reason_code.view",
  "masterdata.reason_code.admin",
  // ADR-076: editable dropdown lists (Master data › Choice lists)
  "masterdata.lookup_value.view",
  "masterdata.lookup_value.admin",
  // Wave 2 W2B: batch execution (US-3-09..13; docs/permissions-matrix.md §2.5, §3.5)
  "production.line_clearance.create",
  "production.line_clearance.approve",
  "production.dispense_record.view",
  "production.dispense_record.void",
  "production.over_tolerance_dispense.approve",
  "production.process_step_record.view",
  "production.process_step_record.create",
  "production.process_step_record.approve",
  "production.batch_output.create",
  "production.yield_record.view",
  "production.yield_record.create",
  "production.yield_record.approve",
  "production.scrap_rework_record.view",
  "production.scrap_rework_record.create",
  "production.scrap_rework_record.approve",
  "production.batch.post",
  // Wave 2 W2C: inspections, results, review, conditional release, deviations, genealogy export (docs/permissions-matrix.md §2.6, §3.6)
  "quality.inspection.view",
  "quality.inspection.create",
  "quality.inspection.submit",
  "quality.inspection.approve",
  "quality.test_result.view",
  "quality.test_result.void",
  "quality.conditional_release.approve",
  "quality.deviation.view",
  "quality.deviation.create",
  "quality.deviation.submit",
  "quality.deviation.approve",
  "quality.deviation.export",
  "quality.genealogy.export",
  // Wave 2 W2D: BMR closure, controlled reopen/amend, hybrid paper pages (US-3-19, US-3-20; docs/permissions-matrix.md §2.5, §3.5, §5.3)
  "production.batch.approve",
  "production.batch.admin",
  // Wave 2 W2E: identity administration (US-1-11, US-1-12, US-1-16..18, US-1-28, US-1-29, US-2-29; docs/permissions-matrix.md §2.1)
  "identity.user.create",
  "identity.user.edit",
  "identity.user.export",
  "identity.invitation.create",
  "identity.role.admin",
  "identity.site_assignment.view",
  "identity.site_assignment.export",
  "identity.site_assignment.admin",
  "identity.session.view",
  "identity.session.void",
  "identity.mfa.admin",
  // Wave 2 W2F: settings, setting change requests, approval rules, numbering (docs/permissions-matrix.md §2.12)
  "platform.settings.view",
  "platform.settings.admin",
  "platform.settings.approve",
  "platform.approval_rule.view",
  "platform.approval_rule.admin",
  "platform.numbering_rule.view",
  "platform.numbering_rule.admin",
  // Wave 2 W2A: production planning, work orders, staging (E-3-03, E-5-07; docs/permissions-matrix.md §2.5, §3.5)
  "production.work_order.view",
  "production.work_order.create",
  "production.work_order.edit",
  "production.work_order.submit",
  "production.work_order.approve",
  "production.work_order.void",
  "production.work_order.export",
  "production.production_plan.view",
  "production.production_plan.create",
  "production.production_plan.edit",
  "production.production_plan.approve",
  "production.material_substitution.approve",
  // Wave 3 W3D: customers, requirements, price lists, quotations, sales orders (US-4-01..06; docs/permissions-matrix.md §2.2, §2.8, §2.10, §6)
  "masterdata.customer.edit",
  "masterdata.customer.export",
  "masterdata.customer_requirement.view",
  "masterdata.customer_requirement.create",
  "masterdata.customer_requirement.edit",
  "masterdata.customer_requirement.approve",
  "finance.credit_terms.view",
  "finance.credit_terms.approve",
  "sales.price_list.view",
  "sales.price_list.edit",
  "sales.price_list.approve",
  "sales.quote.view",
  "sales.quote.create",
  "sales.quote.edit",
  "sales.quote.submit",
  "sales.quote.void",
  "sales.quote.approve",
  "sales.quote.export",
  "sales.sales_order.edit",
  "sales.sales_order.submit",
  "sales.sales_order.void",
  "sales.sales_order.export",
  // Wave 3 W3E: boxing, allocation, pick, pack verification, dispatch, delivery receipts, shipment export (E-4-03, E-4-04; docs/permissions-matrix.md §2.3, §2.11, §3.3, §3.8)
  "inventory.pack.view",
  "inventory.pack.create",
  "inventory.pack.submit",
  "inventory.pack.approve",
  "inventory.allocation.view",
  "inventory.allocation.create",
  "inventory.allocation.void",
  "sales.pick.view",
  "sales.pick.create",
  "sales.pick.submit",
  "sales.shipment.create",
  "sales.shipment.edit",
  "sales.shipment.export",
  "sales.shipment.void",
  "sales.over_shipment.approve",
  "sales.delivery_receipt.view",
  "sales.delivery_receipt.create",
  "sales.delivery_receipt.export",
  // Wave 3 W3F: complaints, customer returns, recall explorer (E-4-05; docs/permissions-matrix.md §2.6, §2.8, §3.6, §3.8)
  "quality.complaint.view",
  "quality.complaint.create",
  "quality.complaint.submit",
  "quality.complaint.approve",
  "sales.customer_return.view",
  "sales.customer_return.create",
  "sales.customer_return.submit",
  "sales.customer_return.approve",
  "sales.customer_return.post",
  // Wave 3 W3C: import wizard, go-live loader, legacy documents (US-5-08, US-5-09, US-2-25, US-2-26; docs/permissions-matrix.md §2.12, §2.7)
  "platform.import_job.view",
  "platform.import_job.create",
  "platform.import_job.submit",
  "platform.import_job.approve",
  "platform.import_job.post",
  "platform.import_job.void",
  "documents.legacy_document.view",
  "documents.legacy_document.approve",
  // Wave 3 W3B: reports, scheduled reports, notification rules, audit export (US-5-04..07, US-5-14; docs/permissions-matrix.md §2.11, §2.12)
  "analytics.report.view",
  "analytics.report.export",
  "analytics.report.admin",
  "analytics.scheduled_report.view",
  "analytics.scheduled_report.create",
  "analytics.scheduled_report.admin",
  "platform.notification_rule.view",
  "platform.notification_rule.admin",
  "platform.audit.export",
  // Wave 3 W3A: KPI engine and dashboards (US-5-01..03, US-5-16; docs/permissions-matrix.md §2.11, §3.11)
  "analytics.owner_dashboard.view",
  "analytics.financial_kpi.view",
  "analytics.kpi_definition.view",
  // Wave 4 W4A: procurement (E-6-01: US-6-01..04, US-6-20, US-6-21; docs/permissions-matrix.md §2.2, §2.4, §2.11, §3.2, §3.4, §3.11)
  "masterdata.supplier.approve",
  "masterdata.supplier_price.view",
  "masterdata.supplier_price.edit",
  "procurement.purchase_request.view",
  "procurement.purchase_request.create",
  "procurement.purchase_request.edit",
  "procurement.purchase_request.submit",
  "procurement.purchase_request.void",
  "procurement.purchase_request.approve",
  "procurement.purchase_request.export",
  "procurement.purchase_order.view",
  "procurement.purchase_order.create",
  "procurement.purchase_order.edit",
  "procurement.purchase_order.submit",
  "procurement.purchase_order.approve",
  "procurement.purchase_order.post",
  "procurement.purchase_order.void",
  "procurement.purchase_order.export",
  "procurement.supplier_return.view",
  "procurement.supplier_return.create",
  "procurement.supplier_return.post",
  "procurement.supplier_return.approve",
  "procurement.reorder_suggestion.view",
  "procurement.reorder_suggestion.approve",
  "procurement.supplier_performance.view",
  "analytics.forecast.view",
  "analytics.forecast.edit",
  "analytics.forecast.approve",
  // Wave 4 W4B: operational finance — invoices, supplier bills, payments, credit notes, expense claims, periods, tax (E-6-04, E-6-05; docs/permissions-matrix.md §2.10, §3.10)
  "finance.invoice.view",
  "finance.invoice.create",
  "finance.invoice.edit",
  "finance.invoice.submit",
  "finance.invoice.approve",
  "finance.invoice.post",
  "finance.invoice.void",
  "finance.invoice.export",
  "finance.supplier_bill.view",
  "finance.supplier_bill.create",
  "finance.supplier_bill.edit",
  "finance.supplier_bill.submit",
  "finance.supplier_bill.approve",
  "finance.supplier_bill.post",
  "finance.supplier_bill.void",
  "finance.payment_record.view",
  "finance.payment_record.create",
  "finance.payment_record.approve",
  "finance.payment_record.post",
  "finance.payment_record.void",
  "finance.credit_note.view",
  "finance.credit_note.create",
  "finance.credit_note.submit",
  "finance.credit_note.approve",
  "finance.credit_note.post",
  "finance.credit_note.void",
  "finance.expense_claim.create",
  "finance.expense_claim.submit",
  "finance.expense_claim.view",
  "finance.expense_claim.approve",
  "finance.expense_claim.post",
  "finance.expense_claim.void",
  "finance.period_lock.view",
  "finance.period_lock.post",
  "finance.period_lock.void",
  "finance.tax_config.view",
  "finance.tax_config.admin",
  // Wave 4 W4C: CAPA, change control, recall cases, equipment maintenance (US-6-18, US-6-19; docs/permissions-matrix.md §2.6, §2.5, §3.6, §3.5)
  "quality.capa.view",
  "quality.capa.create",
  "quality.capa.submit",
  "quality.capa.approve",
  "quality.change_control.view",
  "quality.change_control.create",
  "quality.change_control.submit",
  "quality.change_control.approve",
  "quality.recall_case.view",
  "quality.recall_case.create",
  "quality.recall_case.edit",
  "quality.recall_case.approve",
  "quality.recall_case.admin",
  "quality.recall_case.export",
  "maintenance.plan.view",
  "maintenance.plan.create",
  "maintenance.plan.edit",
  "maintenance.work_order.view",
  "maintenance.work_order.create",
  "maintenance.work_order.edit",
  "maintenance.work_order.post",
  "maintenance.work_order.void",
  "maintenance.spare_part.view",
  "maintenance.spare_part.edit",
  // Wave 4 W4E: customer portal administration (US-8-01, US-8-02; docs/permissions-matrix.md §2.8, §3.8 portal rows, §7)
  "sales.portal_user.view",
  "sales.portal_user.admin",
  "sales.portal_catalog.view",
  "sales.portal_catalog.admin",
  // Wave 4 W4D: offline devices, sync commands and conflicts (US-7-03, US-7-05, US-7-06; docs/permissions-matrix.md §2.12, §3.12)
  "platform.device.view",
  "platform.device.admin",
  "platform.sync_conflict.view",
  "platform.sync_conflict.edit",
  "platform.sync_conflict.approve",
  "platform.sync_command.view",
  "platform.sync_command.void",
  // Wave 4 W4F: retention policies, legal holds, purge runs, restore drills (US-9-03, US-9-05; docs/permissions-matrix.md §2.12, §3.12)
  "platform.retention_policy.view",
  "platform.retention_policy.edit",
  "platform.retention_policy.approve",
  "platform.legal_hold.view",
  "platform.legal_hold.create",
  "platform.legal_hold.void",
  "platform.purge_run.view",
  "platform.purge_run.create",
  "platform.purge_run.post",
  "platform.restore_drill.view",
  "platform.restore_drill.approve",
  // ADR-074 (S2): production order daily log and defects (docs/permissions-matrix.md §3.5)
  "production.daily_log.view",
  "production.daily_log.create",
  // ADR-138: take a few finished pieces out (online shop, samples, giveaways, display, staff use)
  "inventory.takeout.view",
  "inventory.takeout.create",
  "inventory.takeout.approve",
  "inventory.takeout.void",
  "inventory.takeout.export",
  // ADR-144: which customers may buy a product ("Only for these customers") and a choice value
  "sales.product_customer.admin",
  // ADR-145: new product requests ("Ask for a new product"; docs/permissions-matrix.md §3.8 product_request row)
  "sales.product_request.view",
  "sales.product_request.create",
  "sales.product_request.edit",
  "sales.product_request.approve",
  "sales.product_request.void",
] as const;

export type Permission = (typeof PERMISSIONS)[number];
{
  // Parallel streams append to this catalogue; a duplicate string would break the role_permissions seed.
  const dup = PERMISSIONS.filter((p, i) => PERMISSIONS.indexOf(p) !== i);
  if (dup.length) throw new Error(`Duplicate permission strings: ${dup.join(", ")}`);
}

const VIEW_ALL = PERMISSIONS.filter((p) => p.endsWith(".view"));

/** Decisions only qa_qc may take; the owner sees but cannot release or lift holds (A-PM-08, US-2-10 AC1). */
const QA_ONLY: readonly Permission[] = ["quality.disposition.approve", "quality.hold.approve"];

/** Seeded role bundles (read-only templates). */
export const ROLE_BUNDLES: Record<string, { name: string; orgWide: boolean; permissions: readonly Permission[] }> = {
  owner_director: { name: "Owner/Director", orgWide: true, permissions: PERMISSIONS.filter((p) => !QA_ONLY.includes(p)) },
  system_admin: {
    name: "System Administrator",
    orgWide: true,
    permissions: [
      ...VIEW_ALL,
      "identity.user.admin",
      "masterdata.material.create",
      "masterdata.product.create",
      "masterdata.customer.create",
    ],
  },
  site_manager: {
    name: "Site Manager",
    orgWide: false,
    permissions: [
      ...VIEW_ALL,
      "inventory.movement.post",
      "production.batch.create",
      "production.batch.edit",
      "production.batch.submit",
      "production.dispense_record.approve",
      "sales.sales_order.approve",
      // Wave 1 W1B
      "procurement.goods_receipt.create",
      "procurement.goods_receipt.post",
      "procurement.goods_receipt.export",
      "procurement.goods_receipt.void",
      "procurement.receipt_discrepancy.approve",
      "procurement.supplier_lot_document.create",
      "documents.file_attachment.create",
      "documents.file_attachment.export",
      "documents.file_attachment.void",
      "quality.hold.create",
      // Wave 1 W1C (permissions-matrix §3.3, SM column)
      "inventory.lot.create",
      "inventory.lot.edit",
      "inventory.lot.export",
      "inventory.intersite_transfer.post",
      "inventory.container.create",
      "inventory.container.edit",
      "inventory.container.export",
      "inventory.stock_count.create",
      "inventory.stock_count.submit",
      "inventory.stock_count.approve",
      "inventory.stock_count.post",
      "inventory.stock_count.export",
      "inventory.adjustment.create",
      "inventory.adjustment.submit",
      "inventory.adjustment.approve",
      "inventory.adjustment.post",
      "inventory.reservation.create",
      "inventory.reservation.void",
    ],
  },
  production_operator: {
    name: "Production Operator",
    orgWide: false,
    permissions: [
      "inventory.lot.view",
      "inventory.movement.view",
      "masterdata.formula.view",
      "masterdata.material.view",
      "masterdata.product.view",
      "masterdata.location.view",
      "production.batch.view",
      "production.batch.edit",
      "production.dispense_record.create",
      "production.dispense_record.approve",
      "production.batch.submit",
      // Wave 1 W1C (permissions-matrix §3.3, PO column)
      "inventory.container.view",
      "inventory.container.create",
      "inventory.container.edit",
      "inventory.reservation.view",
    ],
  },
  warehouse_operator: {
    name: "Warehouse Operator",
    orgWide: false,
    permissions: [
      "inventory.lot.view",
      "inventory.movement.view",
      "inventory.movement.post",
      "masterdata.material.view",
      "masterdata.product.view",
      "masterdata.location.view",
      "sales.sales_order.view",
      "sales.shipment.view",
      "sales.allocation.post",
      "sales.shipment.post",
      // Wave 1 W1B
      "masterdata.supplier.view",
      "procurement.goods_receipt.view",
      "procurement.goods_receipt.create",
      "procurement.goods_receipt.post",
      "procurement.supplier_lot_document.view",
      "procurement.supplier_lot_document.create",
      "documents.file_attachment.view",
      "documents.file_attachment.create",
      "documents.file_attachment.export",
      "quality.hold.view",
      "quality.hold.create",
      // Wave 1 W1C (permissions-matrix §3.3, WO column)
      "inventory.lot.edit",
      "inventory.lot.export",
      "inventory.intersite_transfer.post",
      "inventory.container.view",
      "inventory.container.create",
      "inventory.container.edit",
      "inventory.container.export",
      "inventory.stock_count.view",
      "inventory.stock_count.create",
      "inventory.stock_count.submit",
      "inventory.adjustment.view",
      "inventory.adjustment.create",
      "inventory.adjustment.submit",
      "inventory.reservation.view",
    ],
  },
  qa_qc: {
    name: "QA/QC",
    orgWide: false,
    permissions: [
      ...VIEW_ALL.filter((p) => !p.startsWith("identity.") && !p.startsWith("platform.")),
      "quality.disposition.approve",
      "quality.test_result.create",
      // Wave 1 W1B
      "masterdata.supplier.edit",
      "procurement.supplier_lot_document.create",
      "documents.file_attachment.create",
      "documents.file_attachment.export",
      "documents.file_attachment.void",
      "quality.hold.create",
      "quality.hold.approve",
      "inventory.held_stock_issue.approve",
    ],
  },
  procurement: {
    name: "Procurement",
    orgWide: false,
    permissions: [
      "masterdata.supplier.view",
      "masterdata.supplier.create",
      "masterdata.supplier.edit",
      "masterdata.supplier.export",
      "masterdata.material.view",
      "masterdata.location.view",
      "inventory.lot.view",
      "procurement.goods_receipt.view",
      "procurement.goods_receipt.export",
      "procurement.receipt_discrepancy.approve",
      "procurement.supplier_lot_document.view",
      "procurement.supplier_lot_document.create",
      "documents.file_attachment.view",
      "documents.file_attachment.create",
      "documents.file_attachment.export",
      "quality.disposition.view",
      "quality.hold.view",
      // Wave 1 W1C (permissions-matrix §3.3, QA column)
      "inventory.lot.edit",
      "inventory.lot.export",
      "inventory.adjustment.create",
      "inventory.adjustment.submit",
    ],
  },
  sales_cs: {
    name: "Sales/Customer Service",
    orgWide: false,
    permissions: [
      "sales.sales_order.view",
      "sales.sales_order.create",
      "sales.sales_order.approve",
      "sales.shipment.view",
      "masterdata.customer.view",
      "masterdata.customer.create",
      "masterdata.product.view",
      "inventory.lot.view",
      "analytics.dashboard.view",
      // Wave 1 W1C (permissions-matrix §3.3, SC column)
      "inventory.container.view",
      "inventory.reservation.view",
      "inventory.reservation.create",
      "inventory.reservation.void",
    ],
  },
  auditor: {
    name: "Auditor (read-only)",
    orgWide: true,
    permissions: [...VIEW_ALL, "masterdata.supplier.export", "procurement.goods_receipt.export", "documents.file_attachment.export"],
  },
};

// Wave 1 W1D: role grants for production engineering master data (docs/permissions-matrix.md §3.2,
// §3.5, §3.6). View strings reach VIEW_ALL roles automatically; owner_director holds every string.
const W1D_GRANTS: Record<string, readonly Permission[]> = {
  system_admin: ["masterdata.equipment.admin"],
  site_manager: [
    "masterdata.formula.create",
    "masterdata.formula.edit",
    "masterdata.formula.submit",
    "masterdata.formula.approve",
    "masterdata.formula.void",
    "masterdata.routing.create",
    "masterdata.routing.edit",
    "masterdata.routing.submit",
    "masterdata.routing.approve",
    "masterdata.work_instruction.create",
    "masterdata.work_instruction.submit",
    "masterdata.work_instruction.approve",
    "masterdata.equipment.edit",
    "masterdata.equipment.admin",
    "production.equipment_use.create",
    "production.equipment_override.approve",
  ],
  production_operator: [
    "masterdata.routing.view",
    "masterdata.work_instruction.view",
    "masterdata.equipment.view",
    "masterdata.equipment.edit",
    "quality.inspection_plan.view",
    "production.equipment_use.create",
  ],
  warehouse_operator: ["masterdata.work_instruction.view", "masterdata.equipment.view", "quality.inspection_plan.view"],
  qa_qc: [
    "masterdata.formula.approve",
    "masterdata.formula.void",
    "masterdata.formula.export",
    "masterdata.routing.approve",
    "masterdata.work_instruction.approve",
    "quality.inspection_plan.create",
    "quality.inspection_plan.edit",
    "quality.inspection_plan.approve",
    "masterdata.equipment.approve",
    "production.equipment_override.approve",
  ],
};
for (const [role, grants] of Object.entries(W1D_GRANTS)) {
  ROLE_BUNDLES[role].permissions = [...new Set([...ROLE_BUNDLES[role].permissions, ...grants])];
}
/** Production planner (docs/permissions-matrix.md §3): drafts and submits formulas, routings and instructions; never approves them. */
ROLE_BUNDLES.production_planner = {
  name: "Production Planner",
  orgWide: false,
  permissions: [
    "masterdata.material.view",
    "masterdata.product.view",
    "masterdata.location.view",
    "masterdata.formula.view",
    "masterdata.formula.create",
    "masterdata.formula.edit",
    "masterdata.formula.submit",
    "masterdata.routing.view",
    "masterdata.routing.create",
    "masterdata.routing.edit",
    "masterdata.routing.submit",
    "masterdata.work_instruction.view",
    "masterdata.work_instruction.create",
    "masterdata.work_instruction.submit",
    "masterdata.equipment.view",
    "quality.inspection_plan.view",
    "inventory.lot.view",
    "inventory.movement.view",
    "production.batch.view",
    "production.batch.create",
    "production.batch.edit",
    "quality.disposition.view",
  ],
};

// Wave 1 W1E: role grants for documents, labels and scanning (docs/permissions-matrix.md §3.2, §3.3, §3.7).
const W1E_DOC_USER = [
  "documents.template.view",
  "documents.generated_document.view",
  "documents.generated_document.create",
  "documents.generated_document.export",
  "documents.reprint.create",
  "masterdata.label_template.view",
] as const;
const W1E_GRANTS: Record<string, readonly Permission[]> = {
  system_admin: ["documents.template.create", "documents.template.edit", "masterdata.label_template.create", "masterdata.label_template.edit", "documents.print_station.admin"],
  site_manager: [
    "documents.template.create",
    "documents.template.edit",
    "documents.template.submit",
    "documents.generated_document.create",
    "documents.generated_document.export",
    "documents.generated_document.void",
    "documents.reprint.create",
    "masterdata.label_template.create",
    "masterdata.label_template.edit",
    "inventory.label_job.create",
    "documents.print_station.admin",
  ],
  production_operator: [...W1E_DOC_USER, "inventory.label_job.view", "inventory.label_job.create"],
  warehouse_operator: [...W1E_DOC_USER, "inventory.label_job.view", "inventory.label_job.create"],
  qa_qc: [
    "documents.template.approve",
    "documents.template.void",
    "documents.generated_document.create",
    "documents.generated_document.export",
    "documents.generated_document.void",
    "documents.reprint.create",
    "masterdata.label_template.approve",
    "inventory.label_job.create",
  ],
  sales_cs: [...W1E_DOC_USER],
  auditor: ["documents.generated_document.export"],
  procurement: ["inventory.label_job.view", "inventory.label_job.create"],
};
for (const [role, grants] of Object.entries(W1E_GRANTS)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = [...new Set([...ROLE_BUNDLES[role].permissions, ...grants])];
}

// Wave 1 W1A: role grants for ledger core, jobs and exports (docs/permissions-matrix.md §2.3, §2.12).
const W1A_GRANTS: Record<string, readonly Permission[]> = {
  system_admin: ["platform.job.admin", "inventory.balance.admin"],
  site_manager: ["inventory.movement.void", "inventory.movement.export", "inventory.balance.export", "inventory.balance.admin"],
  // A-PM-06: posts only consumption/output/production-area transfers (setting inventory.role_movement_types)
  production_operator: ["inventory.movement.post", "inventory.balance.view"],
  warehouse_operator: ["inventory.balance.view", "inventory.balance.export", "inventory.movement.export"],
  sales_cs: ["inventory.balance.view"],
  auditor: ["inventory.balance.export", "inventory.movement.export"],
};
for (const [role, grants] of Object.entries(W1A_GRANTS)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = [...new Set([...ROLE_BUNDLES[role].permissions, ...grants])];
}
// Diagnostics (worker, jobs, reconciliation) are for system administrators, not every view-all role.
for (const role of ["site_manager", "auditor"]) {
  ROLE_BUNDLES[role].permissions = ROLE_BUNDLES[role].permissions.filter((p) => p !== "platform.diagnostics.view");
}

// Wave 2 W2G: role grants for master data administration (docs/permissions-matrix.md §3.2).
// View strings reach VIEW_ALL roles (owner, system_admin, site_manager, qa_qc, auditor) automatically;
// owner_director holds every string. Organization structure and reference lists are readable by every role.
const W2G_ORG_VIEW: readonly Permission[] = [
  "masterdata.site.view",
  "masterdata.department.view",
  "masterdata.warehouse.view",
  "masterdata.production_line.view",
  "masterdata.uom.view",
  "masterdata.uom_conversion.view",
  "masterdata.reason_code.view",
  "masterdata.lookup_value.view",
];
const W2G_GRANTS: Record<string, readonly Permission[]> = {
  system_admin: [
    "masterdata.site.admin",
    "masterdata.department.admin",
    "masterdata.warehouse.admin",
    "masterdata.production_line.admin",
    "masterdata.uom.admin",
    "masterdata.uom_conversion.admin",
    "masterdata.reason_code.admin",
    "masterdata.lookup_value.admin",
    "masterdata.location.create",
    "masterdata.location.edit",
    "masterdata.location.admin",
    "masterdata.product.edit",
    "masterdata.product.export",
    "masterdata.sku.create",
    "masterdata.sku.edit",
    "masterdata.sku.export",
    "masterdata.material.edit",
  ],
  site_manager: ["masterdata.location.create", "masterdata.location.edit"],
  production_planner: [...W2G_ORG_VIEW, "masterdata.product.create", "masterdata.product.edit", "masterdata.sku.view", "masterdata.sku.create", "masterdata.sku.edit", "masterdata.material.create", "masterdata.material.edit"],
  production_operator: [...W2G_ORG_VIEW, "masterdata.sku.view"],
  warehouse_operator: [...W2G_ORG_VIEW, "masterdata.sku.view", "masterdata.location.create"],
  qa_qc: ["masterdata.product.edit", "masterdata.sku.edit", "masterdata.material.edit"],
  procurement: [...W2G_ORG_VIEW, "masterdata.product.view", "masterdata.sku.view", "masterdata.material.create", "masterdata.material.edit", "masterdata.material.export"],
  sales_cs: [...W2G_ORG_VIEW, "masterdata.sku.view", "masterdata.product.export", "masterdata.sku.export"],
  auditor: ["masterdata.product.export", "masterdata.sku.export", "masterdata.material.export"],
};
for (const [role, grants] of Object.entries(W2G_GRANTS)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = [...new Set([...ROLE_BUNDLES[role].permissions, ...grants])];
}

// Wave 2 W2B: role grants for batch execution (docs/permissions-matrix.md §3.5). A production_operator
// holds `production.line_clearance.approve` to act as checker for a colleague's clearance (§3.5 note;
// the service refuses checking one's own entry). View strings reach VIEW_ALL roles at definition.
const W2B_GRANTS: Record<string, readonly Permission[]> = {
  site_manager: [
    "production.line_clearance.approve",
    "production.dispense_record.view",
    "production.dispense_record.void",
    "production.over_tolerance_dispense.approve",
    "production.process_step_record.view",
    "production.process_step_record.approve",
    "production.batch_output.create",
    "production.yield_record.view",
    "production.yield_record.create",
    "production.yield_record.approve",
    "production.scrap_rework_record.view",
    "production.scrap_rework_record.create",
    "production.scrap_rework_record.approve",
    "production.batch.post",
  ],
  production_operator: [
    "production.line_clearance.create",
    "production.line_clearance.approve",
    "production.dispense_record.view",
    "production.process_step_record.view",
    "production.process_step_record.create",
    "production.process_step_record.approve",
    "production.batch_output.create",
    "production.yield_record.view",
    "production.yield_record.create",
    "production.scrap_rework_record.view",
    "production.scrap_rework_record.create",
    "production.batch.post",
  ],
  qa_qc: [
    "production.line_clearance.approve",
    "production.dispense_record.view",
    "production.dispense_record.approve",
    "production.over_tolerance_dispense.approve",
    "production.process_step_record.view",
    "production.process_step_record.approve",
    "production.yield_record.view",
    "production.yield_record.approve",
    "production.scrap_rework_record.view",
    "production.scrap_rework_record.approve",
  ],
  production_planner: ["production.dispense_record.view", "production.process_step_record.view", "production.yield_record.view", "production.scrap_rework_record.view"],
};
for (const [role, grants] of Object.entries(W2B_GRANTS)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = [...new Set([...ROLE_BUNDLES[role].permissions, ...grants])];
}

// Wave 2 W2C: role grants for inspections, results, deviations and genealogy (docs/permissions-matrix.md §3.6).
// View strings reach VIEW_ALL roles automatically; the matrix keeps system_admin away from quality evidence
// and gives owner_director view/export plus the second approval of a conditional release only.
const W2C_GRANTS: Record<string, readonly Permission[]> = {
  site_manager: ["quality.deviation.create", "quality.deviation.submit"],
  // Matrix §3.6 also lists genealogy view for PP/PO/WO/PR/SC; not granted yet because a trace names
  // customers and suppliers (A-W2C-05, owner to confirm).
  production_planner: ["quality.deviation.view"],
  production_operator: ["quality.inspection.view", "quality.inspection.create", "quality.deviation.view", "quality.deviation.create"],
  warehouse_operator: ["quality.inspection.view", "quality.inspection.create", "quality.deviation.view", "quality.deviation.create"],
  qa_qc: [
    "quality.inspection.create",
    "quality.inspection.submit",
    "quality.inspection.approve",
    "quality.test_result.void",
    "quality.conditional_release.approve",
    "quality.deviation.create",
    "quality.deviation.submit",
    "quality.deviation.approve",
    "quality.deviation.export",
    "quality.genealogy.export",
  ],
  procurement: ["quality.inspection.view"],
  auditor: ["quality.deviation.export", "quality.genealogy.export"],
};
for (const [role, grants] of Object.entries(W2C_GRANTS)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = [...new Set([...ROLE_BUNDLES[role].permissions, ...grants])];
}
const W2C_NOT_FOR_OWNER: readonly Permission[] = [
  "quality.inspection.create",
  "quality.inspection.submit",
  "quality.inspection.approve",
  "quality.test_result.void",
  "quality.deviation.create",
  "quality.deviation.submit",
  "quality.deviation.approve",
  "quality.deviation.export",
];
ROLE_BUNDLES.owner_director.permissions = ROLE_BUNDLES.owner_director.permissions.filter((p) => !W2C_NOT_FOR_OWNER.includes(p));
const W2C_NOT_FOR_ADMIN: readonly Permission[] = ["quality.inspection.view", "quality.test_result.view", "quality.deviation.view"];
ROLE_BUNDLES.system_admin.permissions = ROLE_BUNDLES.system_admin.permissions.filter((p) => !W2C_NOT_FOR_ADMIN.includes(p));

// Wave 2 W2D: closure (production.batch.approve, SM), reopen request (production.batch.admin, SM;
// QA co-approves with quality.disposition.approve, A-PM-07) and paper-page review
// (production.process_step_record.approve: SM, PO as checker, QA) per docs/permissions-matrix.md §3.5.
const W2D_GRANTS: Record<string, readonly Permission[]> = {
  site_manager: ["production.batch.approve", "production.batch.admin", "production.process_step_record.approve"],
  production_operator: ["production.process_step_record.approve", "documents.file_attachment.view", "documents.file_attachment.create"],
  qa_qc: ["production.process_step_record.approve"],
};
for (const [role, grants] of Object.entries(W2D_GRANTS)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = [...new Set([...ROLE_BUNDLES[role].permissions, ...grants])];
}

// Wave 2 W2E: identity administration grants (docs/permissions-matrix.md §3.1). owner_director holds every
// string (break-glass, audited as identity.role.owner_break_glass); `.view` strings reach VIEW_ALL roles.
const W2E_GRANTS: Record<string, readonly Permission[]> = {
  system_admin: [
    "identity.user.create",
    "identity.user.edit",
    "identity.user.export",
    "identity.invitation.create",
    "identity.role.admin",
    "identity.site_assignment.admin",
    "identity.session.void",
    "identity.mfa.admin",
  ],
  auditor: ["identity.user.export", "identity.site_assignment.export"],
};
for (const [role, grants] of Object.entries(W2E_GRANTS)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = [...new Set([...ROLE_BUNDLES[role].permissions, ...grants])];
}
// Other people's sessions are for administrators and auditors only (matrix §3.1: site_manager has no identity.session).
ROLE_BUNDLES.site_manager.permissions = ROLE_BUNDLES.site_manager.permissions.filter((p) => p !== "identity.session.view");

// Wave 2 W2F: governance grants (docs/permissions-matrix.md §3.12). View strings reach the VIEW_ALL
// roles automatically; owner_director holds every string, so the matrix's exclusions are removed here.
const W2F_GRANTS: Record<string, readonly Permission[]> = {
  system_admin: ["platform.settings.admin", "platform.settings.approve", "platform.numbering_rule.admin"],
};
for (const [role, grants] of Object.entries(W2F_GRANTS)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = [...new Set([...ROLE_BUNDLES[role].permissions, ...grants])];
}
const W2F_EXCLUDE: Record<string, readonly Permission[]> = {
  // OD: numbering_rule v (changes are system_admin work). Settings: the owner changes them too (ADR-127, owner
  // 2026-11-07: "give me an option I can edit in the settings"), alone while top roles approve their own requests.
  owner_director: ["platform.numbering_rule.admin"],
  // SM: no settings access at all; approval rules and numbering view only.
  site_manager: ["platform.settings.view", "platform.settings.admin", "platform.settings.approve"],
};
for (const [role, drop] of Object.entries(W2F_EXCLUDE)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = ROLE_BUNDLES[role].permissions.filter((p) => !drop.includes(p));
}

// Wave 2 W2A: role grants for production planning, work orders and staging (docs/permissions-matrix.md §3.5).
// View strings reach VIEW_ALL roles automatically; owner_director holds every string.
const W2A_GRANTS: Record<string, readonly Permission[]> = {
  site_manager: [
    "production.work_order.create",
    "production.work_order.edit",
    "production.work_order.submit",
    "production.work_order.approve",
    "production.work_order.void",
    "production.work_order.export",
    "production.production_plan.create",
    "production.production_plan.edit",
    "production.production_plan.approve",
  ],
  production_planner: [
    "production.work_order.view",
    "production.work_order.create",
    "production.work_order.edit",
    "production.work_order.submit",
    "production.work_order.export",
    "production.production_plan.view",
    "production.production_plan.create",
    "production.production_plan.edit",
    "inventory.reservation.view",
    "inventory.balance.view",
    "sales.sales_order.view",
    "documents.generated_document.view",
    "documents.generated_document.create",
  ],
  production_operator: ["production.work_order.view", "production.production_plan.view"],
  // Warehouse stages reserved lots by scan (W05-05) with inventory.movement.post; batch records stay hidden (no production.batch.view).
  warehouse_operator: ["production.work_order.view", "production.production_plan.view"],
  qa_qc: ["production.material_substitution.approve"],
  procurement: ["production.production_plan.view"],
  sales_cs: ["production.work_order.view", "production.production_plan.view"],
  auditor: ["production.work_order.export"],
};
for (const [role, grants] of Object.entries(W2A_GRANTS)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = [...new Set([...ROLE_BUNDLES[role].permissions, ...grants])];
}

// Wave 3 W3D: role grants for customers, requirements, price lists, quotations and sales orders
// (docs/permissions-matrix.md §3.2, §3.8, §3.10). `.view` strings reach VIEW_ALL roles automatically, so the
// sensitive ones (prices, credit terms) are removed again where the matrix shows "–". owner_director holds
// every string; the operational create/edit/submit/void strings the matrix does not give the owner are removed.
// A finance role bundle is added (matrix column FI) if no other stream has added it yet: it approves credit
// exceptions, price lists and quotes above thresholds (approval_rules sales_order / price_list / quote).
ROLE_BUNDLES.finance ??= { name: "Finance", orgWide: true, permissions: [] };
const W3D_GRANTS: Record<string, readonly Permission[]> = {
  sales_cs: [
    "masterdata.customer.edit",
    "masterdata.customer.export",
    "masterdata.customer_requirement.view",
    "masterdata.customer_requirement.create",
    "masterdata.customer_requirement.edit",
    "finance.credit_terms.view",
    "sales.price_list.view",
    "sales.price_list.edit",
    "sales.quote.view",
    "sales.quote.create",
    "sales.quote.edit",
    "sales.quote.submit",
    "sales.quote.void",
    "sales.quote.export",
    "sales.sales_order.edit",
    "sales.sales_order.submit",
    "sales.sales_order.void",
    "sales.sales_order.export",
  ],
  finance: [
    "masterdata.customer.view",
    "masterdata.customer.export",
    "masterdata.customer_requirement.view",
    "masterdata.product.view",
    "finance.credit_terms.view",
    "finance.credit_terms.approve",
    "sales.price_list.view",
    "sales.price_list.approve",
    "sales.quote.view",
    "sales.quote.approve",
    "sales.quote.export",
    "sales.sales_order.view",
    "sales.sales_order.approve",
    "sales.sales_order.export",
    "sales.shipment.view",
  ],
  site_manager: ["sales.quote.approve"],
  qa_qc: ["masterdata.customer.view", "masterdata.customer_requirement.view", "masterdata.customer_requirement.approve", "sales.sales_order.view"],
  warehouse_operator: ["masterdata.customer.view", "masterdata.customer_requirement.view"],
  production_operator: ["masterdata.customer_requirement.view"],
  production_planner: ["masterdata.customer_requirement.view"],
  auditor: ["masterdata.customer.export", "sales.quote.export", "sales.sales_order.export"],
};
for (const [role, grants] of Object.entries(W3D_GRANTS)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = [...new Set([...ROLE_BUNDLES[role].permissions, ...grants])];
}
const W3D_EXCLUDE: Record<string, readonly Permission[]> = {
  // SC: no approval of its own orders (matrix §3.8: sales_order v c e s x o; approval is finance/owner per rule).
  sales_cs: ["sales.sales_order.approve"],
  // SA: customers and requirements view only; no prices, quotes or credit terms (matrix §3.8, §3.10).
  system_admin: ["sales.price_list.view", "sales.quote.view", "finance.credit_terms.view"],
  // SM: quotes and orders view/approve; no price lists or credit terms (matrix §3.8, §3.10).
  site_manager: ["sales.price_list.view", "finance.credit_terms.view"],
  owner_director: [
    "sales.sales_order.create",
    "masterdata.customer.edit",
    "masterdata.customer_requirement.create",
    "masterdata.customer_requirement.edit",
    "sales.price_list.edit",
    "sales.quote.create",
    "sales.quote.edit",
    "sales.quote.submit",
    "sales.quote.void",
    "sales.sales_order.edit",
    "sales.sales_order.submit",
    "sales.sales_order.void",
  ],
};
for (const [role, drop] of Object.entries(W3D_EXCLUDE)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = ROLE_BUNDLES[role].permissions.filter((p) => !drop.includes(p));
}

// Wave 3 W3E: role grants for boxing and fulfilment (docs/permissions-matrix.md §3.3 allocation/pack,
// §3.8 pick/shipment/over_shipment/delivery_receipt). View strings reach the VIEW_ALL roles
// automatically; owner_director holds every string. `sales.over_shipment.approve` is restricted (R)
// and goes to site_manager only; the approver must not be the order's creator (service rule).
const W3E_GRANTS: Record<string, readonly Permission[]> = {
  site_manager: [
    "inventory.allocation.create",
    "inventory.allocation.void",
    "inventory.pack.create",
    "inventory.pack.submit",
    "inventory.pack.approve",
    "sales.pick.create",
    "sales.pick.submit",
    "sales.shipment.create",
    "sales.shipment.edit",
    "sales.shipment.post",
    "sales.shipment.void",
    "sales.shipment.export",
    "sales.over_shipment.approve",
    "sales.delivery_receipt.create",
    "sales.delivery_receipt.export",
  ],
  production_planner: ["inventory.allocation.view", "inventory.pack.view"],
  production_operator: ["inventory.allocation.view", "inventory.pack.view", "inventory.pack.create", "inventory.pack.submit", "inventory.pack.approve"],
  warehouse_operator: [
    "inventory.allocation.view",
    "inventory.allocation.create",
    "inventory.allocation.void",
    "inventory.pack.view",
    "inventory.pack.create",
    "inventory.pack.submit",
    "inventory.pack.approve",
    "sales.pick.view",
    "sales.pick.create",
    "sales.pick.submit",
    "sales.shipment.create",
    "sales.shipment.edit",
    "sales.delivery_receipt.view",
    "sales.delivery_receipt.create",
    "sales.delivery_receipt.export",
  ],
  qa_qc: ["inventory.allocation.view", "inventory.pack.view", "sales.shipment.view"],
  sales_cs: [
    "inventory.allocation.view",
    "inventory.allocation.create",
    "inventory.allocation.void",
    "inventory.pack.view",
    "sales.pick.view",
    "sales.shipment.export",
    "sales.delivery_receipt.view",
    "sales.delivery_receipt.export",
  ],
  auditor: ["sales.shipment.export", "sales.delivery_receipt.export"],
};
for (const [role, grants] of Object.entries(W3E_GRANTS)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = [...new Set([...ROLE_BUNDLES[role].permissions, ...grants])];
}

// Wave 3 W3F: role grants for complaints and customer returns (docs/permissions-matrix.md §3.6, §3.8).
// `.view` strings reach the VIEW_ALL roles (owner_director, site_manager, qa_qc, auditor) automatically; the
// matrix keeps system_admin away from both and gives owner_director view plus return approval only.
const W3F_GRANTS: Record<string, readonly Permission[]> = {
  site_manager: ["sales.customer_return.approve", "sales.customer_return.post"],
  // QA6 W-09: the warehouse physically takes the goods in, so it also posts the approved return into the returns area.
  warehouse_operator: ["sales.customer_return.view", "sales.customer_return.create", "sales.customer_return.submit", "sales.customer_return.post"],
  qa_qc: ["quality.complaint.create", "quality.complaint.submit", "quality.complaint.approve", "sales.customer_return.approve"],
  sales_cs: ["quality.complaint.view", "quality.complaint.create", "quality.complaint.submit", "sales.customer_return.view", "sales.customer_return.create", "sales.customer_return.submit"],
};
for (const [role, grants] of Object.entries(W3F_GRANTS)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = [...new Set([...ROLE_BUNDLES[role].permissions, ...grants])];
}
const W3F_NOT_FOR_OWNER: readonly Permission[] = ["quality.complaint.create", "quality.complaint.submit", "quality.complaint.approve", "sales.customer_return.create", "sales.customer_return.submit", "sales.customer_return.post"];
ROLE_BUNDLES.owner_director.permissions = ROLE_BUNDLES.owner_director.permissions.filter((p) => !W3F_NOT_FOR_OWNER.includes(p));
const W3F_NOT_FOR_ADMIN: readonly Permission[] = ["quality.complaint.view", "sales.customer_return.view"];
ROLE_BUNDLES.system_admin.permissions = ROLE_BUNDLES.system_admin.permissions.filter((p) => !W3F_NOT_FOR_ADMIN.includes(p));

// Wave 3 W3C: import jobs and legacy documents (docs/permissions-matrix.md §3.12 import_job row, §3.7
// legacy_document row). View strings reach the VIEW_ALL roles automatically. Posting an import also needs
// the create/post permission of every entity it creates (checked by the module services at run time).
const W3C_GRANTS: Record<string, readonly Permission[]> = {
  system_admin: ["platform.import_job.create", "platform.import_job.submit", "platform.import_job.approve", "platform.import_job.post", "platform.import_job.void"],
  site_manager: ["platform.import_job.create", "platform.import_job.submit", "platform.import_job.approve", "platform.import_job.post"],
  procurement: ["platform.import_job.view", "platform.import_job.create", "platform.import_job.submit"],
  qa_qc: ["documents.legacy_document.approve"],
  production_planner: ["documents.legacy_document.view"],
};
for (const [role, grants] of Object.entries(W3C_GRANTS)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = [...new Set([...ROLE_BUNDLES[role].permissions, ...grants])];
}
// OD: import_job v* only (matrix §3.12); legacy documents are verified by QA, not by the owner.
const W3C_NOT_FOR_OWNER: readonly Permission[] = ["platform.import_job.create", "platform.import_job.submit", "platform.import_job.approve", "platform.import_job.post", "platform.import_job.void", "documents.legacy_document.approve"];
ROLE_BUNDLES.owner_director.permissions = ROLE_BUNDLES.owner_director.permissions.filter((p) => !W3C_NOT_FOR_OWNER.includes(p));

// Wave 3 W3B: reports, schedules and notification rules (docs/permissions-matrix.md §3.11, §3.12). View strings
// reach the VIEW_ALL roles (owner, system_admin, site_manager, qa_qc without platform.*, auditor) automatically.
const W3B_GRANTS: Record<string, readonly Permission[]> = {
  system_admin: ["analytics.report.admin", "analytics.scheduled_report.admin", "platform.notification_rule.admin"],
  site_manager: ["analytics.report.export", "analytics.scheduled_report.create"],
  production_planner: ["analytics.report.view", "analytics.report.export", "analytics.scheduled_report.view", "analytics.scheduled_report.create"],
  production_operator: ["analytics.report.view"],
  warehouse_operator: ["analytics.report.view"],
  qa_qc: ["analytics.report.export", "analytics.scheduled_report.create"],
  procurement: ["analytics.report.view", "analytics.report.export", "analytics.scheduled_report.view", "analytics.scheduled_report.create"],
  sales_cs: ["analytics.report.view", "analytics.report.export", "analytics.scheduled_report.view", "analytics.scheduled_report.create"],
  auditor: ["analytics.report.export", "platform.audit.export"],
};
for (const [role, grants] of Object.entries(W3B_GRANTS)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = [...new Set([...ROLE_BUNDLES[role].permissions, ...grants])];
}
// Matrix §3.11/§3.12: the owner views and schedules but does not administer report definitions, other
// people's schedules or notification rules (system_admin work).
const W3B_EXCLUDE: Record<string, readonly Permission[]> = {
  owner_director: ["analytics.report.admin", "analytics.scheduled_report.admin", "platform.notification_rule.admin"],
};
for (const [role, drop] of Object.entries(W3B_EXCLUDE)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = ROLE_BUNDLES[role].permissions.filter((p) => !drop.includes(p));
}

// Wave 3 W3A: analytics grants (docs/permissions-matrix.md §3.11). owner_director holds every string and
// VIEW_ALL roles (system_admin, site_manager, qa_qc, auditor) receive the `.view` strings; the matrix keeps
// the cross-site overview and financial KPIs from all but owner and auditor, and gives KPI definitions to every operational role.
const W3A_GRANTS: Record<string, readonly Permission[]> = {
  site_manager: ["analytics.kpi_definition.view"],
  production_operator: ["analytics.kpi_definition.view"],
  warehouse_operator: ["analytics.kpi_definition.view"],
  qa_qc: ["analytics.kpi_definition.view"],
  procurement: ["analytics.kpi_definition.view"],
  sales_cs: ["analytics.kpi_definition.view"],
  production_planner: ["analytics.kpi_definition.view"],
};
for (const [role, grants] of Object.entries(W3A_GRANTS)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = [...new Set([...ROLE_BUNDLES[role].permissions, ...grants])];
}
// Matrix §3.11: owner_dashboard and financial_kpi are OD, FI and AU only; roles built on VIEW_ALL lose them.
for (const role of ["system_admin", "site_manager", "qa_qc"]) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = ROLE_BUNDLES[role].permissions.filter((p) => p !== "analytics.owner_dashboard.view" && p !== "analytics.financial_kpi.view");
}

// Wave 3 integration (ADR-053): the import poster needs the entity's create permission too. system_admin
// already creates materials, products and customers (W2G master-data administration); it now also creates
// suppliers so a seeded role can post a supplier import prepared by procurement (matrix §3.6 supplier SA
// "v c*"). Supplier quality status and approved-supplier decisions stay with procurement and QA.
const W3_INTEGRATION_GRANTS: Record<string, readonly Permission[]> = {
  system_admin: ["masterdata.supplier.create"],
  // W3D added the finance bundle after W3A/W3B wrote their grants: matrix §3.11 FI column (dashboard v,
  // owner_dashboard v*, report v x*, scheduled_report v c*, kpi_definition v*, financial_kpi v*).
  // Report administration (FI m*) stays with system_admin until the owner confirms it (A-W3I-02).
  finance: [
    "analytics.dashboard.view",
    "analytics.owner_dashboard.view",
    "analytics.financial_kpi.view",
    "analytics.kpi_definition.view",
    "analytics.report.view",
    "analytics.report.export",
    "analytics.scheduled_report.view",
    "analytics.scheduled_report.create",
  ],
};
for (const [role, grants] of Object.entries(W3_INTEGRATION_GRANTS)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = [...new Set([...ROLE_BUNDLES[role].permissions, ...grants])];
}
// Matrix §3.8/§3.10: QA has no access to prices, quotations or credit terms. qa_qc is built on VIEW_ALL, so
// W3D's `.view` strings reached it; the money-bearing ones are removed here (W3D did the same for
// system_admin and site_manager).
const W3_INTEGRATION_EXCLUDE: Record<string, readonly Permission[]> = {
  qa_qc: ["sales.price_list.view", "sales.quote.view", "finance.credit_terms.view"],
};
for (const [role, drop] of Object.entries(W3_INTEGRATION_EXCLUDE)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = ROLE_BUNDLES[role].permissions.filter((p) => !drop.includes(p));
}

// Wave 4 W4A: procurement role grants (docs/permissions-matrix.md §3.2 supplier / supplier_price, §3.4, §3.11
// forecast). `.view` strings reach the VIEW_ALL roles (owner_director, system_admin, site_manager, qa_qc,
// auditor) automatically, so the matrix's "–" cells are removed again below; owner_director holds every
// string and keeps only view, approve and export (PO) of procurement records.
const W4A_GRANTS: Record<string, readonly Permission[]> = {
  site_manager: [
    "procurement.purchase_request.create",
    "procurement.purchase_request.submit",
    "procurement.purchase_request.approve",
    "procurement.purchase_request.void",
    "procurement.purchase_order.approve",
    "procurement.supplier_return.approve",
    "analytics.forecast.edit",
    "analytics.forecast.approve",
  ],
  production_planner: [
    "procurement.purchase_request.view",
    "procurement.purchase_request.create",
    "procurement.purchase_request.submit",
    "procurement.purchase_order.view",
    "procurement.reorder_suggestion.view",
    "analytics.forecast.view",
    "analytics.forecast.edit",
  ],
  warehouse_operator: [
    "procurement.purchase_request.view",
    "procurement.purchase_request.create",
    "procurement.purchase_request.submit",
    "procurement.purchase_order.view",
    "procurement.supplier_return.view",
    "procurement.supplier_return.create",
    "procurement.supplier_return.post",
  ],
  qa_qc: [
    "masterdata.supplier.approve",
    "procurement.purchase_request.create",
    "procurement.purchase_request.submit",
    "procurement.supplier_return.create",
  ],
  procurement: [
    "masterdata.supplier_price.view",
    "masterdata.supplier_price.edit",
    "procurement.purchase_request.view",
    "procurement.purchase_request.create",
    "procurement.purchase_request.edit",
    "procurement.purchase_request.submit",
    "procurement.purchase_request.void",
    "procurement.purchase_order.view",
    "procurement.purchase_order.create",
    "procurement.purchase_order.edit",
    "procurement.purchase_order.submit",
    "procurement.purchase_order.post",
    "procurement.purchase_order.export",
    "procurement.purchase_order.void",
    "procurement.supplier_return.view",
    "procurement.supplier_return.create",
    "procurement.supplier_return.post",
    "procurement.reorder_suggestion.view",
    "procurement.reorder_suggestion.approve",
    "procurement.supplier_performance.view",
    "analytics.forecast.view",
    // The PO document is generated by the sender (documents module, ADR-026).
    "documents.generated_document.view",
    "documents.generated_document.create",
  ],
  sales_cs: ["analytics.forecast.view"],
  finance: [
    "masterdata.supplier.view",
    "masterdata.supplier_price.view",
    "procurement.purchase_request.view",
    "procurement.purchase_order.view",
    "procurement.purchase_order.export",
    "procurement.supplier_return.view",
    "procurement.supplier_performance.view",
    "analytics.forecast.view",
  ],
  auditor: ["procurement.purchase_request.export", "procurement.purchase_order.export"],
};
for (const [role, grants] of Object.entries(W4A_GRANTS)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = [...new Set([...ROLE_BUNDLES[role].permissions, ...grants])];
}
const W4A_EXCLUDE: Record<string, readonly Permission[]> = {
  // OD: supplier v x*, supplier_price v*, PR v a*, PO v a x*, SR v a*, reorder v*, forecast v a* (ASL decisions are QA's).
  owner_director: [
    "masterdata.supplier.approve",
    "masterdata.supplier_price.edit",
    "procurement.purchase_request.create",
    "procurement.purchase_request.edit",
    "procurement.purchase_request.submit",
    "procurement.purchase_request.void",
    "procurement.purchase_request.export",
    "procurement.purchase_order.create",
    "procurement.purchase_order.edit",
    "procurement.purchase_order.submit",
    "procurement.purchase_order.post",
    "procurement.purchase_order.void",
    "procurement.supplier_return.create",
    "procurement.supplier_return.post",
    "procurement.reorder_suggestion.approve",
    "analytics.forecast.edit",
  ],
  // SA: no procurement records, prices or forecasts (matrix §3.4, §3.11 SA column "–").
  system_admin: [
    "masterdata.supplier_price.view",
    "procurement.purchase_request.view",
    "procurement.purchase_order.view",
    "procurement.supplier_return.view",
    "procurement.reorder_suggestion.view",
    "procurement.supplier_performance.view",
    "analytics.forecast.view",
  ],
  // SM: no supplier prices (matrix §3.2 supplier_price SM "–").
  site_manager: ["masterdata.supplier_price.view"],
  // QA: no prices, reorder suggestions or forecasts (matrix §3.2, §3.4, §3.11 QA "–").
  qa_qc: ["masterdata.supplier_price.view", "procurement.reorder_suggestion.view", "analytics.forecast.view"],
};
for (const [role, drop] of Object.entries(W4A_EXCLUDE)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = ROLE_BUNDLES[role].permissions.filter((p) => !drop.includes(p));
}

// Wave 4 W4B: operational finance grants (docs/permissions-matrix.md §3.10, ADR-020). owner_director holds every
// string, so the operational ones the matrix does not give the owner (create, edit, submit, post, void of
// money documents; lock; tax administration) are removed; VIEW_ALL roles (system_admin, site_manager, qa_qc,
// auditor) received every finance `.view`, so the ones the matrix shows as "–" are removed again.
const W4B_FINANCE_ALL: readonly Permission[] = PERMISSIONS.filter((p) => /^finance\.(invoice|supplier_bill|payment_record|credit_note|expense_claim|period_lock|tax_config)\./.test(p));
const W4B_GRANTS: Record<string, readonly Permission[]> = {
  // FI: v c e s a p o x on the money documents; period_lock v p (unlock is the owner's .void); tax_config v m.
  finance: W4B_FINANCE_ALL.filter((p) => p !== "finance.period_lock.void"),
  sales_cs: ["finance.invoice.view", "finance.invoice.create", "finance.invoice.submit", "finance.payment_record.view", "finance.credit_note.view", "finance.credit_note.create", "finance.credit_note.submit", "finance.expense_claim.create", "finance.expense_claim.submit"],
  procurement: ["finance.supplier_bill.view", "finance.supplier_bill.create", "finance.supplier_bill.submit", "finance.expense_claim.create", "finance.expense_claim.submit"],
  site_manager: ["finance.invoice.view", "finance.supplier_bill.view", "finance.expense_claim.view", "finance.expense_claim.approve"],
  production_planner: ["finance.expense_claim.create", "finance.expense_claim.submit"],
  production_operator: ["finance.expense_claim.create", "finance.expense_claim.submit"],
  warehouse_operator: ["finance.expense_claim.create", "finance.expense_claim.submit"],
  qa_qc: ["finance.expense_claim.create", "finance.expense_claim.submit"],
  auditor: ["finance.invoice.view", "finance.invoice.export", "finance.supplier_bill.view", "finance.payment_record.view", "finance.credit_note.view", "finance.expense_claim.view", "finance.period_lock.view", "finance.tax_config.view"],
};
for (const [role, grants] of Object.entries(W4B_GRANTS)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = [...new Set([...ROLE_BUNDLES[role].permissions, ...grants])];
}
// Roles that received finance strings through PERMISSIONS (owner) or VIEW_ALL keep exactly their matrix
// strings of these finance entities and lose the rest.
const W4B_KEEP: Record<string, readonly Permission[]> = {
  // OD: invoice v a x, supplier_bill v a, payment_record v a, credit_note v a, expense_claim v a, period_lock v o, tax_config v.
  owner_director: [
    "finance.invoice.view", "finance.invoice.approve", "finance.invoice.export",
    "finance.supplier_bill.view", "finance.supplier_bill.approve",
    "finance.payment_record.view", "finance.payment_record.approve",
    "finance.credit_note.view", "finance.credit_note.approve",
    "finance.expense_claim.view", "finance.expense_claim.approve",
    "finance.period_lock.view", "finance.period_lock.void",
    "finance.tax_config.view",
  ],
  system_admin: [],
  qa_qc: W4B_GRANTS.qa_qc,
  site_manager: W4B_GRANTS.site_manager,
  auditor: W4B_GRANTS.auditor,
};
for (const [role, keep] of Object.entries(W4B_KEEP)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = ROLE_BUNDLES[role].permissions.filter((p) => !W4B_FINANCE_ALL.includes(p) || keep.includes(p));
}

// Wave 4 W4C: CAPA, change control, recall cases (docs/permissions-matrix.md §3.6 capa, change_control,
// recall_case rows) and equipment maintenance (§3.5 maintenance rows, new in W4C). `.view` strings reach the
// VIEW_ALL roles (owner, system_admin, site_manager, qa_qc, auditor) automatically; the matrix keeps
// system_admin away from CAPA, change control and recall cases, and gives the owner view plus the approve
// strings only (second recall approver, CAPA closure and change approval as `a*`). Technicians are
// site_manager or production_operator (process map W13); the warehouse issues spare parts.
const W4C_GRANTS: Record<string, readonly Permission[]> = {
  site_manager: [
    "quality.capa.create",
    "quality.change_control.create",
    "quality.change_control.submit",
    "maintenance.plan.create",
    "maintenance.plan.edit",
    "maintenance.work_order.create",
    "maintenance.work_order.edit",
    "maintenance.work_order.post",
    "maintenance.work_order.void",
    "maintenance.spare_part.edit",
  ],
  production_planner: ["quality.change_control.view", "quality.change_control.create", "quality.change_control.submit", "maintenance.plan.view", "maintenance.work_order.view"],
  production_operator: ["maintenance.plan.view", "maintenance.work_order.view", "maintenance.work_order.create", "maintenance.work_order.edit", "maintenance.spare_part.view"],
  warehouse_operator: ["quality.recall_case.view", "maintenance.work_order.view", "maintenance.work_order.post", "maintenance.spare_part.view"],
  qa_qc: [
    "quality.capa.create",
    "quality.capa.submit",
    "quality.capa.approve",
    "quality.change_control.create",
    "quality.change_control.submit",
    "quality.change_control.approve",
    "quality.recall_case.create",
    "quality.recall_case.edit",
    "quality.recall_case.approve",
    "quality.recall_case.admin",
    "quality.recall_case.export",
  ],
  sales_cs: ["quality.recall_case.view", "quality.recall_case.edit", "quality.recall_case.export"],
  auditor: ["quality.recall_case.export"],
};
for (const [role, grants] of Object.entries(W4C_GRANTS)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = [...new Set([...ROLE_BUNDLES[role].permissions, ...grants])];
}
const W4C_EXCLUDE: Record<string, readonly Permission[]> = {
  owner_director: [
    "quality.capa.create",
    "quality.capa.submit",
    "quality.change_control.create",
    "quality.change_control.submit",
    "quality.recall_case.create",
    "quality.recall_case.edit",
    "quality.recall_case.admin",
    "maintenance.plan.create",
    "maintenance.plan.edit",
    "maintenance.work_order.create",
    "maintenance.work_order.edit",
    "maintenance.work_order.post",
    "maintenance.work_order.void",
    "maintenance.spare_part.edit",
  ],
  system_admin: ["quality.capa.view", "quality.change_control.view", "quality.recall_case.view"],
};
for (const [role, drop] of Object.entries(W4C_EXCLUDE)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = ROLE_BUNDLES[role].permissions.filter((p) => !drop.includes(p));
}

// Wave 4 W4E: customer portal administration (docs/permissions-matrix.md §3.8 rows portal_user, portal_catalog).
// SC v m (both, at the assignment's sites); SA v m* (portal users only); OD v* (catalogue only); AU v* (both).
// The VIEW_ALL roles received the two `.view` strings at definition; the matrix keeps them from SM and QA,
// the catalogue from SA and portal users from OD. Portal users themselves hold no internal permission:
// their capabilities live in src/modules/portal/capabilities.ts (matrix §7).
// Wave 4 integration (ADR-071): portal-user administration (`sales.portal_user.admin`, R) sits with site_manager
// and system_admin, not sales_cs, so the sales team keeps standard sessions (a restricted string would make every
// sales user privileged: 1 h idle and enforced TOTP). sales_cs keeps portal-user view and the catalogue (S).
const W4E_GRANTS: Record<string, readonly Permission[]> = {
  sales_cs: ["sales.portal_user.view", "sales.portal_catalog.view", "sales.portal_catalog.admin"],
  site_manager: ["sales.portal_user.view", "sales.portal_user.admin"],
  system_admin: ["sales.portal_user.view", "sales.portal_user.admin"],
  auditor: ["sales.portal_user.view", "sales.portal_catalog.view"],
};
for (const [role, grants] of Object.entries(W4E_GRANTS)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = [...new Set([...ROLE_BUNDLES[role].permissions, ...grants])];
}
const W4E_EXCLUDE: Record<string, readonly Permission[]> = {
  // ADR-139: the owner sees who has portal access (view, S) but neither invites nor changes it (admin stays with SM and SA).
  owner_director: ["sales.portal_user.admin", "sales.portal_catalog.admin"],
  system_admin: ["sales.portal_catalog.view", "sales.portal_catalog.admin"],
  site_manager: ["sales.portal_catalog.view", "sales.portal_catalog.admin"],
  qa_qc: ["sales.portal_user.view", "sales.portal_user.admin", "sales.portal_catalog.view", "sales.portal_catalog.admin"],
};
for (const [role, drop] of Object.entries(W4E_EXCLUDE)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = ROLE_BUNDLES[role].permissions.filter((p) => !drop.includes(p));
}

// Wave 4 W4D: offline sync grants (docs/permissions-matrix.md §3.12 sync_conflict, sync_command and device rows).
// `.view` strings reach the VIEW_ALL roles (system_admin, site_manager, auditor; qa_qc gets no platform.* views).
// Operators see and discard their own queue without a permission string (self-service, matrix §2.12).
const W4D_GRANTS: Record<string, readonly Permission[]> = {
  system_admin: ["platform.sync_command.void", "platform.device.admin"],
  site_manager: ["platform.sync_conflict.edit", "platform.sync_conflict.approve", "platform.sync_command.void", "platform.device.admin"],
};
for (const [role, grants] of Object.entries(W4D_GRANTS)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = [...new Set([...ROLE_BUNDLES[role].permissions, ...grants])];
}
// Matrix §3.12: the owner views sync queues and devices organization-wide; resolving, discarding and device
// administration are site manager and system administrator work.
const W4D_NOT_FOR_OWNER: readonly Permission[] = ["platform.sync_conflict.edit", "platform.sync_conflict.approve", "platform.sync_command.void", "platform.device.admin"];
ROLE_BUNDLES.owner_director.permissions = ROLE_BUNDLES.owner_director.permissions.filter((p) => !W4D_NOT_FOR_OWNER.includes(p));

// Wave 4 W4F: retention, legal holds, purge runs and restore drills (docs/permissions-matrix.md §3.12).
// owner_director holds every string (confirms policies as the qualified reviewers' signatory, signs off
// restore drills); system_admin edits policies and runs purges but cannot confirm them; qa_qc places and
// releases legal holds (data-model §12.1: owner_director or qa_qc); auditor reads everything (VIEW_ALL).
// Site managers do not see these organisation-wide platform screens.
const W4F_GRANTS: Record<string, readonly Permission[]> = {
  system_admin: ["platform.retention_policy.edit", "platform.purge_run.create", "platform.purge_run.post"],
  qa_qc: ["platform.retention_policy.view", "platform.legal_hold.view", "platform.legal_hold.create", "platform.legal_hold.void"],
};
for (const [role, grants] of Object.entries(W4F_GRANTS)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = [...new Set([...ROLE_BUNDLES[role].permissions, ...grants])];
}
const W4F_VIEWS: readonly Permission[] = ["platform.retention_policy.view", "platform.legal_hold.view", "platform.purge_run.view", "platform.restore_drill.view"];
for (const role of ["site_manager"]) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = ROLE_BUNDLES[role].permissions.filter((p) => !W4F_VIEWS.includes(p));
}

// ADR-074 (S2): production order daily log ("What happened today") and defect summaries. Operators and
// site managers write entries (and corrections, which are new entries with a reason); planners and QA
// read them. The `.view` string reaches the VIEW_ALL roles (system_admin, site_manager, auditor);
// owner_director holds every string.
const S2_GRANTS: Record<string, readonly Permission[]> = {
  production_operator: ["production.daily_log.view", "production.daily_log.create"],
  site_manager: ["production.daily_log.create"],
  production_planner: ["production.daily_log.view"],
  qa_qc: ["production.daily_log.view"],
};
for (const [role, grants] of Object.entries(S2_GRANTS)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = [...new Set([...ROLE_BUNDLES[role].permissions, ...grants])];
}

// ADR-138: "Take a few out" (docs/permissions-matrix.md §3.2 takeout row). The warehouse and the sales desk record
// take-outs (online shop orders, samples); the site manager also approves the ones above the limits and undoes any
// take-out (void = reversal with a reason); the owner holds every string. `.view` reaches the VIEW_ALL roles
// (system_admin, site_manager, qa_qc for the trace, auditor). A person undoes their own take-out the same day
// without `.void` (service rule).
const TAKEOUT_GRANTS: Record<string, readonly Permission[]> = {
  site_manager: ["inventory.takeout.create", "inventory.takeout.approve", "inventory.takeout.void", "inventory.takeout.export"],
  warehouse_operator: ["inventory.takeout.view", "inventory.takeout.create", "inventory.takeout.export"],
  sales_cs: ["inventory.takeout.view", "inventory.takeout.create", "inventory.takeout.export"],
  auditor: ["inventory.takeout.export"],
};
for (const [role, grants] of Object.entries(TAKEOUT_GRANTS)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = [...new Set([...ROLE_BUNDLES[role].permissions, ...grants])];
}

// ADR-144: "Only for these customers" on a product or a choice value is a sales decision (S: it decides what a customer
// may see and buy). sales_cs at the assignment's sites (products and customers are organization records, so the grant
// works organization-wide like masterdata.customer.edit); owner_director holds every string. Choice groups themselves
// need masterdata.product.edit and their extra prices sales.price_list.edit (no new string).
const CUSTPROD_GRANTS: Record<string, readonly Permission[]> = {
  sales_cs: ["sales.product_customer.admin"],
};
for (const [role, grants] of Object.entries(CUSTPROD_GRANTS)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = [...new Set([...ROLE_BUNDLES[role].permissions, ...grants])];
}

// ADR-145: "Ask for a new product" (docs/permissions-matrix.md §3.8 product_request row). The sales desk takes, offers,
// says the customer's answer on their behalf and declines (void, with a reason); QA/regulatory signs the checklist
// (approve); the planner (R&D) sees the requests and marks the sample with `masterdata.formula.edit`, which planners,
// site managers and the owner already hold. `.view` reaches the VIEW_ALL roles (system_admin, site_manager, qa_qc,
// auditor); owner_director holds every string.
const NPR_GRANTS: Record<string, readonly Permission[]> = {
  sales_cs: ["sales.product_request.view", "sales.product_request.create", "sales.product_request.edit", "sales.product_request.void"],
  production_planner: ["sales.product_request.view"],
  qa_qc: ["sales.product_request.approve"],
};
for (const [role, grants] of Object.entries(NPR_GRANTS)) {
  if (ROLE_BUNDLES[role]) ROLE_BUNDLES[role].permissions = [...new Set([...ROLE_BUNDLES[role].permissions, ...grants])];
}

// ADR-084 (docs/FLOOR_DISPLAY.md §5): the read-only "Floor display" role of the production TV account.
// Defined last on purpose: no grant or exclusion loop above may widen it. Site-scoped (never organization-wide);
// revoking the display user's assignment turns the TV off.
ROLE_BUNDLES.floor_display = {
  name: "Floor display",
  orgWide: false,
  permissions: ["production.batch.view", "production.work_order.view", "production.daily_log.view"],
};
