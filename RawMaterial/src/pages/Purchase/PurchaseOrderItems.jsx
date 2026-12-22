import React, { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { HiArrowLeft, HiCube } from "react-icons/hi";
import Api from "../../auth/Api";
import PoItemsPanel from "./PoItemsPanel";
import { buildItemReceiptRows } from "./poItemRows";

const formatDate = (dateString) => {
  if (!dateString) return "N/A";
  return new Date(dateString).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
};

/**
 * Items of one purchase order on their own page.
 * Opened from Show Purchase Orders with the PO (items + receipts) in router state;
 * on a reload or a pasted link it loads the PO from the details API instead.
 */
const PurchaseOrderItems = () => {
  const { poId } = useParams();
  const { state } = useLocation();
  const navigate = useNavigate();

  const statePo = state?.po && String(state.po.id) === String(poId) ? state.po : null;
  const [po, setPo] = useState(statePo);
  const [loading, setLoading] = useState(!statePo);
  const [error, setError] = useState("");

  useEffect(() => {
    if (statePo) return;
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const res = await Api.get(`/purchase/purchase-orders/details/${poId}`);
        const data = res?.data?.data;
        if (cancelled) return;
        if (!data) setError("Purchase order not found");
        else setPo({ ...data, id: data.id ?? poId, receipts: data.receipts || [] });
      } catch (e) {
        if (!cancelled) setError(e?.response?.data?.message || "Failed to load purchase order");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [poId]);

  const rows = useMemo(() => buildItemReceiptRows(po), [po]);
  const statusLabel = state?.statusLabel || po?.status;
  const statusClass = state?.statusClass || "bg-ink-100 text-ink-700";

  return (
    // Large screens: the page fills the window; only the item rows scroll under a fixed header
    <div className="p-4 sm:p-6 lg:flex lg:h-[calc(100vh-4rem)] lg:flex-col">
      <div className="mx-auto w-full max-w-[1600px] space-y-4 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-ink-200 bg-white text-ink-700 hover:bg-ink-100"
            aria-label="Back to purchase orders"
            title="Back"
          >
            <HiArrowLeft className="h-5 w-5" />
          </button>
          <div className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-400 text-ink-950 sm:flex">
            <HiCube className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold text-ink-950 sm:text-xl">
                {po?.poNumber ? `${po.poNumber} · Items` : "Purchase order items"}
              </h1>
              {statusLabel && <span className={`badge whitespace-nowrap ${statusClass}`}>{statusLabel}</span>}
            </div>
            {po && (
              <p className="mt-0.5 break-words text-xs text-ink-500">
                <span className="font-medium text-ink-800">{po.vendorName || "—"}</span>
                {po.companyName && <> · {po.companyName}</>}
                {po.poDate && <> · PO date {formatDate(po.poDate)}</>}
              </p>
            )}
          </div>
        </div>

        {loading ? (
          <div className="card py-16 text-center text-sm text-ink-500">Loading items…</div>
        ) : error ? (
          <div className="card py-16 text-center">
            <p className="font-semibold text-ink-800">{error}</p>
            <button type="button" onClick={() => navigate(-1)} className="btn-outline mt-4">
              Go back
            </button>
          </div>
        ) : rows.length === 0 ? (
          <div className="card py-16 text-center text-sm text-ink-500">This purchase order has no items.</div>
        ) : (
          <PoItemsPanel rows={rows} formatDate={formatDate} fill />
        )}
      </div>
    </div>
  );
};

export default PurchaseOrderItems;
