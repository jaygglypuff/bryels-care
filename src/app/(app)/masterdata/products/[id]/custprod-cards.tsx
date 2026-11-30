import Link from "next/link";
import type { AuthContext } from "@/lib/auth/context";
import { fmtMoney } from "@/lib/qty";
import { productChoices, productCustomerChoices, productCustomerOptions, productCustomerView } from "@/modules/sales";
import { Card, CardTitle } from "@/ui/core";
import { Banner, Chip } from "@/ui/status";
import { ActionForm, CheckField, MultiCheckField, SelectField, TextField } from "../../_org/form";
import {
  addChoiceGroupAction,
  addChoiceValueAction,
  addProductCustomerAction,
  changeChoiceGroupAction,
  choiceValueCustomersAction,
  choiceValuePriceAction,
  productOnlyForAction,
  removeProductCustomerAction,
  renameChoiceValueAction,
  retireChoiceGroupAction,
  retireChoiceValueAction,
} from "./custprod-actions";

const DOC_WORD = { customer_order: "Customer order", price_offer: "Price offer", price_list: "Price list" } as const;
const docHref = (d: { kind: keyof typeof DOC_WORD; id: string }) => (d.kind === "customer_order" ? `/sales/${d.id}` : d.kind === "price_offer" ? `/sales/quotations/${d.id}` : `/sales/price-lists/${d.id}`);

/**
 * ADR-144 "Who can buy it": every customer, or only the customers on the list ("Only for Isla Spa Supplies"). People
 * with sales.product_customer.admin change it; everyone who sees products reads it. Open documents of other customers
 * that still carry the product are listed (they are not changed).
 */
export async function WhoCanBuyCard({ ctx, productId, productName }: { ctx: AuthContext; productId: string; productName: string }) {
  const v = await productCustomerView(ctx, productId);
  const options = v.canChange ? await productCustomerOptions(ctx, productId) : [];
  const hidden = { _product: productId };
  return (
    <Card>
      <CardTitle>Who can buy it</CardTitle>
      <p className="text-[15px] font-medium text-fg" data-testid="only-for">
        {v.only ? v.words : "Every customer (when they have a price for it)"}
      </p>
      <p className="mt-1 text-[13px] text-fg-2">
        {v.only
          ? `Other customers do not see ${productName} in the customer portal, and sales cannot put it on their orders, price offers or price lists.`
          : `Want ${productName} only for some customers? Add the first customer below. The others stop seeing it.`}
      </p>
      {v.only && v.customers.length > 0 && (
        <ul className="mt-3 flex flex-col divide-y divide-line rounded-[8px] border border-line">
          {v.customers.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[14px]">
              {ctx.can("masterdata.customer.view") ? (
                <Link href={`/sales/customers/${c.id}`} className="font-medium text-primary-text hover:underline">
                  {c.name}
                </Link>
              ) : (
                <span className="font-medium">{c.name}</span>
              )}
              {v.canChange && (
                <details>
                  <summary className="flex min-h-[44px] cursor-pointer items-center text-[13px] text-primary-text">Take off the list</summary>
                  <div className="mt-2 w-full max-w-sm">
                    <ActionForm action={removeProductCustomerAction} submitLabel={`Take ${c.name} off`} variant="danger" hidden={{ ...hidden, _customer: c.id }}>
                      <p className="text-[13px] text-fg-2">{c.name} stops seeing it. Orders already written stay as they are.</p>
                      <TextField name="reason" label="Why? (kept on record)" />
                    </ActionForm>
                  </div>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
      {v.otherCustomersOpen.length > 0 && (
        <div className="mt-3" data-testid="only-for-open-docs">
          <Banner tone="warn" title="Still on open papers of other customers">
            These were written before it became only for some customers. They are not changed; change or cancel them if needed.
            <ul className="mt-1 list-disc pl-5">
              {v.otherCustomersOpen.map((d) => (
                <li key={`${d.kind}-${d.id}`}>
                  <Link href={docHref(d)} className="underline">
                    {DOC_WORD[d.kind]} {d.number}
                  </Link>{" "}
                  · {d.customerName}
                </li>
              ))}
            </ul>
          </Banner>
        </div>
      )}
      {v.canChange && (
        <div className="mt-4 flex flex-col gap-4 border-t border-line pt-3">
          {options.length > 0 && (
            <ActionForm action={addProductCustomerAction} submitLabel={v.only ? "Add this customer" : "Only for this customer"} variant="secondary" hidden={hidden}>
              <SelectField name="customerId" label={v.only ? "Add a customer to the list" : "Only for which customer?"} options={options.map((c) => ({ value: c.id, label: c.name }))} emptyLabel="Choose the customer…" />
            </ActionForm>
          )}
          {v.only && (
            <details>
              <summary className="flex min-h-[44px] cursor-pointer items-center text-[14px] text-primary-text">Sell it to every customer again</summary>
              <div className="mt-2 max-w-md">
                <ActionForm action={productOnlyForAction} submitLabel="Sell to every customer" variant="secondary" hidden={{ ...hidden, _on: "false" }}>
                  <p className="text-[13px] text-fg-2">Every customer with a price for it sees it again. The list is kept in case you switch back.</p>
                  <TextField name="reason" label="Why? (kept on record)" />
                </ActionForm>
              </div>
            </details>
          )}
        </div>
      )}
    </Card>
  );
}

/**
 * ADR-144 "Customer choices": groups (pick one or typed text), their options and extra prices, and options only for
 * some customers. Groups and options: masterdata.product.edit; prices: sales.price_list.edit (shown only with
 * sales.price_list.view); customer limits: sales.product_customer.admin. A used group or option keeps its name.
 */
export async function ChoicesCard({ ctx, productId, productName }: { ctx: AuthContext; productId: string; productName: string }) {
  const v = await productChoices(ctx, productId);
  const customers = v.canLimit ? (await productCustomerChoices(ctx)).map((c) => ({ value: c.id, label: c.name })) : [];
  const hidden = { _product: productId };
  return (
    <Card>
      <CardTitle>Customer choices ({v.groups.length})</CardTitle>
      <p className="text-[13px] text-fg-2">
        {v.groups.length
          ? `What a customer chooses when ordering ${productName}. An order with choices gets a sales check before it is confirmed, and the floor sees the choices on the production order.`
          : `Can customers choose something, like the scent or a text on the label? Add a choice below.`}
      </p>
      {v.groups.length > 0 && (
        <ul className="mt-3 flex flex-col gap-3">
          {v.groups.map((g) => (
            <li key={g.id} className="rounded-[8px] border border-line p-3" data-testid="choice-group">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[15px] font-semibold text-fg">{g.name}</p>
                <Chip tone={g.required ? "info" : "neu"}>{g.required ? "Must choose" : "If wanted"}</Chip>
                <span className="text-[13px] text-fg-2">{g.kind === "text" ? `The customer types it (up to ${g.maxLength} letters)` : "Pick one"}</span>
              </div>
              {g.kind === "pick_one" && (
                <ul className="mt-2 flex flex-col divide-y divide-line">
                  {g.values.map((x) => (
                    <li key={x.id} className="flex flex-wrap items-start justify-between gap-2 py-2 text-[14px]">
                      <span className="min-w-0">
                        <span className="font-medium">{x.label}</span>
                        {v.seesPrices && x.extraAmount && x.extraAmount !== "0.00" ? <span className="ml-2 tabular text-fg-2">+{fmtMoney(x.extraAmount)} a piece</span> : null}
                        {x.onlyForWords && <span className="ml-2 text-[13px] text-fg-2">· {x.onlyForWords}</span>}
                        {x.used && <span className="ml-2 text-[12px] text-muted">· on orders: name stays</span>}
                      </span>
                      {(v.canEdit || v.canPrice || v.canLimit) && (
                        <details className="w-full sm:w-auto">
                          <summary className="flex min-h-[44px] cursor-pointer items-center text-[13px] text-primary-text">Change</summary>
                          <div className="mt-2 flex max-w-md flex-col gap-4">
                            {v.canPrice && (
                              <ActionForm action={choiceValuePriceAction} submitLabel="Save the extra price" variant="secondary" hidden={{ ...hidden, _value: x.id }}>
                                <TextField name="extraAmount" label="Extra price for each piece (₱)" inputMode="decimal" defaultValue={x.extraAmount ?? "0.00"} hint="0 for none. Orders already written keep their price." />
                              </ActionForm>
                            )}
                            {v.canEdit && !x.used && (
                              <ActionForm action={renameChoiceValueAction} submitLabel="Save the name" variant="secondary" hidden={{ ...hidden, _value: x.id }}>
                                <TextField name="label" label="Name of the option" defaultValue={x.label} />
                              </ActionForm>
                            )}
                            {v.canLimit && (
                              <ActionForm action={choiceValueCustomersAction} submitLabel="Save who sees it" variant="secondary" hidden={{ ...hidden, _value: x.id }}>
                                <SelectField name="who" label="Who sees this option?" defaultValue={x.onlyForListedCustomers ? "some" : "all"} options={[{ value: "all", label: "Every customer" }, { value: "some", label: "Only the customers ticked below" }]} />
                                <MultiCheckField name="customerIds" label="Customers" options={customers} defaultValues={x.customers.map((c) => c.id)} />
                              </ActionForm>
                            )}
                            {v.canEdit && (
                              <ActionForm action={retireChoiceValueAction} submitLabel="Stop this option" variant="danger" hidden={{ ...hidden, _value: x.id }}>
                                <p className="text-[13px] text-fg-2">New orders cannot pick it. Orders that have it keep it.</p>
                                <TextField name="reason" label="Why? (kept on record)" />
                              </ActionForm>
                            )}
                          </div>
                        </details>
                      )}
                    </li>
                  ))}
                  {g.values.length === 0 && <li className="py-2 text-[13px] text-[var(--warn-fg)]">No options yet: customers are not asked this until you add one.</li>}
                </ul>
              )}
              {v.canEdit && (
                <div className="mt-2 flex flex-col gap-3 border-t border-line pt-2">
                  {g.kind === "pick_one" && (
                    <details>
                      <summary className="flex min-h-[44px] cursor-pointer items-center text-[14px] font-medium text-primary-text">Add an option to {g.name}</summary>
                      <div className="mt-2 max-w-md">
                        <ActionForm action={addChoiceValueAction} submitLabel="Add the option" variant="secondary" hidden={{ ...hidden, _group: g.id }}>
                          <TextField name="label" label="Name of the option" placeholder="Lavender" />
                          {v.canPrice && <TextField name="extraAmount" label="Extra price for each piece (₱)" inputMode="decimal" placeholder="0.00" hint="Leave empty for none." />}
                        </ActionForm>
                      </div>
                    </details>
                  )}
                  <details>
                    <summary className="flex min-h-[44px] cursor-pointer items-center text-[14px] text-primary-text">Change or stop {g.name}</summary>
                    <div className="mt-2 flex max-w-md flex-col gap-4">
                      <ActionForm action={changeChoiceGroupAction} submitLabel="Save" variant="secondary" hidden={{ ...hidden, _group: g.id }}>
                        {!g.used && <TextField name="name" label="Name" defaultValue={g.name} />}
                        <CheckField name="required" label="The customer must choose this" defaultChecked={g.required} />
                        {g.kind === "text" && <TextField name="maxLength" label="Longest text (letters)" inputMode="numeric" defaultValue={g.maxLength ?? 40} />}
                      </ActionForm>
                      <ActionForm action={retireChoiceGroupAction} submitLabel={`Stop ${g.name}`} variant="danger" hidden={{ ...hidden, _group: g.id }}>
                        <p className="text-[13px] text-fg-2">New orders are not asked this any more. Orders that have it keep it.</p>
                        <TextField name="reason" label="Why? (kept on record)" />
                      </ActionForm>
                    </div>
                  </details>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {v.canEdit ? (
        <details className="mt-4 border-t border-line pt-2" id="add-choice">
          <summary className="flex min-h-[48px] cursor-pointer items-center font-medium text-primary-text">Add a choice (like Scent or Text on the label)</summary>
          <div className="mt-3 max-w-md">
            <ActionForm action={addChoiceGroupAction} submitLabel="Add the choice" variant="secondary" hidden={hidden}>
              <TextField name="name" label="Name the customer reads" placeholder="Scent" />
              <SelectField
                name="kind"
                label="How does the customer choose?"
                defaultValue="pick_one"
                options={[
                  { value: "pick_one", label: "Pick one from a list (Scent, Colour, Size)" },
                  { value: "text", label: "Type a text (Text on the label)" },
                ]}
              />
              <CheckField name="required" label="The customer must choose this" defaultChecked />
              <TextField name="maxLength" label="Longest text, for a typed text (letters)" inputMode="numeric" placeholder="40" />
            </ActionForm>
          </div>
        </details>
      ) : (
        !v.groups.length && <p className="mt-2 text-[13px] text-muted">The planner or QA adds choices to a product.</p>
      )}
    </Card>
  );
}
