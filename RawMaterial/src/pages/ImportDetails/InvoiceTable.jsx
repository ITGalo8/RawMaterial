import React from "react";
import { findPoItem, invoiceLines } from "./poInvoices";

// Read-only invoice rows of one import details record (the old single invoice when it has no po_invoices).
// items: the PO's items, to show each row's item name (rows have only its id)
const InvoiceTable = ({ record, items, formatDate }) => {
  const lines = invoiceLines(record);
  if (lines.length === 0) return <p className="text-sm text-ink-400">No invoices</p>;

  const itemName = (line) => {
    if (!line.item_id) return "—"; // old records do not store an item
    const item = findPoItem(items, line.item_id, line.source);
    return item?.itemName || item?.name || "Item name not available";
  };

  return (
    <div className="max-h-96 overflow-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-[11px] font-semibold uppercase tracking-wider text-ink-500">
          <tr>
            <th className="py-1.5 pr-4">#</th>
            <th className="py-1.5 pr-4">Invoice No</th>
            <th className="py-1.5 pr-4">Date</th>
            <th className="py-1.5 pr-4">Item</th>
            <th className="py-1.5 pr-4">Description</th>
            <th className="py-1.5 pr-4 text-right">Quantity</th>
            <th className="py-1.5">Unit</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100">
          {lines.map((line, i) => (
            <tr key={i} className="align-top text-ink-900">
              <td className="py-1.5 pr-4 text-ink-500">{i + 1}</td>
              <td className="break-all py-1.5 pr-4 font-semibold text-ink-950">{line.no || "—"}</td>
              <td className="whitespace-nowrap py-1.5 pr-4">{formatDate(line.date)}</td>
              <td className="py-1.5 pr-4">{itemName(line)}</td>
              <td className="whitespace-pre-line break-words py-1.5 pr-4">{line.description || "—"}</td>
              <td className="whitespace-nowrap py-1.5 pr-4 text-right tabular-nums">{line.quantity || "—"}</td>
              <td className="whitespace-nowrap py-1.5">{line.unit || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default InvoiceTable;
