import React, { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { HiArrowLeft, HiCube } from "react-icons/hi";
import Api from "../../auth/Api";
import PoItemsPanel from "./PoItemsPanel";

const formatDate = (dateString) => {
  if (!dateString) return "N/A";
  return new Date(dateString).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
};

const serialOf = (item) => {
  const n = Number(item?.serial_no ?? item?.serialNo);
  return Number.isFinite(n) && n > 0 ? n : Infinity;
};

// Each PO item joined with its receipts (matched on purchaseOrderItemId).
// An item received in several lots sums good/damaged qty and shows the latest received date.
export const buildItemReceiptRows = (po) =>
  [...(po?.items || [])]
    .sort((a, b) => serialOf(a) - serialOf(b))
    .map((item) => {
      const lots = (po?.receipts || []).filter((r) => r.purchaseOrderItemId === item.id);
      const sum = (key) => lots.reduce((acc, r) => acc + (Number(r[key]) || 0), 0);
      const latestDate = lots
        .map((r) => r.receivedDate)
        .filter(Boolean)
        .sort()
        .pop();
      return {
        id: item.id,
        serialNo: item.serial_no ?? item.serialNo ?? null,
        itemName: item.itemName || item.name || "N/A",
        itemDetail: (item.itemDetail || "").trim(),
        unit: item.unit || "",
        quantity: Number(item.quantity) || 0,
        receivedQty: Number(item.receivedQty) || 0,
        goodQty: lots.length ? sum("goodQty") : null,
        damagedQty: lots.length ? sum("damagedQty") : null,
        receivedDate: latestDate || null,
        // Lots may arrive on different vehicles — list each one once
        vehicleNumber: [...new Set(lots.map((r) => r.vehicleNumber).filter(Boolean))].join(", ") || null,
        receivedBy: [...new Set(lots.map((r) => r.receivedBy).filter(Boolean))].join(", ") || null,
      };
    });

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
    <div className="p-4 sm:p-6">
      <div className="mx-auto max-w-[1600px] space-y-4">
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
          <PoItemsPanel rows={rows} formatDate={formatDate} />
        )}
      </div>
    </div>
  );
};

export default PurchaseOrderItems;
