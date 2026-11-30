// Re-exports for the ADR-144 unit test: the pure parts of the sales services (no database is touched).
export { resolveLineChoices, type OfferedChoiceGroup } from "@/modules/sales/product-choices";
export { onlyForWords } from "@/modules/sales/product-customers";
export { salesCheckStep as salesCheckStepForTest } from "@/modules/sales/crm-approvals";
