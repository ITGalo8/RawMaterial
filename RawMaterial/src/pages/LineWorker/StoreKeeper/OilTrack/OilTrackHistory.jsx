import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Droplet,
  ImageOff,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import Api from "../../../../auth/Api";
import { apiErrorText } from "../../../../utils/warehouse";

// Backend endpoint listing oil entries saved from the Oil Track form
const HISTORY_ENDPOINT = "/store-keeper/oil-track/history";
const PAGE_SIZE = 20;

const ymd = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const DATE_PRESETS = [
  { key: "today", label: "Today", from: () => ymd(new Date()) },
  {
    key: "7d",
    label: "Last 7 days",
    from: () => {
      const d = new Date();
      d.setDate(d.getDate() - 6);
      return ymd(d);
    },
  },
  {
    key: "month",
    label: "This month",
    from: () => {
      const d = new Date();
      return ymd(new Date(d.getFullYear(), d.getMonth(), 1));
    },
  },
  { key: "all", label: "All time", from: () => "" },
];

const emptyFilters = () => ({ fromDate: DATE_PRESETS[1].from(), toDate: "", vehicleNumber: "", vendorName: "" });

const fileUrl = (path) => {
  if (!path) return null;
  if (/^(https?:|blob:|data:)/i.test(path)) return path;
  const base = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");
  return `${base}/${String(path).replace(/^\/+/, "")}`;
};

// Accept camelCase or snake_case fields from the API
const normalize = (r) => ({
  id: r.id ?? r._id,
  vehicleNumber: r.vehicleNumber ?? r.vehicle_number ?? "",
  vendorName: r.vendorName ?? r.vendor_name ?? "",
  quantity: r.quantity,
  issuedBy: r.issuedBy?.name ?? r.issuedBy ?? r.issued_by ?? "",
  proofImage: fileUrl(r.proof_image ?? r.proofImage),
  createdAt: r.createdAt ?? r.created_at ?? r.date,
});

const readList = (body) => {
  const list = body?.data?.items ?? body?.data ?? body?.items ?? body?.records ?? body;
  return Array.isArray(list) ? list : [];
};

const fmtDate = (iso) =>
  iso ? new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";
const fmtTime = (iso) => (iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "");
const fmtQty = (n) => (n == null || n === "" ? "—" : Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 }));

const OilTrackHistory = () => {
  const [filters, setFilters] = useState(emptyFilters);
  const [applied, setApplied] = useState(emptyFilters);
  const [preset, setPreset] = useState("7d");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [serverPaged, setServerPaged] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [photo, setPhoto] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = { page, limit: PAGE_SIZE };
      Object.entries(applied).forEach(([k, v]) => {
        if (String(v).trim()) params[k] = String(v).trim();
      });
      const res = await Api.get(HISTORY_ENDPOINT, { params });
      const body = res?.data;
      const list = readList(body).map(normalize);
      const pagedTotal = body?.pagination?.total ?? body?.data?.pagination?.total ?? body?.total;
      setServerPaged(pagedTotal != null);
      setTotal(pagedTotal ?? list.length);
      setRows(list);
    } catch (err) {
      console.error("Oil track history failed:", err);
      setError(apiErrorText(err, "Could not load oil history"));
      setRows([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [applied, page]);

  useEffect(() => {
    load();
  }, [load]);

  // Close the photo viewer with Escape
  useEffect(() => {
    if (!photo) return;
    const onKey = (e) => e.key === "Escape" && setPhoto(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [photo]);

  const apply = (next) => {
    setApplied(next);
    setPage(1);
  };

  const choosePreset = (p) => {
    const next = { ...filters, fromDate: p.from(), toDate: "" };
    setPreset(p.key);
    setFilters(next);
    apply(next);
  };

  const reset = () => {
    const next = emptyFilters();
    setPreset("7d");
    setFilters(next);
    apply(next);
  };

  // Without server paging, page through the full list here
  const pageRows = serverPaged ? rows : rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const litres = rows.reduce((sum, r) => sum + (parseFloat(r.quantity) || 0), 0);

  return (
    <div className="p-4 sm:p-6">
      <div className="mx-auto max-w-[1600px] space-y-5">
        {/* Header + totals */}
        <div className="card flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-100 text-ink-950">
              <Droplet className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-lg font-bold text-ink-950">Oil Track History</h2>
              <p className="text-sm text-ink-600">Oil issued to vehicles, with proof photos.</p>
            </div>
          </div>
          <div className="flex gap-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Entries</p>
              <p className="text-xl font-bold tabular-nums text-ink-950">{loading ? "…" : total}</p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                {serverPaged ? "Litres (this page)" : "Litres"}
              </p>
              <p className="text-xl font-bold tabular-nums text-ink-950">{loading ? "…" : fmtQty(litres)}</p>
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="card space-y-3 p-4">
          <div className="flex flex-wrap gap-2">
            {DATE_PRESETS.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => choosePreset(p)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  preset === p.key ? "bg-ink-950 text-brand-400" : "bg-ink-100 text-ink-700 hover:bg-ink-200"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPreset("");
              apply(filters);
            }}
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto]"
          >
            <div>
              <label className="label">From</label>
              <input
                type="date"
                className="input"
                value={filters.fromDate}
                onChange={(e) => setFilters((f) => ({ ...f, fromDate: e.target.value }))}
              />
            </div>
            <div>
              <label className="label">To</label>
              <input
                type="date"
                className="input"
                value={filters.toDate}
                onChange={(e) => setFilters((f) => ({ ...f, toDate: e.target.value }))}
              />
            </div>
            <div>
              <label className="label">Vehicle number</label>
              <input
                type="text"
                className="input uppercase"
                value={filters.vehicleNumber}
                onChange={(e) => setFilters((f) => ({ ...f, vehicleNumber: e.target.value }))}
                placeholder="MP07…"
              />
            </div>
            <div>
              <label className="label">Vendor</label>
              <input
                type="text"
                className="input"
                value={filters.vendorName}
                onChange={(e) => setFilters((f) => ({ ...f, vendorName: e.target.value }))}
                placeholder="Vendor name"
              />
            </div>
            <div className="flex items-end gap-2">
              <button type="submit" className="btn-primary flex-1 lg:flex-none">
                <Search className="h-4 w-4" /> Search
              </button>
              <button type="button" onClick={reset} className="btn-outline" title="Reset filters">
                <RotateCcw className="h-4 w-4" />
              </button>
              <button type="button" onClick={load} className="btn-outline" title="Refresh">
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </button>
            </div>
          </form>
        </div>

        {/* Results */}
        <div className="card overflow-hidden">
          {error ? (
            <div className="flex flex-col items-center gap-2 px-4 py-14 text-center">
              <AlertCircle className="h-8 w-8 text-red-500" />
              <p className="font-semibold text-ink-900">{error}</p>
              <button type="button" onClick={load} className="btn-outline mt-2">
                Try again
              </button>
            </div>
          ) : loading ? (
            <div className="space-y-3 p-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-12 animate-pulse rounded-lg bg-ink-100" />
              ))}
            </div>
          ) : pageRows.length === 0 ? (
            <div className="px-4 py-14 text-center">
              <p className="font-semibold text-ink-800">No oil entries found</p>
              <p className="text-sm text-ink-500">Try a wider date range or clear the filters.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="bg-ink-50 text-left text-xs font-semibold uppercase tracking-wide text-ink-500">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Vehicle</th>
                    <th className="px-4 py-3">Vendor</th>
                    <th className="px-4 py-3 text-right">Quantity (L)</th>
                    <th className="px-4 py-3">Issued by</th>
                    <th className="px-4 py-3">Proof</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {pageRows.map((r, i) => (
                    <tr key={r.id ?? i} className="hover:bg-ink-50/60">
                      <td className="whitespace-nowrap px-4 py-3">
                        <div className="font-medium text-ink-900">{fmtDate(r.createdAt)}</div>
                        <div className="text-xs text-ink-500">{fmtTime(r.createdAt)}</div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-semibold uppercase text-ink-950">
                        {r.vehicleNumber || "—"}
                      </td>
                      <td className="px-4 py-3 text-ink-800">{r.vendorName || "—"}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-bold tabular-nums text-ink-950">
                        {fmtQty(r.quantity)}
                      </td>
                      <td className="px-4 py-3 text-ink-800">{r.issuedBy || "—"}</td>
                      <td className="px-4 py-3">
                        {r.proofImage ? (
                          <button
                            type="button"
                            onClick={() => setPhoto(r)}
                            className="block overflow-hidden rounded-lg border border-ink-200 hover:ring-2 hover:ring-brand-400"
                            title="View proof photo"
                          >
                            <img src={r.proofImage} alt="Proof" loading="lazy" className="h-12 w-12 object-cover" />
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-ink-400">
                            <ImageOff className="h-4 w-4" /> None
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {!error && !loading && total > PAGE_SIZE && (
            <div className="flex items-center justify-between border-t border-ink-200 px-4 py-3 text-sm">
              <span className="text-ink-600">
                Page {page} of {totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="btn-outline px-3 py-1.5"
                >
                  <ChevronLeft className="h-4 w-4" /> Prev
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="btn-outline px-3 py-1.5"
                >
                  Next <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Photo viewer */}
      {photo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setPhoto(null)}
          role="dialog"
          aria-modal="true"
        >
          <div className="relative max-h-full max-w-3xl" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setPhoto(null)}
              className="absolute -top-3 -right-3 rounded-full bg-white p-1.5 text-ink-700 shadow hover:bg-ink-100"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
            <img src={photo.proofImage} alt="Oil proof" className="max-h-[80vh] rounded-lg object-contain" />
            <p className="mt-2 text-center text-sm text-white">
              {photo.vehicleNumber} · {fmtQty(photo.quantity)} L · {fmtDate(photo.createdAt)} {fmtTime(photo.createdAt)}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

export default OilTrackHistory;
