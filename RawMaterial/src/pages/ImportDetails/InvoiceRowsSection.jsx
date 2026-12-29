import React, { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import SearchableSelect from "../../components/dropdown/SearchableSelect";
import { invoiceSnapshot, itemKey, itemSource, newInvoiceRow, orderQuantity, overOrderErrors } from "./poInvoices";

const ErrorText = ({ children }) => (children ? <p className="mt-1 text-xs text-red-600">{children}</p> : null);

// The invoice rows of the import details form: add, edit and remove.
// errors: { row key: { field: message } }; onRowEdited(key, fields) clears the errors of edited fields
const InvoiceRowsSection = ({ rows, setRows, errors, onRowEdited, items, itemsLoading, itemsError, onRetryItems, isSavedRecord }) => {
  // One empty row is open when there are no invoices. It joins the form's rows once something is entered in it,
  // so leaving it empty does not block saving (invoices are optional).
  const [starterRow, setStarterRow] = useState(() => newInvoiceRow());
  const shownRows = rows.length ? rows : [starterRow];
  // No more invoice rows than items in the PO. Saved rows above the limit stay; only adding stops.
  const canAdd = shownRows.length < items.length;
  const overOrder = overOrderErrors(rows, items);

  const options = [];
  items.forEach((item) => {
    const id = itemKey(item.itemId, itemSource(item));
    // The same item can be on several PO lines
    if (item.itemId && !options.some((o) => o.id === id)) {
      options.push({ id, name: item.itemName || item.name || String(item.itemId), hint: item.unit || "" });
    }
  });

  const update = (key, changes) => {
    setRows((prev) => {
      const next = (prev.length ? prev : [starterRow]).map((row) => (row.key === key ? { ...row, ...changes } : row));
      // Emptied again: back to the untouched starter row
      const isStarter = next.length === 1 && next[0].key === starterRow.key;
      return isStarter && JSON.stringify(invoiceSnapshot(next)) === JSON.stringify(invoiceSnapshot([starterRow])) ? [] : next;
    });
    onRowEdited(key, Object.keys(changes));
  };

  const pickItem = (row, optionId) => {
    const item = items.find((i) => itemKey(i.itemId, itemSource(i)) === optionId);
    if (!item) return;
    update(row.key, {
      item_id: String(item.itemId),
      source: itemSource(item),
      unit: item.unit || "", // always the PO item's unit: the user cannot change it
    });
  };

  const remove = (row, index) => {
    // Saved invoices, and the invoice of an old record (it has no row id)
    const isSaved = Boolean(row.id) || (isSavedRecord && row.old);
    if (
      isSaved &&
      !window.confirm(
        `Remove invoice ${row.commercial_invoice_no || `row ${index + 1}`}? It will be deleted when you save this form.`,
      )
    ) {
      return;
    }
    setRows((prev) => prev.filter((r) => r.key !== row.key));
    setStarterRow(newInvoiceRow());
  };

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h3 className="card-title">Commercial invoices{rows.length > 0 && ` (${rows.length})`}</h3>
          <p className="text-xs text-ink-500">
            One row per item. If an invoice covers several items, add a row for each with the same invoice number.
          </p>
        </div>
      </div>
      <div className="card-body space-y-3">
        {itemsError && (
          <p role="alert" className="text-sm text-red-600">
            {itemsError}{" "}
            <button type="button" onClick={onRetryItems} className="font-semibold underline underline-offset-2">
              Try again
            </button>
          </p>
        )}

        {shownRows.map((row, index) => {
          const own = { ...(overOrder[row.key] && { quantity: overOrder[row.key] }), ...errors[row.key] };
          const ordered = orderQuantity(items, row.item_id, row.source);
          const id = (name) => `${name}_${row.key}`;
          const value = row.item_id ? itemKey(row.item_id, row.source) : "";
          const notInPo = value && !itemsLoading && !itemsError && !options.some((o) => o.id === value);
          const input = (name, label, props = {}, required = false) => (
            <div>
              <label className="label" htmlFor={id(name)}>
                {label} {required && <span className="text-red-500">*</span>}
              </label>
              <input
                id={id(name)}
                type="text"
                value={row[name]}
                onChange={(e) => update(row.key, { [name]: e.target.value })}
                className={`input ${own[name] ? "border-red-400" : ""}`}
                {...props}
              />
              <ErrorText>{own[name]}</ErrorText>
            </div>
          );
          return (
            <div
              key={row.key}
              id={`invoice_${row.key}`}
              className={`rounded-lg border p-3 ${Object.values(own).some(Boolean) ? "border-red-300 bg-red-50" : "border-ink-200 bg-white"}`}
            >
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Invoice row {index + 1}</p>
                {rows.length > 0 && (
                  <button
                    type="button"
                    onClick={() => remove(row, index)}
                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-100"
                    aria-label={`Remove invoice row ${index + 1}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove
                  </button>
                )}
              </div>
              <div className="mb-3 grid gap-3 sm:grid-cols-2">
                {input("commercial_invoice_no", "Invoice No")}
                {input("commercial_invoice_date", "Invoice Date", { type: "date" })}
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr]">
                <div className="min-w-0 sm:col-span-2 lg:col-span-1">
                  <p className="label">
                    Item <span className="text-red-500">*</span>
                  </p>
                  <SearchableSelect
                    options={notInPo ? [...options, { id: value, name: "Saved item (not found in this PO)" }] : options}
                    value={value}
                    onChange={(optionId) => pickItem(row, optionId)}
                    loading={itemsLoading}
                    invalid={Boolean(own.item_id)}
                    placeholder="Select an item of this PO"
                    searchPlaceholder="Search items..."
                  />
                  <ErrorText>{own.item_id}</ErrorText>
                </div>
                <div className="sm:col-span-2 lg:col-span-1">
                  {input(
                    "quantity",
                    `Quantity${row.unit ? ` (${row.unit})` : ""}`,
                    {
                      inputMode: "decimal",
                      placeholder: "0",
                      onChange: (e) => {
                        // Up to 3 decimal places
                        if (/^\d*\.?\d{0,3}$/.test(e.target.value)) update(row.key, { quantity: e.target.value });
                      },
                    },
                    true,
                  )}
                  <ErrorText>{own.unit}</ErrorText>
                  {ordered !== null && (
                    <p className="mt-1 text-xs text-ink-500">
                      Order quantity: {ordered} {row.unit}
                    </p>
                  )}
                </div>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor={id("commodity_description")}>
                    Description
                  </label>
                  <textarea
                    id={id("commodity_description")}
                    rows={1}
                    value={row.commodity_description}
                    onChange={(e) => update(row.key, { commodity_description: e.target.value })}
                    className={`input resize-y ${own.commodity_description ? "border-red-400" : ""}`}
                  />
                  <ErrorText>{own.commodity_description}</ErrorText>
                </div>
              </div>
            </div>
          );
        })}

        <button
          type="button"
          onClick={() => setRows((prev) => [...(prev.length ? prev : [starterRow]), newInvoiceRow()])}
          disabled={!canAdd}
          className="btn-primary border border-black px-3 py-1.5 text-xs"
        >
          <Plus className="h-3.5 w-3.5" /> Add invoice
        </button>
        {!canAdd && items.length > 0 && (
          <p className="text-xs text-ink-500">
            This PO has {items.length} {items.length === 1 ? "item" : "items"}, so you can add up to {items.length} invoice{" "}
            {items.length === 1 ? "row" : "rows"}.
          </p>
        )}
      </div>
    </section>
  );
};

export default InvoiceRowsSection;
