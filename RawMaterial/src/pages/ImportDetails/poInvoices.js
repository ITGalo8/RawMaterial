// Invoice rows (po_invoices) of an import details record. One row is one item on one invoice.
// Old records have no po_invoices: their invoice is in commercial_invoice_no, commercial_invoice_date,
// commodity_discription, quantity and unit (read by ./invoices).
import { readInvoiceRows, splitQuantities, writeInvoiceRows } from "./invoices.js";

const text = (v) => String(v ?? "").trim();

const ROW_FIELDS = [
  "item_id",
  "source",
  "commercial_invoice_no",
  "commercial_invoice_date",
  "commodity_description",
  "quantity",
  "unit",
];
const OLD_FIELDS = ["commercial_invoice_no", "commercial_invoice_date", "commodity_discription", "quantity", "unit"];
const ERROR_LABELS = {
  item_id: "Item",
  source: "Item",
  quantity: "Quantity",
  unit: "Unit",
  commercial_invoice_no: "Invoice number",
  commercial_invoice_date: "Invoice date",
  commodity_description: "Description",
};

let lastKey = 0;
// key: identifies the row on the page only; id: the saved invoice's id (null for a new row);
// old: filled from the old single invoice fields
export const newInvoiceRow = (fields = {}) => {
  lastKey += 1;
  return {
    key: `row-${lastKey}`,
    id: fields.id ?? null,
    old: Boolean(fields.old),
    ...Object.fromEntries(ROW_FIELDS.map((name) => [name, text(fields[name])])),
  };
};

// "12.500" -> "12.5"
const plainNumber = (v) => {
  const value = text(v);
  return value !== "" && Number.isFinite(Number(value)) ? String(Number(value)) : value;
};

const hasPoInvoices = (record) => Array.isArray(record?.po_invoices) && record.po_invoices.length > 0;

// Record -> form rows. An old record gives rows without an item, for the user to pick.
export const recordToInvoiceRows = (record) => {
  if (hasPoInvoices(record)) {
    return record.po_invoices.map((row) =>
      newInvoiceRow({
        ...row,
        commercial_invoice_date: text(row.commercial_invoice_date).slice(0, 10),
        quantity: plainNumber(row.quantity),
      }),
    );
  }
  return readInvoiceRows(record)
    .flatMap((row) =>
      splitQuantities(row).map((pair) =>
        newInvoiceRow({
          old: true,
          commercial_invoice_no: row.no,
          commercial_invoice_date: row.date,
          commodity_description: row.description,
          quantity: plainNumber(pair.quantity),
          unit: pair.unit,
        }),
      ),
    )
    .filter((row) => ROW_FIELDS.some((name) => row[name]));
};

// Record -> lines to show: [{ no, date, item_id, source, description, quantity, unit }]
export const invoiceLines = (record) =>
  recordToInvoiceRows(record).map((row) => ({
    no: row.commercial_invoice_no,
    date: row.commercial_invoice_date,
    item_id: row.item_id,
    source: row.source,
    description: row.commodity_description,
    quantity: row.quantity,
    unit: row.unit,
  }));

// ---------- PO items ----------
export const itemKey = (itemId, source) => `${text(source)}:${text(itemId)}`;
export const itemSource = (item) => item?.itemSource || "mysql";
export const findPoItem = (items, itemId, source) =>
  text(itemId) ? (items || []).find((i) => itemKey(i.itemId, itemSource(i)) === itemKey(itemId, source)) : undefined;

// Ordered quantity of an item (it can be on several PO lines); null when it is not known
export const orderQuantity = (items, itemId, source) => {
  const lines = (items || []).filter((i) => text(itemId) && itemKey(i.itemId, itemSource(i)) === itemKey(itemId, source));
  const total = lines.reduce((sum, line) => sum + (text(line.quantity) ? Number(line.quantity) : NaN), 0);
  return lines.length && Number.isFinite(total) ? Number(total.toFixed(6)) : null;
};

// { row key: message } for the rows of every item whose rows add up to more than the ordered quantity
export const overOrderErrors = (rows, items) => {
  const groups = new Map();
  rows.forEach((row) => {
    if (!row.item_id || !(Number(row.quantity) > 0)) return;
    const key = itemKey(row.item_id, row.source);
    groups.set(key, [...(groups.get(key) || []), row]);
  });
  const errors = {};
  groups.forEach((group) => {
    const limit = orderQuantity(items, group[0].item_id, group[0].source);
    const total = Number(group.reduce((sum, row) => sum + Number(row.quantity), 0).toFixed(6));
    if (limit === null || total <= limit) return;
    const message =
      group.length === 1
        ? `Cannot be more than the order quantity (${limit})`
        : `The ${group.length} rows of this item add up to ${total}, more than the order quantity (${limit})`;
    group.forEach((row) => (errors[row.key] = message));
  });
  return errors;
};

// ---------- Comparing and sending ----------
// Comparable text of the rows (the page-only key is left out)
export const invoiceSnapshot = (rows) =>
  (rows || []).map((row) => [row.id ?? null, ...ROW_FIELDS.map((name) => text(row[name]))]);
const sameRows = (a, b) => JSON.stringify(invoiceSnapshot(a)) === JSON.stringify(invoiceSnapshot(b));

export const invoicesChanged = (savedRecord, rows) => !sameRows(recordToInvoiceRows(savedRecord), rows);

const toApiValue = (name, value) => (name === "quantity" ? Number(value) : text(value));

// New invoice: every filled field, no id
const newRowToApi = (row) =>
  Object.fromEntries(ROW_FIELDS.filter((name) => text(row[name])).map((name) => [name, toApiValue(name, row[name])]));

// Saved invoice: its id and the changed fields (the API keeps the others); null clears a field
const savedRowToApi = (row, saved) => {
  const out = { id: row.id };
  ROW_FIELDS.forEach((name) => {
    if (saved && text(row[name]) === text(saved[name])) return;
    out[name] = text(row[name]) ? toApiValue(name, row[name]) : null;
  });
  // An item is always item_id and source together
  if ("item_id" in out || "source" in out) Object.assign(out, { item_id: row.item_id, source: row.source });
  return out;
};

export const invoicesForCreate = (rows) => (rows.length ? { po_invoices: rows.map(newRowToApi) } : {});

// The API deletes every saved row missing from po_invoices, so all rows are sent when any of them changed.
// Nothing is sent when none changed, which leaves the invoices as they are.
export const invoicesForUpdate = (savedRecord, rows) => {
  if (!invoicesChanged(savedRecord, rows)) return {};
  const saved = new Map(recordToInvoiceRows(savedRecord).map((row) => [text(row.id), row]));
  const body = {
    po_invoices: rows.map((row) => (row.id ? savedRowToApi(row, saved.get(text(row.id))) : newRowToApi(row))),
  };
  // All invoices removed: clear the old fields too, or the old invoice would show again
  if (rows.length === 0) {
    OLD_FIELDS.forEach((name) => {
      if (text(savedRecord?.[name])) body[name] = null;
    });
  }
  return body;
};

// ---------- Errors: { row key: { field: message } } ----------
export const validateInvoices = (rows) => {
  const errors = {};
  rows.forEach((row) => {
    const own = {};
    if (!row.item_id) own.item_id = "Select an item";
    const quantity = text(row.quantity);
    if (!quantity) own.quantity = "Quantity is required";
    else if (!/^(\d+\.?\d*|\.\d+)$/.test(quantity)) own.quantity = "Enter a number, 0 or more";
    else if (!/^\d*\.?\d{0,3}$/.test(quantity)) own.quantity = "Up to 3 decimal places";
    if (Object.keys(own).length) errors[row.key] = own;
  });
  return errors;
};

// API errors name the row and field, e.g. "po_invoices[0].quantity". Rows are sent in the form's order.
export const splitInvoiceErrors = (apiErrors, rows) => {
  const invoiceErrors = {};
  const rest = [];
  apiErrors.forEach((error) => {
    const message = text(error?.message);
    const match = /^po_invoices\[(\d+)\](?:\.(\w+))?/.exec(text(error?.field)) || /^po_invoices\[(\d+)\](?:\.(\w+))?/.exec(message);
    const row = match && rows[Number(match[1])];
    if (!row) {
      rest.push(error);
      return;
    }
    // Errors about the item, its source or the whole row show under the item
    const name = match[2] && match[2] !== "source" && ERROR_LABELS[match[2]] ? match[2] : "item_id";
    const readable = message
      .replace(/^po_invoices\[\d+\](?:\.(\w+))?:?\s*/, (_, field) => (field ? `${ERROR_LABELS[field] || field} ` : ""))
      .replace("item_id and source do not match", "Item does not match");
    const own = (invoiceErrors[row.key] ||= {});
    if (!own[name]) own[name] = readable;
    else if (own[name] !== readable) own[name] += `; ${readable}`;
  });
  return { invoiceErrors, rest };
};

// ---------- Draft ----------
// The saved ids known when the draft was kept are stored with it. A row saved since then is added back, because
// leaving it out of an update would delete it; a row deleted since then is dropped.
export const invoicesToDraft = (rows, savedRecord) => ({
  invoices: rows,
  savedInvoiceIds: recordToInvoiceRows(savedRecord).map((row) => row.id).filter(Boolean),
});
// A draft of the earlier invoice cards ({ no, date, quantity, unit, doc, description }), in the old API fields
const oldCards = (draft) =>
  draft?.invoices?.length && "no" in draft.invoices[0] ? writeInvoiceRows(draft.invoices) : null;
// Those cards kept the files; now the file is with the other documents
export const draftInvoiceDoc = (draft) => {
  const path = oldCards(draft)?.commercial_invoice_doc;
  return path ? { commercial_invoice_doc: path } : {};
};
export const invoicesFromDraft = (draft, savedRecord) => {
  const saved = recordToInvoiceRows(savedRecord);
  const cards = oldCards(draft);
  if (cards) return hasPoInvoices(savedRecord) ? saved : recordToInvoiceRows(cards);
  if (!Array.isArray(draft?.invoices)) {
    // A draft kept before invoices were rows has them in its old fields
    return hasPoInvoices(savedRecord) ? saved : recordToInvoiceRows(draft?.values);
  }
  const savedIds = new Set(saved.filter((row) => row.id).map((row) => text(row.id)));
  const known = new Set((draft.savedInvoiceIds || []).map(text));
  return [
    ...draft.invoices.filter((row) => !row.id || savedIds.has(text(row.id))).map(newInvoiceRow),
    ...saved.filter((row) => row.id && !known.has(text(row.id))),
  ];
};
