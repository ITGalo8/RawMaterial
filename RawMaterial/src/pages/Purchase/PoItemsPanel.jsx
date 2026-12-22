import React, { useMemo, useState } from "react";
import { HiX, HiTruck, HiUser, HiCalendar, HiSearch } from "react-icons/hi";

const fmtQty = (n) =>
  (Number(n) || 0).toLocaleString("en-IN", { maximumFractionDigits: 3 });

// Per-item receiving state
const itemState = (row) => {
  if (row.quantity > 0 && row.receivedQty >= row.quantity)
    return { label: "Received", chip: "bg-green-50 text-green-700 ring-green-200", bar: "bg-green-500" };
  if (row.receivedQty > 0)
    return { label: "Partial", chip: "bg-blue-50 text-blue-700 ring-blue-200", bar: "bg-blue-500" };
  return { label: "Pending", chip: "bg-orange-50 text-orange-700 ring-orange-200", bar: "bg-orange-400" };
};

const pct = (row) =>
  row.quantity > 0 ? Math.min(100, Math.round((row.receivedQty / row.quantity) * 100)) : 0;

const StateChip = ({ state }) => (
  <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${state.chip}`}>
    {state.label}
  </span>
);

const ProgressBar = ({ value, barClass }) => (
  <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink-100">
    <div className={`h-full rounded-full ${barClass}`} style={{ width: `${value}%` }} />
  </div>
);

const Dash = () => <span className="text-ink-300">—</span>;

const ReceiptInfo = ({ row, formatDate }) =>
  row.receivedDate || row.vehicleNumber || row.receivedBy ? (
    <div className="space-y-1 text-xs text-ink-700">
      {row.receivedDate && (
        <div className="flex items-center gap-1.5">
          <HiCalendar className="h-3.5 w-3.5 shrink-0 text-ink-400" />
          <span className="font-medium text-ink-900">{formatDate(row.receivedDate)}</span>
        </div>
      )}
      {row.vehicleNumber && (
        <div className="flex items-center gap-1.5">
          <HiTruck className="h-3.5 w-3.5 shrink-0 text-ink-400" />
          <span className="break-all font-mono uppercase">{row.vehicleNumber}</span>
        </div>
      )}
      {row.receivedBy && (
        <div className="flex items-center gap-1.5">
          <HiUser className="h-3.5 w-3.5 shrink-0 text-ink-400" />
          <span className="break-words">{row.receivedBy}</span>
        </div>
      )}
    </div>
  ) : (
    <span className="text-xs italic text-ink-400">Not received yet</span>
  );

// One compact figure in the summary strip
const Stat = ({ label, value, tone = "text-ink-950", title }) => (
  <span
    title={title}
    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-white px-2 py-1 text-xs text-ink-500 ring-1 ring-inset ring-ink-200"
  >
    <span className={`font-bold tabular-nums ${tone}`}>{value}</span>
    {label}
  </span>
);

const ItemCard = ({ row, seq, formatDate }) => {
  const state = itemState(row);
  return (
    <div className="rounded-xl border border-ink-200 bg-white p-3 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 break-words text-sm font-semibold leading-snug text-ink-950">
          <span className="mr-1.5 text-ink-400">{seq}.</span>
          {row.itemName}
        </p>
        <StateChip state={state} />
      </div>
      {row.itemDetail && (
        <p className="mt-1.5 whitespace-pre-line break-words text-xs leading-snug text-ink-600">{row.itemDetail}</p>
      )}

      <div className="mt-3 grid grid-cols-4 gap-2 rounded-lg bg-ink-50 p-2.5 text-center">
        {[
          ["Ordered", fmtQty(row.quantity), "text-ink-950"],
          ["Received", fmtQty(row.receivedQty), "text-ink-950"],
          ["Good", row.goodQty !== null ? fmtQty(row.goodQty) : "—", "text-green-700"],
          ["Damaged", row.damagedQty !== null ? fmtQty(row.damagedQty) : "—", row.damagedQty > 0 ? "text-red-700" : "text-ink-950"],
        ].map(([label, value, tone]) => (
          <div key={label}>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-500">{label}</p>
            <p className={`text-sm font-bold tabular-nums ${tone}`}>{value}</p>
          </div>
        ))}
      </div>
      {row.unit && <p className="mt-1 text-right text-[11px] text-ink-500">Unit: {row.unit}</p>}

      <div className="mt-2">
        <ProgressBar value={pct(row)} barClass={state.bar} />
      </div>

      <div className="mt-3 border-t border-ink-100 pt-3">
        <ReceiptInfo row={row} formatDate={formatDate} />
      </div>
    </div>
  );
};

/**
 * Items of one purchase order with what has been received against each.
 * rows (sorted by serialNo): [{ id, serialNo, itemName, itemDetail, unit, quantity, receivedQty, goodQty, damagedQty, receivedDate, vehicleNumber, receivedBy }]
 * compact: always use item cards (for narrow places such as the mobile PO cards).
 */
// scroll: the item list gets its own fixed-height scroll area.
// fill:   the panel fills its (flex column) parent's height; only the item rows scroll and the
//         table header stays on top.
const PoItemsPanel = ({ rows, formatDate, onClose, compact = false, scroll = false, fill = false }) => {
  const stats = useMemo(() => {
    const fully = rows.filter((r) => r.quantity > 0 && r.receivedQty >= r.quantity).length;
    const pending = rows.filter((r) => r.receivedQty <= 0).length;
    const damaged = rows.reduce((a, r) => a + (r.damagedQty || 0), 0);
    const progress = rows.length ? Math.round(rows.reduce((a, r) => a + pct(r), 0) / rows.length) : 0;
    return { fully, pending, damaged, progress };
  }, [rows]);

  // Search by item name, serial no or description. `seq` keeps each item's position in the
  // full list so the # column doesn't renumber while filtering.
  const [query, setQuery] = useState("");
  const visible = useMemo(() => {
    const indexed = rows.map((row, i) => ({ row, seq: i + 1 }));
    const q = query.trim().toLowerCase();
    if (!q) return indexed;
    return indexed.filter(({ row }) =>
      [row.itemName, row.itemDetail, row.serialNo != null ? String(row.serialNo) : ""].some((v) =>
        (v || "").toLowerCase().includes(q),
      ),
    );
  }, [rows, query]);

  return (
    <div className={`rounded-xl border border-brand-200 bg-ink-50/60 animate-slideDown ${fill ? "flex min-h-0 flex-1 flex-col overflow-hidden" : ""}`}>
      {/* Summary (one slim strip) + search */}
      <div className={`flex shrink-0 flex-col gap-2 border-b border-ink-200 p-3 ${compact ? "" : "lg:flex-row lg:items-center lg:gap-3"}`}>
        <div className="flex flex-wrap items-center gap-1.5">
          <Stat label="items" value={rows.length} />
          <Stat
            label="fully received"
            value={`${stats.fully}/${rows.length}`}
            tone="text-green-700"
            title={`${stats.pending} not started`}
          />
          <Stat label="not started" value={stats.pending} tone={stats.pending > 0 ? "text-orange-700" : "text-ink-950"} />
          <Stat label="damaged qty" value={fmtQty(stats.damaged)} tone={stats.damaged > 0 ? "text-red-700" : "text-ink-950"} />
          <span
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-md bg-white px-2 py-1 text-xs text-ink-500 ring-1 ring-inset ring-ink-200"
            title="Average received across items"
          >
            <span className="w-16">
              <ProgressBar
                value={stats.progress}
                barClass={stats.progress >= 100 ? "bg-green-500" : stats.progress > 0 ? "bg-blue-500" : "bg-ink-300"}
              />
            </span>
            <span className="font-bold tabular-nums text-ink-950">{stats.progress}%</span>
          </span>
        </div>

        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="relative flex-1">
            <HiSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") query ? setQuery("") : onClose?.();
              }}
              placeholder="Search by item name, serial no or description..."
              className="input h-9 w-full bg-white pl-9 pr-9 text-sm"
              aria-label="Search items"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-ink-400 hover:bg-ink-100 hover:text-ink-900"
                aria-label="Clear search"
              >
                <HiX className="h-4 w-4" />
              </button>
            )}
          </div>
          {query.trim() && (
            <span className="shrink-0 text-xs text-ink-500 tabular-nums">
              {visible.length} of {rows.length}
            </span>
          )}
          {onClose && (
            <button type="button" onClick={onClose} className="btn-outline h-9 shrink-0 px-3 text-xs">
              Hide items
            </button>
          )}
        </div>
      </div>

      {/* Items (scroll: give the list its own fixed-height scroll area) */}
      <div
        className={
          scroll
            ? "relative max-h-[520px] overflow-y-auto"
            : fill
              ? "relative min-h-0 flex-1 overflow-y-auto overscroll-contain"
              : ""
        }
      >
        {!compact && (
          <div className="hidden md:block">
            <table className="w-full table-fixed bg-white text-[13px]">
              <colgroup>
                <col className="w-12" />
                <col />
                <col className="w-[96px]" />
                <col className="w-[150px]" />
                <col className="w-[72px]" />
                <col className="w-[84px]" />
                <col className="w-[200px]" />
              </colgroup>
              {/* Black header with a yellow underline (same as the PO list) */}
              <thead className={`[&_th]:bg-ink-950 [&_th]:shadow-[inset_0_-2px_0_#FACC15] ${scroll || fill ? "sticky top-0 z-10" : ""}`}>
                <tr className="text-left text-[11px] font-semibold uppercase tracking-wider text-white">
                  <th className="px-4 py-2.5">#</th>
                  <th className="px-3 py-2.5">Item</th>
                  <th className="px-3 py-2.5 text-right">Ordered</th>
                  <th className="px-3 py-2.5">Received</th>
                  <th className="px-3 py-2.5 text-right">Good</th>
                  <th className="px-3 py-2.5 text-right">Damaged</th>
                  <th className="px-3 py-2.5 pr-6">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {visible.map(({ row, seq }) => {
                  const state = itemState(row);
                  return (
                    <tr key={row.id || seq} className="align-top transition hover:bg-ink-50/70">
                      <td className="px-4 py-3 text-xs font-medium text-ink-400 tabular-nums">{seq}</td>
                      <td className="px-3 py-3">
                        <p className="break-words font-semibold leading-snug text-ink-950">{row.itemName}</p>
                        {row.itemDetail && (
                          <p className="mt-1 whitespace-pre-line break-words text-xs leading-snug text-ink-600">{row.itemDetail}</p>
                        )}
                        {row.unit && <p className="mt-0.5 text-[11px] text-ink-500">Unit: {row.unit}</p>}
                      </td>
                      <td className="px-3 py-3 text-right font-medium tabular-nums text-ink-900">
                        {fmtQty(row.quantity)}
                        {row.unit && <span className="ml-1 text-[11px] font-normal text-ink-500">{row.unit}</span>}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold tabular-nums text-ink-950">{fmtQty(row.receivedQty)}</span>
                          <StateChip state={state} />
                        </div>
                        <div className="mt-1.5">
                          <ProgressBar value={pct(row)} barClass={state.bar} />
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-green-700">
                        {row.goodQty !== null ? fmtQty(row.goodQty) : <Dash />}
                      </td>
                      <td className={`px-3 py-3 text-right tabular-nums ${row.damagedQty > 0 ? "font-semibold text-red-700" : "text-ink-700"}`}>
                        {row.damagedQty !== null ? fmtQty(row.damagedQty) : <Dash />}
                      </td>
                      <td className="px-3 py-3 pr-6">
                        <ReceiptInfo row={row} formatDate={formatDate} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className={`space-y-3 p-3 ${compact ? "" : "md:hidden"}`}>
          {visible.map(({ row, seq }) => (
            <ItemCard key={row.id || seq} row={row} seq={seq} formatDate={formatDate} />
          ))}
        </div>

        {visible.length === 0 && (
          <div className="px-4 py-8 text-center">
            <p className="text-sm font-medium text-ink-700">No items match "{query.trim()}"</p>
            <button
              type="button"
              onClick={() => setQuery("")}
              className="mt-2 text-xs font-semibold text-ink-950 underline underline-offset-2"
            >
              Clear search
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default PoItemsPanel;
