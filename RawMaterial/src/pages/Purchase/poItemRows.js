// PO items joined with their receipts, for PoItemsPanel (items page and items modal)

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
