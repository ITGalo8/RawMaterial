import Api from "../../auth/Api";

// Accepts a bare array, { data: [...] }, or { data: { rows | items | importDetails: [...] } }
const toList = (payload) => {
  const candidates = [payload, payload?.data, payload?.data?.rows, payload?.data?.items, payload?.data?.importDetails];
  return candidates.find(Array.isArray) || [];
};

// The import details records (one per bill of entry) of one PO, each with its po_invoices
export const fetchImportRecords = async (poId) => {
  const res = await Api.get(`/v2/purchase/purchase-orders/${poId}/import-details`);
  return toList(res?.data).filter((r) => r?.id != null);
};

// The PO's items: [{ itemId, itemSource, itemName, unit, ... }]
export const fetchPoItems = async (poId) => {
  const res = await Api.get(`/purchase/purchase-orders/details/${poId}`);
  const items = res?.data?.data?.items;
  if (!Array.isArray(items)) throw new Error("Invalid purchase order response");
  return items;
};
