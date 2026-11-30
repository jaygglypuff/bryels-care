"use server";
import type { ActionState } from "@/lib/errors";
import {
  addChoiceGroup,
  addChoiceValue,
  addProductCustomer,
  removeProductCustomer,
  renameChoiceValue,
  retireChoiceGroup,
  retireChoiceValue,
  setChoiceValueCustomers,
  setChoiceValuePrice,
  setProductOnlyForCustomers,
  updateChoiceGroup,
} from "@/modules/sales";
import { act, field } from "../../_org/act";

/**
 * ADR-144 server actions of the product page: "Who can buy it" and "Customer choices". Thin adapters: the sales
 * services check the permission, validate, write the audit and keep history; nothing is decided here.
 */
type A = (prev: ActionState, fd: FormData) => Promise<ActionState>;
const back = (fd: FormData) => [`/masterdata/products/${field(fd, "_product")}`, "/masterdata/products"];

export const addProductCustomerAction: A = async (_p, fd) =>
  act((ctx) => addProductCustomer(ctx, field(fd, "_product"), field(fd, "customerId")), { revalidate: back(fd), message: "Added. Only the customers on the list see and buy it now." });

export const removeProductCustomerAction: A = async (_p, fd) =>
  act((ctx) => removeProductCustomer(ctx, field(fd, "_product"), field(fd, "_customer"), field(fd, "reason")), { revalidate: back(fd), message: "Taken off the list." });

export const productOnlyForAction: A = async (_p, fd) =>
  act((ctx) => setProductOnlyForCustomers(ctx, field(fd, "_product"), field(fd, "_on") === "true", field(fd, "reason")), {
    revalidate: back(fd),
    message: field(fd, "_on") === "true" ? "Now only for the customers on the list." : "Every customer may buy it again.",
  });

export const addChoiceGroupAction: A = async (_p, fd) =>
  act((ctx) => addChoiceGroup(ctx, field(fd, "_product"), { name: field(fd, "name"), kind: field(fd, "kind"), required: field(fd, "required") === "true", maxLength: field(fd, "maxLength") }), {
    revalidate: back(fd),
    message: (g) => (g.kind === "text" ? `"${g.name}" added: the customer types it.` : `"${g.name}" added. Now add its options.`),
  });

export const changeChoiceGroupAction: A = async (_p, fd) =>
  act((ctx) => updateChoiceGroup(ctx, field(fd, "_group"), { name: field(fd, "name") || undefined, required: field(fd, "required") === "true", maxLength: fd.has("maxLength") ? field(fd, "maxLength") : undefined }), { revalidate: back(fd), message: "Saved." });

export const retireChoiceGroupAction: A = async (_p, fd) =>
  act((ctx) => retireChoiceGroup(ctx, field(fd, "_group"), field(fd, "reason")), { revalidate: back(fd), message: "Stopped. Orders that have it keep it." });

export const addChoiceValueAction: A = async (_p, fd) =>
  act((ctx) => addChoiceValue(ctx, field(fd, "_group"), { label: field(fd, "label"), extraAmount: field(fd, "extraAmount") }), { revalidate: back(fd), message: (v) => `"${v.label}" added.` });

export const renameChoiceValueAction: A = async (_p, fd) =>
  act((ctx) => renameChoiceValue(ctx, field(fd, "_value"), field(fd, "label")), { revalidate: back(fd), message: "Saved." });

export const choiceValuePriceAction: A = async (_p, fd) =>
  act((ctx) => setChoiceValuePrice(ctx, field(fd, "_value"), field(fd, "extraAmount"), field(fd, "reason")), { revalidate: back(fd), message: "Extra price saved. Orders already written keep their price." });

export const retireChoiceValueAction: A = async (_p, fd) =>
  act((ctx) => retireChoiceValue(ctx, field(fd, "_value"), field(fd, "reason")), { revalidate: back(fd), message: "Stopped. Orders that have it keep it." });

export const choiceValueCustomersAction: A = async (_p, fd) =>
  act((ctx) => setChoiceValueCustomers(ctx, field(fd, "_value"), field(fd, "who") === "some" ? fd.getAll("customerIds").map(String) : null), {
    revalidate: back(fd),
    message: field(fd, "who") === "some" ? "Saved: only the ticked customers see this option." : "Saved: every customer sees this option.",
  });
